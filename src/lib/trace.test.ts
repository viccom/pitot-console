import { describe, expect, it } from "vitest";
import type { TraceSpan } from "@/api/types";
import {
  buildFlameModel,
  buildTraceModel,
  criticalPathNodes,
  filterTraceNodes,
  spanMatchesFind,
  spanMatchesKeep,
  visibleNodes,
} from "./trace";

function span(
  input: Pick<TraceSpan, "span_id" | "service" | "operation" | "start" | "duration_ms"> & Partial<TraceSpan>,
): TraceSpan {
  return {
    kind: "INTERNAL",
    status: "STATUS_CODE_OK",
    ...input,
  };
}

const base = "2026-12-22T14:00:00.000Z";
const at = (milliseconds: number) => new Date(Date.parse(base) + milliseconds).toISOString();

const spans: TraceSpan[] = [
  span({ span_id: "root", service: "gateway", operation: "GET /checkout", start: at(0), duration_ms: 1000 }),
  span({
    span_id: "a",
    parent_span_id: "root",
    service: "checkout",
    operation: "charge",
    start: at(100),
    duration_ms: 700,
    status: "STATUS_CODE_ERROR",
    status_message: "timeout",
  }),
  span({
    span_id: "b",
    parent_span_id: "root",
    service: "cart",
    operation: "get cart",
    start: at(200),
    duration_ms: 300,
  }),
  span({
    span_id: "c",
    parent_span_id: "a",
    service: "payments",
    operation: "charge",
    start: at(300),
    duration_ms: 450,
    status: "STATUS_CODE_ERROR",
  }),
  span({
    span_id: "d",
    parent_span_id: "a",
    service: "payments",
    operation: "audit",
    start: at(500),
    duration_ms: 100,
  }),
];

describe("trace model", () => {
  it("builds hierarchy, depths, and critical path", () => {
    const model = buildTraceModel(spans);
    expect(model.root?.span.span_id).toBe("root");
    expect(model.totalMs).toBe(1000);
    expect(model.flat.map((node) => [node.span.span_id, node.depth])).toEqual([
      ["root", 0],
      ["a", 1],
      ["c", 2],
      ["d", 2],
      ["b", 1],
    ]);
    expect([...model.criticalIds]).toEqual(["root", "a", "c"]);
    expect(criticalPathNodes(model).map((node) => node.span.span_id)).toEqual(["root", "a", "c"]);
  });

  it("hides collapsed descendants but keeps siblings visible", () => {
    const model = buildTraceModel(spans);
    const visible = visibleNodes(model, new Set(["a"]));
    expect(visible.map((node) => node.span.span_id)).toEqual(["root", "a", "b"]);
  });

  it("supports find and keep filters", () => {
    expect(spanMatchesFind(spans[1], "timeout")).toBe(true);
    expect(spanMatchesFind(spans[1], "payments")).toBe(false);
    expect(spanMatchesFind(spans[3], "payments charge")).toBe(true);
    expect(spanMatchesFind(spans[0], " ")).toBe(true);

    expect(spanMatchesKeep(spans[1], "error")).toBe(true);
    expect(spanMatchesKeep(spans[0], "error")).toBe(false);
    expect(spanMatchesKeep(spans[3], "payments")).toBe(true);
    expect(spanMatchesKeep(spans[2], "slow")).toBe(true);
    expect(spanMatchesKeep(spans[4], "slow")).toBe(false);

    const model = buildTraceModel(spans);
    expect(filterTraceNodes(model.flat, ["payments"]).map((node) => node.span.span_id)).toEqual(["c", "d"]);
    expect(filterTraceNodes(model.flat, ["error", "payments"]).map((node) => node.span.span_id)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("lays out flame frames by depth and overlapping lanes", () => {
    const flame = buildFlameModel(spans);
    expect(flame.frames).toHaveLength(5);
    expect(flame.laneCount).toBe(5);
    expect(flame.total).toBe(1000);
    const root = flame.frames.find((frame) => frame.span.span_id === "root");
    const child = flame.frames.find((frame) => frame.span.span_id === "a");
    expect(root?.left).toBe(0);
    expect(root?.width).toBe(100);
    expect(child?.left).toBeCloseTo(10);
    expect(child?.width).toBeCloseTo(70);
  });

  it("terminates on parent cycles", () => {
    const cyclic: TraceSpan[] = [
      span({
        span_id: "x",
        parent_span_id: "y",
        service: "a",
        operation: "x",
        start: at(0),
        duration_ms: 10,
      }),
      span({ span_id: "y", parent_span_id: "x", service: "b", operation: "y", start: at(2), duration_ms: 5 }),
    ];
    const model = buildTraceModel(cyclic);
    expect(model.flat).toHaveLength(2);
    expect(criticalPathNodes(model).length).toBeLessThanOrEqual(2);
    expect(buildFlameModel(cyclic).frames).toHaveLength(2);
  });
});
