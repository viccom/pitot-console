import { readStorage, writeStorage } from "./storage";

export const savedLogSearchesStorageKey = "pitot.console.savedLogSearches";
const maxSavedSearches = 20;
const legacyAllLogsLabels = new Set(["(all logs)", "(全部日志)"]);

export function normalizeSavedSearch(value: string): string {
  const trimmed = value.trim();
  return legacyAllLogsLabels.has(trimmed) ? "" : trimmed;
}

export function parseSavedSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const value = normalizeSavedSearch(item);
      if (seen.has(value)) continue;
      seen.add(value);
      result.push(value);
    }
    return result.slice(-maxSavedSearches);
  } catch {
    return [];
  }
}

export function loadSavedSearches(): string[] {
  return parseSavedSearches(readStorage(savedLogSearchesStorageKey));
}

export function persistSavedSearches(items: string[]): void {
  writeStorage(savedLogSearchesStorageKey, JSON.stringify(items.slice(-maxSavedSearches)));
}

export function addSavedSearch(items: string[], queryText: string): string[] {
  const value = normalizeSavedSearch(queryText);
  const next = [...items.filter((item) => item !== value), value].slice(-maxSavedSearches);
  persistSavedSearches(next);
  return next;
}

export function removeSavedSearch(items: string[], value: string): string[] {
  const next = items.filter((item) => item !== value);
  persistSavedSearches(next);
  return next;
}
