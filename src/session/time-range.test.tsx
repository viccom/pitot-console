import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseTimeRange,
  readStoredTimeRange,
  readUrlTimeRange,
  TimeRangeProvider,
  timeRangeChangeEvent,
  timeRangeStorageKey,
  type TimeRange,
  useTimeRange,
} from "./TimeRangeProvider";

function RangeProbe() {
  const { range, setRange } = useTimeRange();
  return (
    <>
      <output>{range}</output>
      <button type="button" onClick={() => setRange("6h")}>
        set range
      </button>
    </>
  );
}

let observedRangeChange = "";

function RangeListenerProbe() {
  const { range, setRange } = useTimeRange();
  useEffect(() => {
    const onChange = (event: Event) => {
      observedRangeChange = `${range}:${(event as CustomEvent<TimeRange>).detail}`;
    };
    window.addEventListener(timeRangeChangeEvent, onChange);
    return () => window.removeEventListener(timeRangeChangeEvent, onChange);
  }, [range]);
  return (
    <button type="button" onClick={() => setRange("6h")}>
      listen and set range
    </button>
  );
}

describe("time range state", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("uses the URL range when the app is opened from a shared link", () => {
    window.localStorage.setItem(timeRangeStorageKey, "1h");
    window.history.replaceState({}, "", "/console/logs?range=6h");

    render(
      <TimeRangeProvider>
        <RangeProbe />
      </TimeRangeProvider>,
    );

    expect(screen.getByText("6h")).toBeInTheDocument();
    expect(readUrlTimeRange()).toBe("6h");
    expect(readStoredTimeRange()).toBe("1h");
  });

  it("falls back to the persisted range for an ordinary URL", () => {
    window.localStorage.setItem(timeRangeStorageKey, "24h");

    render(
      <TimeRangeProvider>
        <RangeProbe />
      </TimeRangeProvider>,
    );

    expect(screen.getByText("24h")).toBeInTheDocument();
    expect(readUrlTimeRange()).toBeUndefined();
  });

  it("rejects unknown and malformed range values", () => {
    expect(parseTimeRange("6h")).toBe("6h");
    expect(parseTimeRange("custom")).toBeUndefined();
    expect(parseTimeRange("")).toBeUndefined();
    expect(parseTimeRange(null)).toBeUndefined();
  });

  it("writes UI range changes back to the current URL", () => {
    window.history.replaceState({}, "", "/console/dashboards/checkout-overview?range=1h");

    render(
      <TimeRangeProvider>
        <RangeProbe />
      </TimeRangeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "set range" }));

    expect(screen.getByText("6h")).toBeInTheDocument();
    expect(window.location.search).toBe("?range=6h");
  });

  it("notifies subscribers after the new range is committed to React state", () => {
    observedRangeChange = "";
    window.history.replaceState({}, "", "/console/logs?range=1h");

    render(
      <TimeRangeProvider>
        <RangeListenerProbe />
      </TimeRangeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "listen and set range" }));

    expect(observedRangeChange).toBe("6h:6h");
  });
});
