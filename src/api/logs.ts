import { queryPanels } from "./client";
import type { Cell } from "./types";

export type LogExtras = {
  attributes: Record<string, unknown>;
  resource: Record<string, unknown>;
  span_id: string;
  scope: string;
  body?: string;
  exact?: string;
};

const sqlText = (value: string) => `'${value.replaceAll("'", "''")}'`;

function asObject(value: Cell): Record<string, unknown> {
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function getLogExtras(row: Record<string, Cell>, signal?: AbortSignal): Promise<LogExtras> {
  const at = Number(row.time);
  const time = { from: new Date(at - 1).toISOString(), to: new Date(at + 1).toISOString(), refresh: "off" };
  const bodyChars = Array.from(String(row.body ?? ""));
  const bodyMatch =
    bodyChars.length === 2000 && bodyChars[1999] === "…"
      ? `starts_with(body, ${sqlText(bodyChars.slice(0, 1999).join(""))})`
      : `coalesce(body, '') = ${sqlText(bodyChars.join(""))}`;
  const sql =
    `SELECT attributes, resource, coalesce(span_id, ''), coalesce(scope_name, ''), body, CAST(time AS VARCHAR) ` +
    `FROM logs WHERE $__window(time) AND coalesce(service, '') = ${sqlText(String(row.service ?? ""))} ` +
    `AND coalesce(namespace, '') = ${sqlText(String(row.namespace ?? ""))} ` +
    `AND coalesce(trace_id, '') = ${sqlText(String(row.trace_id ?? ""))} AND ${bodyMatch} LIMIT 1`;
  const results = await queryPanels(
    {
      dashboard: {
        version: 1,
        name: "Log",
        time,
        panels: [{ id: "log", title: "Log", viz: "table", sql }],
      },
      panels: ["log"],
      time,
    },
    { signal },
  );
  const result = results[0];
  if (!result || result.status === "error" || result.status === "invalid") {
    throw new Error(result?.error ?? "The log details could not load.");
  }
  const values = result.frame?.values;
  if (!values || !result.frame?.rows) throw new Error("This log is no longer stored.");
  return {
    attributes: asObject(values[0]?.[0] ?? null),
    resource: asObject(values[1]?.[0] ?? null),
    span_id: String(values[2]?.[0] ?? ""),
    scope: String(values[3]?.[0] ?? ""),
    body: values[4]?.[0] === null || values[4]?.[0] === undefined ? undefined : String(values[4][0]),
    exact: values[5]?.[0] === null || values[5]?.[0] === undefined ? undefined : String(values[5][0]),
  };
}
