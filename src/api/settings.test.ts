import { describe, expect, it } from "vitest";
import { collectorConfig, overTLS } from "./settings";

describe("ingest settings helpers", () => {
  it("detects TLS from scheme, port, or server configuration", () => {
    expect(overTLS("https://pitot.example.com", false)).toBe(true);
    expect(overTLS("http://pitot.example.com:443", false)).toBe(true);
    expect(overTLS("http://pitot.example.com:4318", true)).toBe(true);
    expect(overTLS("http://pitot.example.com:4318", false)).toBe(false);
  });

  it("builds an OTLP collector snippet with an insecure fallback only when needed", () => {
    const insecure = collectorConfig("http://127.0.0.1:4318", "Authorization", false);
    expect(insecure).toContain('endpoint: "http://127.0.0.1:4318"');
    expect(insecure).toContain('Authorization: "Bearer ${env:INGEST_TOKEN}"');
    expect(insecure).toContain("tls:\n      insecure: true");

    const secure = collectorConfig("https://pitot.example.com", "Authorization", false);
    expect(secure).toContain('endpoint: "https://pitot.example.com:443"');
    expect(secure).not.toContain("insecure: true");
  });
});
