import type { Panel, PanelResult, Unit } from "@/api/types";
import {
  dimensionColumnsOf,
  formatCellValue,
  frameRows,
  frameToBars,
  frameToLogs,
  frameToStat,
  frameToTimeSeries,
  measureColumnsOf,
} from "./frame";
import { formatUnit } from "./format";

export type ServiceMapNode = {
  id: string;
  label: string;
  meta: string;
  status: "ok" | "warn" | "bad";
  x: number;
  y: number;
  width: number;
};

export type ServiceMapEdge = { from: string; to: string; alert?: boolean };

export type PanelBadgeTone = "success" | "warning" | "danger" | "accent" | "info" | "outline" | "";

export type DashboardPanelBody =
  | {
      kind: "timeseries";
      labels: string[];
      series: Array<{ name: string; values: number[] }>;
      previous?: number[];
      valueLabel?: string;
      threshold?: { value: number; label: string };
      footerLeft?: string;
      footerRight?: string;
    }
  | {
      kind: "stat";
      value: string;
      unit?: string;
      delta?: string;
      deltaTone?: "good" | "bad" | "neutral";
      badge?: { tone: PanelBadgeTone; text: string };
      caption?: string;
      sparkline?: number[];
      footerLeft?: string;
      footerRight?: string;
      footerBadge?: { tone: PanelBadgeTone; text: string };
    }
  | {
      kind: "bars";
      rows: Array<{ label: string; value: number; display: string; baseline?: number }>;
      footerLeft?: string;
      footerRight?: string;
    }
  | {
      kind: "service_map";
      nodes: ServiceMapNode[];
      edges: ServiceMapEdge[];
      footerLeft?: string;
      footerRight?: string;
    }
  | {
      kind: "log_list";
      rows: Array<{ time: string; severity: string; message: string }>;
      footerLeft?: string;
      footerRight?: string;
    }
  | {
      kind: "table";
      columns: string[];
      rows: string[][];
      footerLeft?: string;
      footerRight?: string;
    }
  | { kind: "text"; content: string; footerLeft?: string; footerRight?: string };

export type DashboardPanelModel = {
  id: string;
  title: string;
  subtitle?: string;
  width: number;
  height: "s" | "m" | "l";
  body: DashboardPanelBody;
};

export type PanelCopy = {
  noData: string;
  noDataWindow: string;
  panelError: string;
};

const defaultPanelCopy: PanelCopy = {
  noData: "No data returned.",
  noDataWindow: "No data in this window.",
  panelError: "Panel could not run.",
};

function clampWidth(width: number | undefined): number {
  if (!width || !Number.isFinite(width)) return 6;
  return Math.min(12, Math.max(3, Math.round(width)));
}

function tableFallback(result: PanelResult, copy: PanelCopy): DashboardPanelBody {
  if (!result.frame) return { kind: "text", content: result.error ?? copy.noData };
  const columns = result.frame.columns.map((column) => column.name);
  const rows = frameRows(result.frame).map((row) =>
    result.frame!.columns.map((column) => formatCellValue(row[column.name] ?? null, column)),
  );
  return { kind: "table", columns, rows };
}

function serviceMapFromFrame(result: PanelResult, copy: PanelCopy): DashboardPanelBody {
  if (!result.frame) return tableFallback(result, copy);
  const columns = result.frame.columns;
  const sourceColumn = columns.find((column) => /^(source|from|parent|caller|client)$/i.test(column.name));
  const targetColumn = columns.find((column) => /^(target|to|child|callee|server)$/i.test(column.name));
  if (!sourceColumn || !targetColumn) return tableFallback(result, copy);
  const rows = frameRows(result.frame);
  const measure = measureColumnsOf(result.frame)[0];
  const names = new Set<string>();
  for (const row of rows) {
    names.add(String(row[sourceColumn.name] ?? "unknown"));
    names.add(String(row[targetColumn.name] ?? "unknown"));
  }
  const nodeNames = [...names].slice(0, 12);
  const perRow = Math.max(2, Math.ceil(nodeNames.length / 3));
  const nodes: ServiceMapNode[] = nodeNames.map((name, index) => {
    const column = Math.floor(index / perRow);
    const row = index % perRow;
    const outgoing = rows.filter((item) => String(item[sourceColumn.name] ?? "") === name).length;
    const incoming = rows.filter((item) => String(item[targetColumn.name] ?? "") === name).length;
    return {
      id: name,
      label: name,
      meta: `${outgoing + incoming} edges`,
      status: outgoing > 3 ? "warn" : "ok",
      x: 14 + column * 190,
      y: 18 + row * 58,
      width: 130,
    };
  });
  const edges: ServiceMapEdge[] = rows.map((row) => ({
    from: String(row[sourceColumn.name] ?? ""),
    to: String(row[targetColumn.name] ?? ""),
    alert: measure ? Number(row[measure.name] ?? 0) > 0 && /error/i.test(measure.name) : false,
  }));
  return { kind: "service_map", nodes, edges };
}

function statFromResult(panel: Panel, result: PanelResult, copy: PanelCopy): DashboardPanelBody {
  const stat = frameToStat(result.frame, panel.unit);
  if (!stat) return tableFallback(result, copy);
  const previous = frameToStat(result.previous, panel.unit);
  let delta: string | undefined;
  let deltaTone: "good" | "bad" | "neutral" = "neutral";
  if (previous && previous.value !== 0) {
    const change = (stat.value - previous.value) / Math.abs(previous.value);
    const sign = change > 0 ? "▲" : change < 0 ? "▼" : "";
    delta = `${sign} ${Math.abs(change * 100).toFixed(1)}%`;
    if (change !== 0) {
      const lowerIsBetter = panel.better !== "higher";
      deltaTone = change < 0 === lowerIsBetter ? "good" : "bad";
    }
  }
  const measures = measureColumnsOf(result.frame);
  const sparkline = measures[0]
    ? frameRows(result.frame).map((row) => Number(row[measures[0].name] ?? 0) || 0)
    : undefined;
  const threshold = panel.thresholds?.find((item) => item.status === "bad") ?? panel.thresholds?.[0];
  const badge = threshold
    ? {
        tone: (threshold.status === "bad"
          ? "danger"
          : threshold.status === "warn"
            ? "warning"
            : "success") as PanelBadgeTone,
        text: threshold.label ?? `threshold ${formatUnit(threshold.value, panel.unit as Unit | undefined)}`,
      }
    : undefined;
  return {
    kind: "stat",
    value: stat.display,
    delta,
    deltaTone,
    badge,
    caption: `${result.frame?.rows ?? 0} data points`,
    sparkline: sparkline && sparkline.length > 1 ? sparkline : undefined,
  };
}

export function panelResultToModel(
  panel: Panel,
  result: PanelResult,
  copy: PanelCopy = defaultPanelCopy,
): DashboardPanelModel {
  const width = clampWidth(panel.width ?? panel.grid?.w);
  const base = {
    id: panel.id,
    title: panel.title,
    subtitle: panel.description,
    width,
    height: panel.height ?? "m",
  };
  if (result.status === "error" || result.status === "invalid") {
    return {
      ...base,
      body: { kind: "text", content: result.error ?? result.diagnosis ?? copy.panelError },
    };
  }
  if (result.status === "empty" || !result.frame || result.frame.rows === 0) {
    return { ...base, body: { kind: "text", content: result.frame?.note ?? copy.noDataWindow } };
  }

  switch (panel.viz) {
    case "timeseries": {
      const data = frameToTimeSeries(result.frame);
      if (data.series.length === 0) return { ...base, body: tableFallback(result, copy) };
      const previous = result.previous ? frameToTimeSeries(result.previous).series[0]?.values : undefined;
      const threshold = panel.thresholds?.[0];
      const latest = data.series[0]?.values.at(-1);
      return {
        ...base,
        body: {
          kind: "timeseries",
          labels: data.labels,
          series: data.series.map((item) => ({ name: item.name, values: item.values })),
          previous,
          valueLabel: latest !== undefined ? formatUnit(latest, panel.unit as Unit | undefined) : undefined,
          threshold: threshold
            ? {
                value: threshold.value,
                label: threshold.label ?? formatUnit(threshold.value, panel.unit as Unit | undefined),
              }
            : undefined,
        },
      };
    }
    case "stat":
    case "gauge":
      return { ...base, body: statFromResult(panel, result, copy) };
    case "bar": {
      const rows = frameToBars(result.frame);
      if (rows.length === 0) return { ...base, body: tableFallback(result, copy) };
      return { ...base, body: { kind: "bars", rows } };
    }
    case "logs":
    case "log_patterns": {
      const logs = frameToLogs(result.frame);
      if (logs.length === 0) return { ...base, body: tableFallback(result, copy) };
      return {
        ...base,
        body: {
          kind: "log_list",
          rows: logs.slice(0, 8).map((log) => ({
            time: log.timeLabel,
            severity: log.severity,
            message: log.body,
          })),
        },
      };
    }
    case "service_map":
      return { ...base, body: serviceMapFromFrame(result, copy) };
    case "text":
      return { ...base, body: { kind: "text", content: panel.content ?? result.frame.note ?? "" } };
    default:
      return { ...base, body: tableFallback(result, copy) };
  }
}

export function panelModelFromDemo(panel: Panel, body: DashboardPanelBody): DashboardPanelModel {
  return {
    id: panel.id,
    title: panel.title,
    subtitle: panel.description,
    width: clampWidth(panel.width ?? panel.grid?.w),
    height: panel.height ?? "m",
    body,
  };
}

export function primaryDimension(frame: PanelResult["frame"]): string | null {
  return dimensionColumnsOf(frame)[0]?.name ?? null;
}
