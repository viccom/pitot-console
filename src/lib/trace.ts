import type { TraceSpan } from "@/api/types";

export type TraceNode = {
  span: TraceSpan;
  depth: number;
  startMs: number;
  endMs: number;
  children: TraceNode[];
};

export type TraceModel = {
  root: TraceNode | null;
  flat: TraceNode[];
  startMs: number;
  totalMs: number;
  byId: Map<string, TraceNode>;
  criticalIds: Set<string>;
};

function startOf(span: TraceSpan): number {
  const parsed = Date.parse(span.start);
  return Number.isFinite(parsed) ? parsed : 0;
}

function durationOf(span: TraceSpan): number {
  return Number.isFinite(span.duration_ms) ? Math.max(0, span.duration_ms) : 0;
}

export function buildTraceModel(spans: TraceSpan[]): TraceModel {
  if (spans.length === 0) {
    return { root: null, flat: [], startMs: 0, totalMs: 1, byId: new Map(), criticalIds: new Set() };
  }
  const byId = new Map<string, TraceNode>();
  for (const span of spans) {
    const startMs = startOf(span);
    byId.set(span.span_id, {
      span,
      depth: 0,
      startMs,
      endMs: startMs + durationOf(span),
      children: [],
    });
  }

  const roots: TraceNode[] = [];
  for (const node of byId.values()) {
    const parentId = node.span.parent_span_id;
    const parent = parentId ? byId.get(parentId) : undefined;
    if (parent && parent !== node) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  roots.sort((a, b) => a.startMs - b.startMs || b.span.duration_ms - a.span.duration_ms);

  const visit = (node: TraceNode, depth: number, seen: Set<string>): TraceNode[] => {
    if (seen.has(node.span.span_id)) return [];
    seen.add(node.span.span_id);
    node.depth = depth;
    node.children.sort((a, b) => a.startMs - b.startMs || b.span.duration_ms - a.span.duration_ms);
    const flat = [node];
    for (const child of node.children) flat.push(...visit(child, depth + 1, seen));
    return flat;
  };

  const seen = new Set<string>();
  const flat: TraceNode[] = [];
  for (const root of roots) flat.push(...visit(root, 0, seen));
  // Spans in a parent cycle are unreachable from a root; keep them visible.
  for (const node of byId.values()) {
    if (!seen.has(node.span.span_id)) flat.push(...visit(node, 0, seen));
  }

  const minStart = Math.min(...[...byId.values()].map((node) => node.startMs));
  const maxEnd = Math.max(...[...byId.values()].map((node) => node.endMs));
  const root = roots[0] ?? flat[0] ?? null;

  const criticalIds = new Set<string>();
  let cursor: TraceNode | null = root;
  while (cursor && !criticalIds.has(cursor.span.span_id)) {
    criticalIds.add(cursor.span.span_id);
    if (cursor.children.length === 0) break;
    cursor = cursor.children.reduce((best, child) =>
      child.span.duration_ms > best.span.duration_ms ? child : best,
    );
  }

  return {
    root,
    flat,
    startMs: minStart,
    totalMs: Math.max(1, maxEnd - minStart),
    byId,
    criticalIds,
  };
}

export function visibleNodes(model: TraceModel, collapsed: Set<string>): TraceNode[] {
  if (collapsed.size === 0) return model.flat;
  const visible: TraceNode[] = [];
  let skipDepth: number | null = null;
  for (const node of model.flat) {
    if (skipDepth !== null && node.depth > skipDepth) continue;
    skipDepth = null;
    visible.push(node);
    if (collapsed.has(node.span.span_id) && node.children.length > 0) skipDepth = node.depth;
  }
  return visible;
}

export function spanMatchesFind(span: TraceSpan, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const haystack = [
    span.operation,
    span.service,
    span.span_id,
    span.parent_span_id ?? "",
    span.status,
    span.status_message ?? "",
    span.kind,
  ]
    .join(" ")
    .toLowerCase();
  return trimmed.split(/\s+/).every((term) => haystack.includes(term));
}

export type TraceKeepFilter = "error" | "payments" | "slow";

export function spanMatchesKeep(span: TraceSpan, filter: TraceKeepFilter): boolean {
  switch (filter) {
    case "error":
      return /error/i.test(span.status) || Boolean(span.status_message);
    case "payments":
      return span.service.toLowerCase() === "payments";
    case "slow":
      return span.duration_ms >= 300;
  }
}

export function filterTraceNodes(nodes: TraceNode[], filters: TraceKeepFilter[]): TraceNode[] {
  if (filters.length === 0) return nodes;
  return nodes.filter((node) => filters.some((filter) => spanMatchesKeep(node.span, filter)));
}

export type FlameFrame = {
  span: TraceSpan;
  depth: number;
  lane: number;
  left: number;
  width: number;
};

export function buildFlameModel(spans: TraceSpan[]): {
  frames: FlameFrame[];
  laneCount: number;
  total: number;
} {
  if (spans.length === 0) return { frames: [], laneCount: 0, total: 0 };
  const byId = new Map(spans.map((span) => [span.span_id, span]));
  const depth = (span: TraceSpan, seen = new Set<string>()): number => {
    if (!span.parent_span_id || seen.has(span.span_id)) return 0;
    const parent = byId.get(span.parent_span_id);
    if (!parent) return 0;
    seen.add(span.span_id);
    return 1 + depth(parent, seen);
  };
  const starts = spans.map((span) => startOf(span));
  const start = Math.min(...starts);
  const end = Math.max(...spans.map((span) => startOf(span) + durationOf(span)));
  const total = Math.max(1, end - start);
  const raw = spans
    .map((span) => {
      const spanStart = startOf(span);
      const duration = durationOf(span);
      return {
        span,
        depth: depth(span),
        start: spanStart,
        end: spanStart + duration,
        left: ((spanStart - start) / total) * 100,
        width: (duration / total) * 100,
      };
    })
    .sort((a, b) => a.depth - b.depth || a.start - b.start || b.span.duration_ms - a.span.duration_ms);

  const frames: FlameFrame[] = [];
  let laneOffset = 0;
  const depths = [...new Set(raw.map((frame) => frame.depth))].sort((a, b) => a - b);
  for (const currentDepth of depths) {
    const laneEnds: number[] = [];
    for (const frame of raw.filter((item) => item.depth === currentDepth)) {
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= frame.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = frame.end;
      frames.push({
        span: frame.span,
        depth: frame.depth,
        lane: laneOffset + lane,
        left: frame.left,
        width: frame.width,
      });
    }
    laneOffset += Math.max(laneEnds.length, 1);
  }
  return { frames, laneCount: laneOffset, total };
}

export function criticalPathNodes(model: TraceModel): TraceNode[] {
  if (!model.root) return [];
  const path: TraceNode[] = [];
  const seen = new Set<string>();
  let cursor: TraceNode | null = model.root;
  while (cursor && !seen.has(cursor.span.span_id)) {
    seen.add(cursor.span.span_id);
    path.push(cursor);
    if (cursor.children.length === 0) break;
    cursor = cursor.children.reduce((best, child) =>
      child.span.duration_ms > best.span.duration_ms ? child : best,
    );
  }
  return path;
}
