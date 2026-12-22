import { beforeEach, describe, expect, it } from "vitest";
import {
  clearPinnedInvestigation,
  matchesPinnedInvestigation,
  pinInvestigation,
  pinnedInvestigationHref,
  readPinnedInvestigation,
} from "./investigation";

describe("pinned investigation helpers", () => {
  beforeEach(() => {
    clearPinnedInvestigation();
  });

  it("stores and reconstructs the current investigation context", () => {
    const pinned = pinInvestigation({
      title: "Trace 4bf92f35",
      pathname: "/traces/4bf92f3577b34da6a3ce929d0e0e4736",
      searchStr: "?range=1h",
      trail: ["Traces", "Trace 4bf92f35"],
      carried: ["trace_id=4bf92f35", "range=1h"],
    });
    expect(readPinnedInvestigation()).toMatchObject(pinned);
    expect(pinnedInvestigationHref(pinned)).toBe("/console/traces/4bf92f3577b34da6a3ce929d0e0e4736?range=1h");
  });

  it("clears pinned state and ignores malformed stored values", () => {
    pinInvestigation({
      title: "Logs",
      pathname: "/logs",
      searchStr: "",
      trail: ["Logs"],
      carried: ["severity>=error"],
    });
    clearPinnedInvestigation();
    expect(readPinnedInvestigation()).toBeNull();

    window.localStorage.setItem("pitot.console.pinnedInvestigation", "{not-json");
    expect(readPinnedInvestigation()).toBeNull();
  });

  it("includes a pinned time range in the reopen URL", () => {
    const pinned = {
      title: "Logs",
      pathname: "/logs",
      searchStr: "?q=severity%3E%3Derror",
      trail: ["Logs"],
      carried: ["severity>=error"],
      range: "6h",
      pinnedAt: Date.now(),
    } as never;
    expect(pinnedInvestigationHref(pinned)).toBe("/console/logs?q=severity%3E%3Derror&range=6h");
  });

  it("does not treat an investigation with a different time range as pinned", () => {
    const pinned = pinInvestigation({
      title: "Logs",
      pathname: "/logs",
      searchStr: "?q=severity%3Aerror",
      trail: ["Logs"],
      carried: ["severity:error"],
      range: "1h",
    });

    expect(matchesPinnedInvestigation(pinned, "/logs", "?q=severity%3Aerror", "1h")).toBe(true);
    expect(matchesPinnedInvestigation(pinned, "/logs", "?q=severity%3Aerror", "6h")).toBe(false);
    expect(matchesPinnedInvestigation(null, "/logs", "?q=severity%3Aerror", "1h")).toBe(false);
  });
});
