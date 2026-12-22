import { describe, expect, it } from "vitest";
import { parseLogFilter, removeLogFilter } from "./log-filter";

describe("log filter parsing", () => {
  it("recognizes documented colon syntax and quoted service names", () => {
    const filter = parseLogFilter('service:"checkout api" severity:error trace_id:abc123');
    expect(filter.service).toBe("checkout api");
    expect(filter.severity).toBe("error");
    expect(filter.severityOp).toBe("=");
    expect(filter.traceId).toBe("abc123");
    expect(filter.errorsOnly).toBe(true);
    expect(filter.canRemove).toBe(true);
  });

  it("removes one conjunctive token without leaving a dangling operator", () => {
    expect(removeLogFilter("service:checkout and severity>=error", "service")).toBe("severity>=error");
  });

  it("does not offer removal for compound boolean expressions", () => {
    const filter = parseLogFilter("(service:checkout or service:payments) severity>=error");
    expect(filter.canRemove).toBe(false);
    expect(removeLogFilter("(service:checkout or service:payments) severity>=error", "service")).toBe(
      "(service:checkout or service:payments) severity>=error",
    );
  });
});
