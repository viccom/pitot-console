import type { Frame, PanelResult, QueryRunBody } from "./types";

const requestTimeoutMs = 30_000;

export type Problem = { path: string; message: string; hint?: string };

export class ApiError extends Error {
  status: number;
  code: string;
  problems: Problem[];
  retryAfter?: number;

  constructor(message: string, status: number, code = "", problems: Problem[] = [], retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.problems = problems;
    this.retryAfter = retryAfter;
  }
}

export function pitotFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Pitot-Request", "1");
  return fetch(input, { ...init, headers, credentials: "same-origin" }).then((response) => {
    if (response.status === 401 && typeof window !== "undefined" && !String(input).includes("/api/auth/me")) {
      window.dispatchEvent(new Event("pitot:unauthorized"));
    }
    return response;
  });
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  const payload = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
    problems?: Problem[];
  };
  const retryAfter = Number(response.headers.get("Retry-After"));
  return new ApiError(
    payload.message ?? `Request failed (${response.status})`,
    response.status,
    payload.code ?? "",
    payload.problems ?? [],
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  );
}

export async function request<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  let body = rest.body;
  if (json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(json);
  }
  let response: Response;
  try {
    const timeout = AbortSignal.timeout(requestTimeoutMs);
    const signal = rest.signal ? AbortSignal.any([rest.signal, timeout]) : timeout;
    response = await pitotFetch(url, { ...rest, headers, body, signal });
  } catch (error) {
    if (rest.signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(`Request to ${url} timed out.`, 0, "timeout");
    }
    throw new ApiError(errorMessage(error, `Network request to ${url} failed.`), 0, "network_error");
  }
  if (!response.ok) throw await errorFromResponse(response);
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type") ?? "";
  if (!/json/i.test(contentType)) {
    throw new ApiError(
      `Expected JSON from ${url}, received ${contentType || "no content type"}.`,
      response.status,
      "invalid_response",
    );
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(`Invalid JSON returned by ${url}.`, response.status, "invalid_response");
  }
}

function timedSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(requestTimeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function panelResultFromLine(line: string): PanelResult {
  try {
    return JSON.parse(line) as PanelResult;
  } catch {
    throw new ApiError("The query stream returned an invalid JSON record.", 200, "invalid_response");
  }
}

export async function queryPanels(
  body: QueryRunBody,
  options: {
    signal?: AbortSignal;
    fresh?: boolean;
    onResult?: (result: PanelResult) => void;
  } = {},
): Promise<PanelResult[]> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.fresh) headers["cache-control"] = "no-cache";
  if (!options.onResult) {
    const response = await request<{ results: PanelResult[] }>("/api/queries/run", {
      method: "POST",
      headers,
      json: body,
      signal: options.signal,
    });
    return response.results;
  }

  headers.accept = "application/x-ndjson";
  let response: Response;
  try {
    response = await pitotFetch("/api/queries/run", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: timedSignal(options.signal),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("The query stream timed out.", 0, "timeout");
    }
    throw new ApiError(errorMessage(error, "The query stream could not connect."), 0, "network_error");
  }
  if (!response.ok) throw await errorFromResponse(response);

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    let payload: { results?: PanelResult[] };
    try {
      payload = (await response.json()) as { results?: PanelResult[] };
    } catch {
      throw new ApiError("The query response contained invalid JSON.", response.status, "invalid_response");
    }
    const results = payload.results ?? [];
    for (const result of results) options.onResult(result);
    return results;
  }
  if (!response.body) return [];

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const results: PanelResult[] = [];
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += value ?? "";
      let newline = pending.indexOf("\n");
      while (newline >= 0) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (line) {
          const result = panelResultFromLine(line);
          results.push(result);
          options.onResult(result);
        }
        newline = pending.indexOf("\n");
      }
      if (done) {
        const line = pending.trim();
        if (line) {
          const result = panelResultFromLine(line);
          results.push(result);
          options.onResult(result);
        }
        return results;
      }
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function firstPanelResult(results: PanelResult[]): PanelResult | undefined {
  return results[0];
}

export function frameRows(frame: Frame | undefined): Array<Record<string, string | number | null>> {
  if (!frame) return [];
  const rows: Array<Record<string, string | number | null>> = [];
  for (let row = 0; row < frame.rows; row += 1) {
    const item: Record<string, string | number | null> = {};
    for (let column = 0; column < frame.columns.length; column += 1) {
      item[frame.columns[column].name] = frame.values[column]?.[row] ?? null;
    }
    rows.push(item);
  }
  return rows;
}
