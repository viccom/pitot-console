import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { readStorage, writeStorage } from "@/lib/storage";

export const timeRanges = ["15m", "1h", "6h", "24h", "7d"] as const;
export type TimeRange = (typeof timeRanges)[number];
export const timeRangeChangeEvent = "pitot:range-change";
export const timeRangeStorageKey = "pitot.console.range";

type TimeRangeContextValue = {
  range: TimeRange;
  setRange: (range: TimeRange) => void;
  timeSpec: { range: TimeRange };
};

const TimeRangeContext = createContext<TimeRangeContextValue | null>(null);

export function isTimeRange(value: unknown): value is TimeRange {
  return typeof value === "string" && timeRanges.includes(value as TimeRange);
}

export function parseTimeRange(value: unknown): TimeRange | undefined {
  return isTimeRange(value) ? value : undefined;
}

export function readUrlTimeRange(search = typeof window === "undefined" ? "" : window.location.search) {
  if (!search) return undefined;
  return parseTimeRange(new URLSearchParams(search).get("range"));
}

export function readStoredTimeRange(): TimeRange {
  return parseTimeRange(readStorage(timeRangeStorageKey)) ?? "1h";
}

function syncUrlRange(next: TimeRange): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("range") === next) return;
  url.searchParams.set("range", next);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function initialRange(): TimeRange {
  return readUrlTimeRange() ?? readStoredTimeRange();
}

export function TimeRangeProvider({ children }: { children: ReactNode }) {
  const [range, setRangeState] = useState<TimeRange>(initialRange);
  const rangeRef = useRef(range);
  const previousRangeRef = useRef(range);
  const setRange = useCallback((next: TimeRange) => {
    if (next === rangeRef.current) return;
    rangeRef.current = next;
    setRangeState(next);
    writeStorage(timeRangeStorageKey, next);
    syncUrlRange(next);
  }, []);
  useEffect(() => {
    if (previousRangeRef.current === range) return;
    previousRangeRef.current = range;
    window.dispatchEvent(new CustomEvent(timeRangeChangeEvent, { detail: range }));
  }, [range]);
  const value = useMemo<TimeRangeContextValue>(
    () => ({ range, setRange, timeSpec: { range } }),
    [range, setRange],
  );
  return <TimeRangeContext.Provider value={value}>{children}</TimeRangeContext.Provider>;
}

export function useTimeRange(): TimeRangeContextValue {
  const context = useContext(TimeRangeContext);
  if (!context) throw new Error("useTimeRange must be used inside TimeRangeProvider");
  return context;
}
