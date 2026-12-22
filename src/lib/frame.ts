import type { Cell, Column, Frame } from "@/api/types";
import { formatDecimal, formatNumber, formatTime, formatUnit } from "./format";

export type TimePoint = { label: string; value: number };
export type TimeSeriesData = {
  labels: string[];
  series: Array<{ name: string; values: number[]; unit?: string }>;
  timeColumn?: Column;
};

export function frameRowCount(frame: Frame | undefined): number {
  if (!frame) return 0;
  return frame.rows ?? frame.values[0]?.length ?? 0;
}

export function frameRows(frame: Frame | undefined): Array<Record<string, Cell>> {
  if (!frame) return [];
  const rows: Array<Record<string, Cell>> = [];
  const count = frameRowCount(frame);
  for (let row = 0; row < count; row += 1) {
    const item: Record<string, Cell> = {};
    for (let column = 0; column < frame.columns.length; column += 1) {
      item[frame.columns[column].name] = frame.values[column]?.[row] ?? null;
    }
    rows.push(item);
  }
  return rows;
}

export function timeColumnOf(frame: Frame | undefined): Column | undefined {
  return frame?.columns.find(
    (column) => column.role === "time" || /^(time|timestamp|start|start_time)$/i.test(column.name),
  );
}

export function dimensionColumnsOf(frame: Frame | undefined): Column[] {
  if (!frame) return [];
  const time = timeColumnOf(frame);
  return frame.columns.filter(
    (column) => column !== time && (column.role === "dimension" || column.type === "string"),
  );
}

export function measureColumnsOf(frame: Frame | undefined): Column[] {
  if (!frame) return [];
  const time = timeColumnOf(frame);
  return frame.columns.filter(
    (column) => column !== time && (column.role === "measure" || column.type === "number"),
  );
}

function labelForTime(value: Cell): string {
  if (typeof value === "number") return formatTime(value);
  if (typeof value === "string") return formatTime(value);
  return "—";
}

export function frameToTimeSeries(frame: Frame | undefined): TimeSeriesData {
  if (!frame) return { labels: [], series: [] };
  const rows = frameRows(frame);
  const timeColumn = timeColumnOf(frame);
  const measures = measureColumnsOf(frame);
  const labels = timeColumn
    ? rows.map((row) => labelForTime(row[timeColumn.name]))
    : rows.map((_, index) => String(index + 1));
  return {
    labels,
    timeColumn,
    series: measures.map((column) => ({
      name: column.name,
      unit: column.unit,
      values: rows.map((row) => {
        const value = Number(row[column.name]);
        return Number.isFinite(value) ? value : 0;
      }),
    })),
  };
}

export type BarDatum = { label: string; value: number; display: string };

export function frameToBars(frame: Frame | undefined, limit = 8): BarDatum[] {
  if (!frame) return [];
  const rows = frameRows(frame);
  const dimensions = dimensionColumnsOf(frame);
  const measures = measureColumnsOf(frame);
  const dimension = dimensions[0];
  const measure = measures[0];
  if (!measure) return [];
  return rows
    .map((row) => {
      const raw = Number(row[measure.name] ?? 0);
      const value = Number.isFinite(raw) ? raw : 0;
      const label = dimension ? String(row[dimension.name] ?? "—") : measure.name;
      return { label, value, display: formatUnit(value, measure.unit as never) };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export function frameToStat(
  frame: Frame | undefined,
  unit?: string,
): { value: number; display: string; unitLabel?: string } | null {
  if (!frame) return null;
  const measures = measureColumnsOf(frame);
  if (measures.length === 0) return null;
  const measure = measures[0];
  const measureIndex = frame.columns.findIndex((column) => column.name === measure.name);
  const total = frame.totals?.[measureIndex];
  const rows = frameRows(frame);
  const last = rows.at(-1)?.[measure.name];
  const raw = typeof total === "number" ? total : Number(last ?? 0);
  if (!Number.isFinite(raw)) return null;
  const unitName = unit ?? measure.unit;
  return { value: raw, display: formatUnit(raw, unitName), unitLabel: unitName };
}

export type LogRow = {
  time: number | string;
  timeLabel: string;
  severity: string;
  service: string;
  body: string;
  trace_id: string;
  span_id: string;
  namespace: string;
  attributes?: Record<string, unknown>;
  resource?: Record<string, unknown>;
  raw: Record<string, Cell>;
};

export function frameToLogs(frame: Frame | undefined): LogRow[] {
  if (!frame) return [];
  return frameRows(frame).map((row) => {
    const timeValue = row.time ?? row.timestamp ?? row.start ?? null;
    const timeNumber = typeof timeValue === "number" ? timeValue : Date.parse(String(timeValue ?? ""));
    const severity = String(row.severity ?? row.level ?? "INFO").toUpperCase();
    const body = String(row.body ?? row.message ?? "");
    const traceId = String(row.trace_id ?? "");
    return {
      time: Number.isFinite(timeNumber) ? timeNumber : String(timeValue ?? ""),
      timeLabel: Number.isFinite(timeNumber)
        ? formatTime(timeNumber, true)
        : formatTime(String(timeValue ?? "")),
      severity,
      service: String(row.service ?? ""),
      body,
      trace_id: traceId,
      span_id: String(row.span_id ?? ""),
      namespace: String(row.namespace ?? ""),
      raw: row,
    };
  });
}

export type OutlierRow = { label: string; currentShare: number; baselineShare: number; delta: number };

export function computeOutliers(current: Frame | undefined, previous: Frame | undefined): OutlierRow[] {
  if (!current || !previous) return [];
  const currentRows = frameRows(current);
  const previousRows = frameRows(previous);
  const dimensions = dimensionColumnsOf(current);
  const measures = measureColumnsOf(current);
  const dimension = dimensions[0];
  const measure = measures[0];
  if (!dimension || !measure) return [];

  const totals = (rows: Array<Record<string, Cell>>) =>
    rows.reduce((sum, row) => sum + Math.max(0, Number(row[measure.name] ?? 0) || 0), 0);
  const currentTotal = totals(currentRows);
  const previousTotal = totals(previousRows);
  if (currentTotal <= 0 || previousTotal <= 0) return [];

  const previousMap = new Map<string, number>();
  for (const row of previousRows) {
    const key = String(row[dimension.name] ?? "—");
    previousMap.set(key, (previousMap.get(key) ?? 0) + Math.max(0, Number(row[measure.name] ?? 0) || 0));
  }
  const currentMap = new Map<string, number>();
  for (const row of currentRows) {
    const key = String(row[dimension.name] ?? "—");
    currentMap.set(key, (currentMap.get(key) ?? 0) + Math.max(0, Number(row[measure.name] ?? 0) || 0));
  }
  return [...currentMap.entries()]
    .map(([label, value]) => {
      const currentShare = value / currentTotal;
      const baselineShare = (previousMap.get(label) ?? 0) / previousTotal;
      return { label, currentShare, baselineShare, delta: currentShare - baselineShare };
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 4);
}

export function formatCellValue(value: Cell, column: Column): string {
  if (value === null || value === undefined) return "—";
  if (column.type === "number" && typeof value === "number") {
    return column.unit ? formatUnit(value, column.unit) : formatNumber(value);
  }
  if (column.type === "time") {
    return typeof value === "number" ? formatTime(value) : formatTime(value);
  }
  if (column.unit === "ratio" || column.unit === "percent") return formatDecimal(Number(value));
  return String(value);
}
