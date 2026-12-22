import { describe, expect, it } from "vitest";
import { formatBuilderQuery } from "./pitotql";

describe("PitotQL builder formatting", () => {
  it("keeps filters after the source and sorts aggregate limits by count", () => {
    expect(
      formatBuilderQuery({
        from: "spans",
        where: ["service = 'checkout'", "status = 'error'"],
        measures: ["count()"],
        by: ["service", "operation"],
        limit: 10,
      }),
    ).toBe(
      "spans where service = 'checkout' and status = 'error' | count() by service, operation sort count limit 10",
    );
  });

  it("supports buckets, explicit sorts, and bare sources", () => {
    expect(
      formatBuilderQuery({
        from: "logs",
        where: ["severity>=error"],
        measures: ["count()"],
        by: ["body_template"],
        bucket: "auto",
        sort: "count",
        limit: 20,
      }),
    ).toBe("logs where severity>=error | count() by body_template every auto sort count limit 20");
    expect(formatBuilderQuery({ from: "spans" })).toBe("spans");
  });
});
