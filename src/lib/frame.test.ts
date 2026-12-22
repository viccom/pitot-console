import { describe, expect, it } from "vitest";
import type { Column, Frame } from "@/api/types";
import {
  computeOutliers,
  dimensionColumnsOf,
  frameRowCount,
  frameRows,
  frameToBars,
  frameToTimeSeries,
  measureColumnsOf,
  timeColumnOf,
} from "./frame";

function column(name: string, type: Column["type"], role: Column["role"], unit?: string): Column {
  return unit ? { name, type, role, unit } : { name, type, role };
}

describe("frame helpers", () => {
  const frame: Frame = {
    columns: [
      column("time", "time", "time"),
      column("service", "string", "dimension"),
      column("requests", "number", "measure"),
    ],
    values: [
      ["2026-12-22T14:00:00Z", "2026-12-22T14:05:00Z"],
      ["checkout", "payments"],
      [120, 80],
    ],
    rows: 2,
    totals: [null, null, 200],
  };

  it("converts column-major frames to row objects", () => {
    expect(frameRowCount(frame)).toBe(2);
    expect(frameRows(frame)).toEqual([
      { time: "2026-12-22T14:00:00Z", service: "checkout", requests: 120 },
      { time: "2026-12-22T14:05:00Z", service: "payments", requests: 80 },
    ]);
  });

  it("fills missing cells with null and honors frame.rows", () => {
    const partial: Frame = {
      columns: [column("service", "string", "dimension"), column("requests", "number", "measure")],
      values: [["checkout"]],
      rows: 2,
    };
    expect(frameRowCount(partial)).toBe(2);
    expect(frameRows(partial)).toEqual([
      { service: "checkout", requests: null },
      { service: null, requests: null },
    ]);
  });

  it("identifies time, dimension, and measure columns", () => {
    const time = timeColumnOf(frame);
    expect(time?.name).toBe("time");
    expect(dimensionColumnsOf(frame).map((item) => item.name)).toEqual(["service"]);
    expect(measureColumnsOf(frame).map((item) => item.name)).toEqual(["requests"]);
  });

  it("builds time series labels and coerces non-numeric values to zero", () => {
    const seriesFrame: Frame = {
      columns: [
        column("time", "time", "time"),
        column("requests", "number", "measure"),
        column("error_rate", "number", "measure", "ratio"),
      ],
      values: [
        ["2026-12-22T14:00:00Z", "2026-12-22T14:05:00Z"],
        [42, "17"],
        [0.05, "not-a-number"],
      ],
      rows: 2,
    };
    const result = frameToTimeSeries(seriesFrame);
    expect(result.labels).toHaveLength(2);
    expect(result.series).toEqual([
      { name: "requests", unit: undefined, values: [42, 17] },
      { name: "error_rate", unit: "ratio", values: [0.05, 0] },
    ]);
  });

  it("sorts bar data descending and applies the limit", () => {
    const barsFrame: Frame = {
      columns: [column("operation", "string", "dimension"), column("requests", "number", "measure")],
      values: [
        ["a", "b", "c"],
        [10, 50, 30],
      ],
      rows: 3,
    };
    const bars = frameToBars(barsFrame, 2);
    expect(bars.map((item) => item.label)).toEqual(["b", "c"]);
    expect(bars.map((item) => item.value)).toEqual([50, 30]);
    expect(bars[0].display).toBe("50");
  });

  it("computes outlier share deltas and ignores zero totals", () => {
    const current: Frame = {
      columns: [column("service", "string", "dimension"), column("requests", "number", "measure")],
      values: [
        ["checkout", "payments", "cart"],
        [70, 20, 10],
      ],
      rows: 3,
    };
    const previous: Frame = {
      columns: [column("service", "string", "dimension"), column("requests", "number", "measure")],
      values: [
        ["checkout", "payments", "cart"],
        [50, 30, 20],
      ],
      rows: 3,
    };
    const outliers = computeOutliers(current, previous);
    expect(outliers).toHaveLength(3);
    expect(outliers[0].label).toBe("checkout");
    expect(outliers[0].currentShare).toBeCloseTo(0.7);
    expect(outliers[0].baselineShare).toBeCloseTo(0.5);
    expect(outliers[0].delta).toBeCloseTo(0.2);
    expect(outliers[1].delta).toBeCloseTo(-0.1);

    const empty: Frame = { ...current, values: [[], [], []] };
    expect(computeOutliers(empty, previous)).toEqual([]);
  });
});
