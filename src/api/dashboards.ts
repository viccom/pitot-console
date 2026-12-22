import { queryPanels, request } from "./client";
import type {
  DashboardRecord,
  DashboardSpec,
  DashboardSummary,
  PanelResult,
  TelemetrySchema,
  VersionInfo,
} from "./types";

export type DashboardOperation =
  | { op: "add_panel"; panel: DashboardSpec["panels"][number]; after?: string }
  | { op: "update_panel"; id: string; set: Record<string, unknown> }
  | { op: "remove_panel"; id: string }
  | { op: "move_panel"; id: string; after?: string }
  | { op: "rename"; name?: string; description?: string };

const dashboardPath = (id: string) => `/api/dashboards/${encodeURIComponent(id)}`;

function normalizeUpdatedAt(value: string): string {
  if (value?.[10] !== " ") return value;
  const iso = `${value.slice(0, 10)}T${value.slice(11)}`;
  return Number.isFinite(Date.parse(`${iso}Z`)) ? `${iso}Z` : iso;
}

export async function listDashboards(signal?: AbortSignal): Promise<DashboardSummary[]> {
  const response = await request<{ dashboards: DashboardSummary[] }>("/api/dashboards", { signal });
  return response.dashboards.map((board) => ({ ...board, updated_at: normalizeUpdatedAt(board.updated_at) }));
}

export function getDashboard(id: string, signal?: AbortSignal): Promise<DashboardRecord> {
  return request<DashboardRecord>(dashboardPath(id), { signal });
}

export async function listDashboardVersions(id: string, signal?: AbortSignal): Promise<VersionInfo[]> {
  const response = await request<{ versions: VersionInfo[] }>(`${dashboardPath(id)}/versions`, { signal });
  return response.versions;
}

export function restoreDashboardVersion(id: string, version: number): Promise<DashboardRecord> {
  return request<DashboardRecord>(`${dashboardPath(id)}/versions/${version}/restore`, { method: "POST" });
}

export function createDashboard(spec: DashboardSpec): Promise<DashboardRecord> {
  return request<DashboardRecord>("/api/dashboards", { method: "POST", json: { spec } });
}

export function deleteDashboard(id: string): Promise<void> {
  return request<void>(dashboardPath(id), { method: "DELETE" });
}

export function replaceDashboard(
  id: string,
  spec: DashboardSpec,
  baseVersion: number,
  message?: string,
): Promise<DashboardRecord> {
  return request<DashboardRecord>(dashboardPath(id), {
    method: "PUT",
    json: { spec, base_version: baseVersion, message },
  });
}

export function patchDashboard(
  id: string,
  operations: DashboardOperation[],
  baseVersion: number,
  message?: string,
): Promise<DashboardRecord> {
  return request<DashboardRecord>(dashboardPath(id), {
    method: "PATCH",
    json: { operations, base_version: baseVersion, message },
  });
}

export function getTelemetrySchema(
  options: { window?: string; namespace?: string } = {},
  signal?: AbortSignal,
): Promise<TelemetrySchema> {
  const params = new URLSearchParams({ window: options.window ?? "1h" });
  if (options.namespace) params.set("namespace", options.namespace);
  return request<TelemetrySchema>(`/api/telemetry/schema?${params.toString()}`, { signal });
}

export { queryPanels };
export type { PanelResult };
