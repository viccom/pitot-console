import { beforeEach, describe, expect, it } from "vitest";
import {
  addSavedSearch,
  loadSavedSearches,
  parseSavedSearches,
  persistSavedSearches,
  removeSavedSearch,
  savedLogSearchesStorageKey,
} from "./saved-searches";
import { removeStorage } from "./storage";

describe("saved log search helpers", () => {
  beforeEach(() => {
    removeStorage(savedLogSearchesStorageKey);
  });

  it("normalizes legacy all-logs labels, invalid entries, and duplicates", () => {
    expect(
      parseSavedSearches(JSON.stringify(["(all logs)", "severity>=error", "severity>=error", 42])),
    ).toEqual(["", "severity>=error"]);
    expect(parseSavedSearches("not-json")).toEqual([]);
    expect(parseSavedSearches(JSON.stringify({ items: [] }))).toEqual([]);
  });

  it("moves reapplied searches to the end and keeps only the latest twenty", () => {
    let saved: string[] = [];
    for (let index = 0; index < 22; index += 1) {
      saved = addSavedSearch(saved, `service:s${index}`);
    }
    expect(saved).toHaveLength(20);
    expect(saved[0]).toBe("service:s2");
    expect(saved.at(-1)).toBe("service:s21");

    expect(addSavedSearch(saved, "service:s10").at(-1)).toBe("service:s10");
  });

  it("persists additions and deletions for the next session", () => {
    persistSavedSearches(["severity>=error"]);
    const next = addSavedSearch(loadSavedSearches(), "service:checkout");
    expect(loadSavedSearches()).toEqual(["severity>=error", "service:checkout"]);
    removeSavedSearch(next, "severity>=error");
    expect(loadSavedSearches()).toEqual(["service:checkout"]);
  });
});
