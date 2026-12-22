import { useMemo, useSyncExternalStore } from "react";
import { readStorage, removeStorage, writeStorage } from "./storage";

export type PinnedInvestigation = {
  title: string;
  pathname: string;
  searchStr: string;
  trail: string[];
  carried: string[];
  range?: string;
  pinnedAt: number;
};

const storageKey = "pitot.console.pinnedInvestigation";
const changeEvent = "pitot:pinned-investigation";

function emitChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(changeEvent));
}

function subscribe(callback: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(changeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function snapshot(): string {
  return readStorage(storageKey) ?? "";
}

function parsePinned(raw: string): PinnedInvestigation | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PinnedInvestigation>;
    if (
      typeof parsed.title !== "string" ||
      typeof parsed.pathname !== "string" ||
      typeof parsed.searchStr !== "string" ||
      !Array.isArray(parsed.trail) ||
      !parsed.trail.every((item) => typeof item === "string") ||
      !Array.isArray(parsed.carried) ||
      !parsed.carried.every((item) => typeof item === "string")
    ) {
      return null;
    }
    return {
      title: parsed.title,
      pathname: parsed.pathname,
      searchStr: parsed.searchStr,
      trail: parsed.trail,
      carried: parsed.carried,
      range: typeof parsed.range === "string" ? parsed.range : undefined,
      pinnedAt: typeof parsed.pinnedAt === "number" ? parsed.pinnedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function readPinnedInvestigation(): PinnedInvestigation | null {
  return parsePinned(snapshot());
}

export function pinInvestigation(input: Omit<PinnedInvestigation, "pinnedAt">): PinnedInvestigation {
  const record = { ...input, pinnedAt: Date.now() };
  writeStorage(storageKey, JSON.stringify(record));
  emitChange();
  return record;
}

export function clearPinnedInvestigation(): void {
  removeStorage(storageKey);
  emitChange();
}

export function pinnedInvestigationHref(pinned: PinnedInvestigation): string {
  const base = `/console${pinned.pathname}${pinned.searchStr}`;
  if (!pinned.range) return base;
  const [path, query = ""] = base.split("?");
  const params = new URLSearchParams(query);
  params.set("range", pinned.range);
  return `${path}?${params.toString()}`;
}

export function matchesPinnedInvestigation(
  pinned: PinnedInvestigation | null,
  pathname: string,
  searchStr: string,
  range: string,
): boolean {
  return pinned?.pathname === pathname && pinned.searchStr === searchStr && pinned.range === range;
}

export function usePinnedInvestigation(): PinnedInvestigation | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  return useMemo(() => parsePinned(raw), [raw]);
}
