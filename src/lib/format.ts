import { currentLanguage } from "@/i18n";

const numberFormatter = new Intl.NumberFormat("en-US");
const compactFormatter = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const decimalFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const axisDecimalFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const percentFormatter = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
const relativeFormatters = {
  zh: new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto", style: "long" }),
  en: new Intl.RelativeTimeFormat("en-US", { numeric: "auto", style: "long" }),
};

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? numberFormatter.format(value) : "—";
}

export function formatCompact(value: number): string {
  return Number.isFinite(value) ? compactFormatter.format(value) : "—";
}

export function formatDecimal(value: number): string {
  return Number.isFinite(value) ? decimalFormatter.format(value) : "—";
}

export function formatAxisValue(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return Math.abs(value) < 10 ? axisDecimalFormatter.format(value) : compactFormatter.format(value);
}

export function formatPercent(value: number): string {
  return Number.isFinite(value) ? percentFormatter.format(value) : "—";
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  if (Math.abs(ms) >= 1000) return `${decimalFormatter.format(ms / 1000)} s`;
  return `${decimalFormatter.format(ms)} ms`;
}

export function formatUnit(value: number, unit?: string): string {
  switch (unit) {
    case "ms":
      return formatDuration(value);
    case "s":
      return `${decimalFormatter.format(value)} s`;
    case "ns":
      return `${decimalFormatter.format(value)} ns`;
    case "percent":
      return formatPercent(value);
    case "ratio":
      return formatPercent(value);
    case "bytes":
      return formatBytes(value);
    case "per_second":
      return `${compactFormatter.format(value)}/s`;
    case "per_minute":
      return `${compactFormatter.format(value)}/min`;
    default:
      return formatAxisValue(value);
  }
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let current = Math.abs(value);
  let index = 0;
  while (current >= 1024 && index < units.length - 1) {
    current /= 1024;
    index += 1;
  }
  return `${decimalFormatter.format(current)} ${units[index]}`;
}

export function formatTime(value: string | number | Date | undefined, withMs = false): string {
  if (value === undefined || value === null || value === "") return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  if (!withMs) return `${hh}:${mm}:${ss}`;
  const mmm = String(date.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${mmm}`;
}

export function formatClock(value: number): string {
  return formatTime(value);
}

export function shortId(value: string, head = 8, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

export function parseDurationSeconds(input: string): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(s|m|h|d)?\s*$/i.exec(input);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = (match[2] ?? "s").toLowerCase();
  const multiplier = unit === "d" ? 86400 : unit === "h" ? 3600 : unit === "m" ? 60 : 1;
  return Math.round(amount * multiplier);
}

export function formatRelativeDate(
  value: string | number | undefined,
  language: "zh" | "en" = currentLanguage(),
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const now = Date.now();
  const diff = Math.max(0, now - date.getTime());
  const formatter = relativeFormatters[language];
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return formatter.format(0, "minute");
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return formatter.format(-days, "day");
  return date.toLocaleDateString(language === "zh" ? "zh-CN" : "en-US");
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadText(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
