import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, queryPanels, request } from "./client";
import type { QueryRunBody } from "./types";

const queryBody: QueryRunBody = {
  dashboard: { version: 1, name: "test", time: { range: "1h" }, panels: [] },
  panels: [],
  time: { range: "1h" },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API request boundary", () => {
  it("rejects a successful HTML response as a protocol error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      ),
    );

    await expect(request("/api/agent/threads")).rejects.toMatchObject({
      name: "ApiError",
      code: "invalid_response",
    } satisfies Partial<ApiError>);
  });

  it("returns undefined for a no-content success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(request("/api/example")).resolves.toBeUndefined();
  });

  it("wraps malformed streamed query records as protocol errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("not-json\n", {
          status: 200,
          headers: { "content-type": "application/x-ndjson" },
        }),
      ),
    );

    await expect(
      queryPanels(queryBody, {
        onResult: () => undefined,
      }),
    ).rejects.toMatchObject({
      name: "ApiError",
      code: "invalid_response",
    } satisfies Partial<ApiError>);
  });
});
