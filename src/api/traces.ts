import { queryPanels, request } from "./client";
import type { Result, SpanExtras, SpanEvent, TraceDetail, TraceSpan } from "./types";

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string" || value === "") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function asObject(value: unknown): Record<string, unknown> {
  const parsed = parseJson(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  const parsed = parseJson(value);
  return Array.isArray(parsed) ? parsed : [];
}

export function getTrace(
  traceId: string,
  options: { namespace?: string; from?: string; to?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<Result<TraceDetail>> {
  const now = Date.now();
  const from = options.from ?? new Date(now - 60 * 60_000).toISOString();
  const to = options.to ?? new Date(now).toISOString();
  const params = new URLSearchParams({
    namespace: options.namespace ?? "",
    from,
    to,
    limit: String(options.limit ?? 500),
  });
  return request<Result<TraceDetail>>(`/api/traces/${encodeURIComponent(traceId)}?${params.toString()}`, {
    signal,
  });
}

export async function getSpanExtras(
  traceId: string,
  span: TraceSpan,
  signal?: AbortSignal,
): Promise<SpanExtras> {
  const at = new Date(span.start).valueOf();
  const time = { from: new Date(at - 1).toISOString(), to: new Date(at + 2).toISOString(), refresh: "off" };
  const sql = `SELECT attributes, resource, [epoch_ns(t) - start_unix_nano for t in event_times] AS event_offsets, event_names, event_attributes, scope_name FROM spans WHERE $__window(start_time) AND trace_id = ${sqlText(traceId)} AND span_id = ${sqlText(span.span_id)} LIMIT 1`;
  const results = await queryPanels(
    {
      dashboard: {
        version: 1,
        name: "Span",
        time,
        panels: [{ id: "span", title: "Span", viz: "table", sql }],
      },
      panels: ["span"],
      time,
    },
    { signal },
  );
  const result = results[0];
  if (!result || result.status === "error" || result.status === "invalid") {
    throw new Error(result?.error ?? "The span details could not load.");
  }
  const values = result.frame?.values;
  if (!values || !result.frame?.rows) throw new Error("This span is no longer stored.");
  const offsets = asArray(values[2]?.[0]);
  const names = asArray(values[3]?.[0]);
  const attributes = asArray(values[4]?.[0]);
  const events: SpanEvent[] = names.map((name, index) => ({
    offset_ns: Number(offsets[index] ?? 0),
    name: String(name ?? ""),
    attributes: asObject(attributes[index]),
  }));
  return {
    attributes: asObject(values[0]?.[0]),
    resource: asObject(values[1]?.[0]),
    events,
    scope: String(values[5]?.[0] ?? ""),
  };
}
