import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./client";
import { getViewer } from "./auth";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("viewer boundary", () => {
  it("treats a 401 as no session", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    await expect(getViewer()).resolves.toBeNull();
  });

  it("rejects an HTML 200 response instead of silently entering preview", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      ),
    );

    await expect(getViewer()).rejects.toMatchObject({
      name: "ApiError",
      code: "invalid_response",
    } satisfies Partial<ApiError>);
  });

  it("rejects a successful malformed viewer payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("{}", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    await expect(getViewer()).rejects.toMatchObject({ code: "invalid_response" });
  });
});
