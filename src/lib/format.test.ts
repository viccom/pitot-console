import { describe, expect, it } from "vitest";
import {
  escapeCsvCell,
  formatAxisValue,
  formatRelativeDate,
  formatSeconds,
  formatUnit,
  parseDurationSeconds,
  shortId,
} from "./format";

describe("format helpers", () => {
  it("keeps fractional precision on axis labels while compacting large values", () => {
    expect(formatAxisValue(0.05)).toBe("0.05");
    expect(formatAxisValue(0.0125)).toBe("0.013");
    expect(formatAxisValue(542)).toBe("542");
    expect(formatAxisValue(12500)).toBe("12.5K");
    expect(formatAxisValue(Number.NaN)).toBe("—");
  });

  it("formats values by unit with precision-aware defaults", () => {
    expect(formatUnit(0.05)).toBe("0.05");
    expect(formatUnit(1500)).toBe("1.5K");
    expect(formatUnit(0.05, "percent")).toBe("5%");
    expect(formatUnit(250, "ms")).toBe("250 ms");
    expect(formatUnit(1500, "ms")).toBe("1.5 s");
  });

  it("parses and formats durations", () => {
    expect(parseDurationSeconds("60s")).toBe(60);
    expect(parseDurationSeconds("5m")).toBe(300);
    expect(parseDurationSeconds("1.5h")).toBe(5400);
    expect(parseDurationSeconds("0s")).toBeNull();
    expect(parseDurationSeconds("soon")).toBeNull();
    expect(formatSeconds(300)).toBe("5m");
    expect(formatSeconds(90)).toBe("90s");
    expect(formatSeconds(3600)).toBe("1h");
  });

  it("shortens long identifiers from both ends", () => {
    expect(shortId("4bf92f3577b34da6a3ce929d0e0e4736")).toBe("4bf92f35…4736");
    expect(shortId("trace-123")).toBe("trace-123");
  });

  it("localizes relative dates for the active UI language", () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60_000;
    expect(formatRelativeDate(twoHoursAgo, "zh")).toContain("小时前");
    expect(formatRelativeDate(twoHoursAgo, "en")).toContain("hours ago");
  });

  it("neutralizes spreadsheet formulas while preserving normal cells", () => {
    expect(escapeCsvCell('=HYPERLINK("https://evil")')).toBe('"\'=HYPERLINK(""https://evil"")"');
    expect(escapeCsvCell("checkout,api")).toBe('"checkout,api"');
    expect(escapeCsvCell(42)).toBe("42");
  });
});
