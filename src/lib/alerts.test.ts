import { describe, expect, it } from "vitest";
import { expressionVariables, percentMistake } from "./alerts";

describe("alert expression helpers", () => {
  it("extracts supported CEL variables and ignores unrelated identifiers", () => {
    const expression =
      'error_rate > 0.05 && p95 > 700 && custom_delta > 0 && // p99 is ignored here\nlabel != "throughput" && unknown > 1';
    expect(expressionVariables(expression)).toEqual(["error_rate", "p95", "custom_delta"]);
  });

  it("detects percent-style thresholds for error rates", () => {
    expect(percentMistake("error_rate > 5")).toEqual({
      variable: "error_rate",
      threshold: 5,
      fraction: "0.05",
      alwaysTrue: false,
    });
    expect(percentMistake("error_rate < 5")).toMatchObject({ fraction: "0.05", alwaysTrue: true });
    expect(percentMistake("10 > call_error_rate")).toMatchObject({
      variable: "call_error_rate",
      threshold: 10,
      fraction: "0.1",
      alwaysTrue: true,
    });
    expect(percentMistake("call_error_rate != 5")).toMatchObject({ alwaysTrue: true });
  });

  it("ignores valid fractions and expressions inside strings", () => {
    expect(percentMistake("error_rate > 0.05")).toBeUndefined();
    expect(percentMistake('label == "error_rate > 5"')).toBeUndefined();
    expect(percentMistake("// error_rate > 5\np95 > 700")).toBeUndefined();
  });
});
