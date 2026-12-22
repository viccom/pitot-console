import { queryPanels, request } from "./client";
import type { DashboardSpec, Panel, PanelResult, Query, Viz } from "./types";

export type QueryNotice = { path: string; message: string; span?: { start: number; end: number } };
export type VizCompat = { viz: Viz; requires: Array<"min_max" | "thresholds"> };
export type ParsedPitotQL = {
  query: Query;
  canonical: string;
  viz: { requested?: string; compatible: VizCompat[]; edits: Array<{ viz: Viz; text: string }> };
  notices: QueryNotice[];
};

export type FormattedPitotQL = {
  text: string;
  exactness: string;
  editable: boolean;
  reason?: string;
  requires: string[];
  notices: QueryNotice[];
  where: string[];
  measures: string[];
};

export type ParsePitotQLBody = {
  text: string;
  source?: string;
  viz?: string;
  variables?: DashboardSpec["variables"];
  window?: string;
  namespace?: string;
};

export function parsePitotQL(body: ParsePitotQLBody, signal?: AbortSignal): Promise<ParsedPitotQL> {
  return request<ParsedPitotQL>("/api/pitotql/parse", { method: "POST", json: body, signal });
}

export function formatPitotQL(
  body: { query: Query; viz?: string },
  signal?: AbortSignal,
): Promise<FormattedPitotQL> {
  return request<FormattedPitotQL>("/api/pitotql/format", { method: "POST", json: body, signal });
}

function dashboardFor(panel: Panel, range: string): DashboardSpec {
  return {
    version: 1,
    name: "Explore",
    time: { range },
    panels: [panel],
  };
}

export async function runPanel(
  panel: Panel,
  range: string,
  options: { signal?: AbortSignal; vars?: Record<string, string | string[]> } = {},
): Promise<PanelResult> {
  const results = await queryPanels(
    {
      dashboard: dashboardFor(panel, range),
      panels: [panel.id],
      time: { range },
      vars: options.vars ?? {},
      widths: { [panel.id]: 960 },
    },
    { signal: options.signal },
  );
  const result = results.find((item) => item.id === panel.id) ?? results[0];
  if (!result) throw new Error("The query returned no result.");
  return result;
}

const logLevels = ["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"];

export function logVolumePanel(query: Query): Panel {
  const levels = logLevels.map((level) => `count_if(severity = '${level}') as ${level.toLowerCase()}`);
  levels.push(
    `count_if(severity IS NULL OR severity NOT IN (${logLevels.map((level) => `'${level}'`).join(", ")})) as unspecified`,
  );
  return {
    id: "log_volume",
    title: "Log volume",
    viz: "timeseries",
    query: { from: "logs", where: query.where, bucket: "auto", measures: levels },
  };
}

export async function runLogsSearch(
  text: string,
  range: string,
  signal?: AbortSignal,
): Promise<{
  parsed: ParsedPitotQL;
  search: PanelResult;
  volume?: PanelResult;
}> {
  const parsed: ParsedPitotQL = text.trim()
    ? await parsePitotQL({ text, source: "logs", viz: "logs", window: range }, signal)
    : { query: { from: "logs", limit: 200 }, canonical: "", viz: { compatible: [], edits: [] }, notices: [] };
  const searchPanel: Panel = {
    id: "search",
    title: "Logs",
    viz: "logs",
    query: parsed.query,
    drill: "logs",
  };
  const volumePanel = logVolumePanel(parsed.query);
  const results = await queryPanels(
    {
      dashboard: {
        version: 1,
        name: "Logs",
        time: { range },
        panels: [searchPanel, volumePanel],
      },
      panels: [searchPanel.id, volumePanel.id],
      time: { range },
      widths: { search: 960, log_volume: 960 },
    },
    { signal },
  );
  const search = results.find((item) => item.id === "search");
  if (!search) throw new Error("The log search returned no result.");
  return {
    parsed,
    search,
    volume: results.find((item) => item.id === "log_volume"),
  };
}
