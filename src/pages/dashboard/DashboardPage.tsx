import {
  ArrowsClockwise,
  CaretDown,
  CaretUp,
  ChartLineUp,
  ChatCircleText,
  Check,
  ClockCounterClockwise,
  Copy,
  CornersOut,
  DownloadSimple,
  DotsThree,
  PencilSimple,
  Scan,
  Trash,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatPitotQL } from "@/api/explore";
import {
  createDashboard,
  deleteDashboard,
  getDashboard,
  listDashboardVersions,
  listDashboards,
  patchDashboard,
  queryPanels,
  replaceDashboard,
  restoreDashboardVersion,
} from "@/api/dashboards";
import type { DashboardRecord, DashboardSpec, Panel, PanelResult, QueryRunBody } from "@/api/types";
import { BarList } from "@/components/BarList";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { FrameTable } from "@/components/FrameTable";
import { Modal } from "@/components/Modal";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { Popover } from "@/components/Popover";
import { ServiceMap } from "@/components/ServiceMap";
import { SidePanel } from "@/components/SidePanel";
import { Sparkline, TimeSeriesChart } from "@/components/TimeSeriesChart";
import { useToast } from "@/components/ToastProvider";
import { demoDashboardPanelBodies, demoDashboardRecord, demoDashboardVersions } from "@/data/demo";
import { ApiError, errorMessage } from "@/api/client";
import { copyText } from "@/lib/clipboard";
import { cx } from "@/lib/cx";
import {
  panelModelFromDemo,
  panelResultToModel,
  type DashboardPanelBody,
  type DashboardPanelModel,
} from "@/lib/dashboard-model";
import { downloadText, formatRelativeDate } from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { timeRanges, useTimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

function cloneSpec(spec: DashboardSpec): DashboardSpec {
  if (typeof structuredClone === "function") return structuredClone(spec);
  return JSON.parse(JSON.stringify(spec)) as DashboardSpec;
}

function sampleQueryForPanel(panel: Panel): string {
  switch (panel.id) {
    case "request_rate":
      return "spans | count() by service";
    case "error_rate":
      return "spans | error_rate()";
    case "p95_latency":
      return "spans | p95(duration_ms)";
    case "top_operations":
      return "spans | count() by operation sort count limit 10";
    case "recent_errors":
      return 'logs where severity >= "ERROR" limit 50';
    default:
      return panel.sql ?? "spans | count() by service";
  }
}

function makePanelId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `panel_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `panel_${Date.now().toString(36)}`;
}

async function queryTextForPanel(panel: Panel, canFormat: boolean): Promise<string> {
  if (panel.sql) return panel.sql;
  if (panel.query && canFormat) {
    try {
      return (await formatPitotQL({ query: panel.query, viz: panel.viz })).text;
    } catch {
      return JSON.stringify(panel.query, null, 2);
    }
  }
  if (panel.query && !canFormat) return sampleQueryForPanel(panel);
  return sampleQueryForPanel(panel);
}

function bodyTable(body: DashboardPanelBody): { columns: string[]; rows: string[][] } {
  switch (body.kind) {
    case "timeseries":
      return {
        columns: ["time", ...body.series.map((item) => item.name)],
        rows: body.labels.map((label, index) => [
          label,
          ...body.series.map((item) => String(item.values[index] ?? "")),
        ]),
      };
    case "stat":
      return {
        columns: ["metric", "value"],
        rows: [
          ["value", body.value],
          ...(body.delta ? [["delta", body.delta]] : []),
          ...(body.caption ? [["caption", body.caption]] : []),
        ],
      };
    case "bars":
      return {
        columns: ["label", "value"],
        rows: body.rows.map((row) => [row.label, row.display]),
      };
    case "log_list":
      return {
        columns: ["time", "severity", "message"],
        rows: body.rows.map((row) => [row.time, row.severity, row.message]),
      };
    case "service_map":
      return {
        columns: ["service", "status", "meta"],
        rows: body.nodes.map((node) => [node.label, node.status, node.meta]),
      };
    case "table":
      return { columns: body.columns, rows: body.rows };
    case "text":
      return { columns: ["content"], rows: [[body.content]] };
  }
}

function PanelBody({ model, large }: { model: DashboardPanelModel; large?: boolean }) {
  const { t } = useTranslation();
  const body = model.body;
  switch (body.kind) {
    case "timeseries": {
      if (body.series.length === 0) return <div className="panel-empty">{t("common.noData")}</div>;
      const latest = body.series[0].values.at(-1);
      return (
        <TimeSeriesChart
          labels={body.labels}
          series={body.series}
          previous={body.previous}
          height={large ? 300 : model.height === "s" ? 128 : 190}
          threshold={body.threshold}
          ariaLabel={model.title}
          legend={
            <>
              <span className="legend-item">
                <span className="legend-dot" />
                <span>{body.series[0]?.name ?? model.title}</span>
              </span>
              {body.previous && (
                <span className="legend-item">
                  <span className="legend-dot prev" />
                  <span>{t("dashboard.previousLegend")}</span>
                </span>
              )}
              {(body.valueLabel ?? (latest !== undefined ? String(latest) : "")) && (
                <span className="legend-item" style={{ marginLeft: "auto" }}>
                  <strong className="mono">{body.valueLabel ?? latest}</strong>
                </span>
              )}
            </>
          }
        />
      );
    }
    case "stat":
      return (
        <>
          <div className="metric-row">
            <div className="metric-value">{body.value}</div>
            {body.delta && (
              <span className={`metric-delta ${body.deltaTone ?? "neutral"}`}>{body.delta}</span>
            )}
          </div>
          <div className="metric-row" style={{ marginTop: 8 }}>
            {body.badge && (
              <span className={`badge ${body.badge.tone}`}>
                <span className="badge-dot" />
                {body.badge.text}
              </span>
            )}
            {body.sparkline && <Sparkline values={body.sparkline} />}
          </div>
          {body.caption && <p className="metric-caption">{body.caption}</p>}
        </>
      );
    case "bars":
      return body.rows.length > 0 ? (
        <BarList rows={body.rows} />
      ) : (
        <div className="panel-empty">{t("common.noData")}</div>
      );
    case "service_map":
      return (
        <>
          <ServiceMap nodes={body.nodes} edges={body.edges} ariaLabel={model.title} />
          <div className="legend">
            <span className="legend-item">
              <span className="legend-dot" style={{ background: "var(--success)" }} />
              {t("dashboard.healthy")}
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: "var(--warning)" }} />
              {t("dashboard.degraded")}
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: "var(--danger)" }} />
              {t("dashboard.unhealthy")}
            </span>
          </div>
        </>
      );
    case "log_list":
      return (
        <div className="log-mini-list">
          {body.rows.map((row, index) => (
            <div className="log-mini-row" key={index}>
              <span className="time">{row.time}</span>
              <span
                className={`badge ${row.severity === "ERROR" ? "danger" : row.severity === "WARN" ? "warning" : "info"}`}
              >
                {row.severity}
              </span>
              <span className="truncate mono" title={row.message}>
                {row.message}
              </span>
            </div>
          ))}
        </div>
      );
    case "table":
      return (
        <div className="result-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {body.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => (
                    <td key={column} className="mono">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "text":
      return (
        <div className={cx("panel-empty", /error|could not|failed/i.test(body.content) && "panel-error")}>
          {body.content}
        </div>
      );
  }
}

export function DashboardPage({ dashboardId: routeDashboardId }: { dashboardId?: string }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isLive, agentAvailable } = useSession();
  const { range, setRange } = useTimeRange();

  const [previewSpec, setPreviewSpec] = useState<DashboardSpec | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftSpec, setDraftSpec] = useState<DashboardSpec | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveConflict, setSaveConflict] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [compare, setCompare] = useState(true);
  const [varOverrides, setVarOverrides] = useState<Record<string, string>>({});
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"chart" | "data" | "spec">("chart");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [fullscreenId, setFullscreenId] = useState<string | null>(null);
  const [dashboardMenuOpen, setDashboardMenuOpen] = useState(false);
  const [panelMenuId, setPanelMenuId] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameForm, setRenameForm] = useState({ name: "", description: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [menuBusy, setMenuBusy] = useState(false);
  const [menuError, setMenuError] = useState("");

  const boardsQuery = useQuery({
    queryKey: ["dashboards"],
    queryFn: ({ signal }) => listDashboards(signal),
    enabled: isLive,
    staleTime: 30_000,
    retry: false,
  });

  const liveBoards = boardsQuery.data ?? [];
  const selectedId =
    routeDashboardId ?? liveBoards.find((board) => board.is_default)?.id ?? liveBoards[0]?.id ?? "";
  const recordQuery = useQuery({
    queryKey: ["dashboard", selectedId],
    queryFn: ({ signal }) => getDashboard(selectedId, signal),
    enabled: isLive && Boolean(selectedId),
    retry: false,
  });

  const record: DashboardRecord | null = isLive ? (recordQuery.data ?? null) : demoDashboardRecord;
  const baseSpec = isLive ? record?.spec : (previewSpec ?? demoDashboardRecord.spec);
  const spec = baseSpec ?? null;
  useSetShellMeta({
    section: "dashboards",
    title: isLive ? (record?.name ?? "") : (spec?.name ?? demoDashboardRecord.name),
  });

  const vars = useMemo(() => {
    const merged: Record<string, string> = {};
    for (const variable of spec?.variables ?? []) {
      merged[variable.name] =
        varOverrides[variable.name] ?? variable.value ?? variable.default ?? variable.options?.[0] ?? "";
    }
    return merged;
  }, [spec, varOverrides]);

  const panelResultsQuery = useQuery({
    queryKey: ["dashboard-panels", selectedId, record?.version, range, JSON.stringify(vars), compare],
    queryFn: ({ signal }) => {
      if (!spec) throw new Error("Dashboard is not loaded");
      const body: QueryRunBody = {
        dashboard: spec,
        panels: spec.panels.map((panel) => panel.id),
        time: { range },
        vars,
        compare,
      };
      return queryPanels(body, { signal });
    },
    enabled: isLive && Boolean(spec),
    refetchInterval: autoRefresh && isLive ? 30_000 : false,
    retry: false,
  });

  const effectivePanels = useMemo(
    () => (editing && draftSpec ? draftSpec.panels : (spec?.panels ?? [])),
    [draftSpec, editing, spec],
  );
  const liveResultMap = useMemo(() => {
    const map = new Map<string, PanelResult>();
    for (const result of panelResultsQuery.data ?? []) map.set(result.id, result);
    return map;
  }, [panelResultsQuery.data]);

  const models = useMemo<DashboardPanelModel[]>(() => {
    if (!spec) return [];
    return effectivePanels.map((panel) => {
      if (!isLive) {
        const body = demoDashboardPanelBodies[panel.id] ?? { kind: "text", content: t("common.noData") };
        return panelModelFromDemo(panel, body);
      }
      const result = liveResultMap.get(panel.id);
      if (!result) return panelModelFromDemo(panel, { kind: "text", content: t("common.loading") });
      return panelResultToModel(panel, result, {
        noData: t("dashboards.noDataReturned"),
        noDataWindow: t("dashboards.noDataWindow"),
        panelError: t("dashboards.panelError"),
      });
    });
  }, [spec, effectivePanels, isLive, liveResultMap, t]);

  const inspectedModel = models.find((model) => model.id === inspectedId) ?? null;
  const inspectedPanel = effectivePanels.find((panel) => panel.id === inspectedId) ?? null;
  const inspectedResult = inspectedId ? liveResultMap.get(inspectedId) : undefined;
  const fullscreenModel = models.find((model) => model.id === fullscreenId) ?? null;
  const isDirty = Boolean(editing && draftSpec && spec && JSON.stringify(draftSpec) !== JSON.stringify(spec));

  const historyQuery = useQuery({
    queryKey: ["dashboard-versions", selectedId],
    queryFn: ({ signal }) => listDashboardVersions(selectedId, signal),
    enabled: isLive && historyOpen && Boolean(selectedId),
    retry: false,
  });
  const versions = isLive ? (historyQuery.data ?? []) : demoDashboardVersions;

  const startEditing = useCallback(() => {
    if (!spec) return;
    setDraftSpec(cloneSpec(spec));
    setEditing(true);
    setSaveError("");
    setSaveConflict(false);
  }, [spec]);

  const cancelEditing = useCallback(() => {
    setDraftSpec(null);
    setEditing(false);
    setSaveError("");
    setSaveConflict(false);
  }, []);

  const saveLayout = useCallback(async () => {
    if (!draftSpec || !spec) return;
    setSaving(true);
    setSaveError("");
    setSaveConflict(false);
    try {
      if (isLive && record) {
        await replaceDashboard(record.id, draftSpec, record.version, "Update dashboard layout");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["dashboards"] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard", record.id] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard-panels", record.id] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard-versions", record.id] }),
        ]);
      } else {
        setPreviewSpec(draftSpec);
      }
      setEditing(false);
      setDraftSpec(null);
      toast(t("dashboards.saved"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setSaveConflict(true);
        setSaveError(t("dashboards.versionConflict"));
        await queryClient.invalidateQueries({ queryKey: ["dashboard", record?.id] });
      } else {
        setSaveError(errorMessage(error, t("common.errorTitle")));
      }
    } finally {
      setSaving(false);
    }
  }, [draftSpec, spec, isLive, record, queryClient, toast, t]);

  const loadLatestDashboard = async () => {
    setSaveConflict(false);
    setSaveError("");
    cancelEditing();
    await recordQuery.refetch();
  };

  const movePanel = (panelId: string, direction: -1 | 1) => {
    setDraftSpec((current) => {
      if (!current) return current;
      const index = current.panels.findIndex((panel) => panel.id === panelId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.panels.length) return current;
      const panels = [...current.panels];
      [panels[index], panels[target]] = [panels[target], panels[index]];
      return { ...current, panels };
    });
  };

  const updatePanelLayout = (panelId: string, patch: Partial<Pick<Panel, "width" | "height">>) => {
    setDraftSpec((current) => {
      if (!current) return current;
      return {
        ...current,
        panels: current.panels.map((panel) => (panel.id === panelId ? { ...panel, ...patch } : panel)),
      };
    });
  };

  const cycleVariable = (name: string, options: string[]) => {
    if (options.length === 0) return;
    setVarOverrides((current) => {
      const currentValue = current[name] ?? vars[name] ?? options[0];
      const index = options.indexOf(currentValue);
      return { ...current, [name]: options[(index + 1) % options.length] };
    });
  };

  const refresh = async () => {
    if (isLive) await panelResultsQuery.refetch();
    else toast(t("demo.refreshed"));
  };

  const copyLink = async () => {
    const copied = await copyText(window.location.href);
    toast(copied ? t("demo.copiedLink") : t("common.copyFailed"));
  };

  const duplicate = async () => {
    if (!spec) return;
    if (!isLive) {
      toast(t("demo.savedPreview"));
      return;
    }
    try {
      const copy = await createDashboard({
        ...cloneSpec(spec),
        name: `${spec.name} (${t("dashboards.duplicateName")})`,
      });
      await queryClient.invalidateQueries({ queryKey: ["dashboards"] });
      toast(t("dashboards.duplicated"));
      void navigate({ to: "/dashboards/$dashboardId", params: { dashboardId: copy.id } });
    } catch (error) {
      toast(errorMessage(error, t("common.errorTitle")));
    }
  };

  const widenRange = () => {
    const index = timeRanges.indexOf(range);
    if (index < 0 || index >= timeRanges.length - 1) {
      toast(t("dashboards.zoomLimit"));
      return;
    }
    setRange(timeRanges[index + 1]);
  };

  const openRenameDashboard = () => {
    setDashboardMenuOpen(false);
    setMenuError("");
    setRenameForm({ name: spec?.name ?? "", description: spec?.description ?? "" });
    setRenameOpen(true);
  };

  const submitRenameDashboard = async (event: FormEvent) => {
    event.preventDefault();
    if (!spec || !record || !renameForm.name.trim()) return;
    setMenuBusy(true);
    setMenuError("");
    try {
      if (isLive) {
        await patchDashboard(
          record.id,
          [
            {
              op: "rename",
              name: renameForm.name.trim(),
              description: renameForm.description.trim() || undefined,
            },
          ],
          record.version,
          "Rename dashboard",
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["dashboards"] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard", record.id] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard-versions", record.id] }),
        ]);
      } else {
        setPreviewSpec({
          ...spec,
          name: renameForm.name.trim(),
          description: renameForm.description.trim() || undefined,
        });
      }
      setRenameOpen(false);
      toast(t("dashboards.renamed"));
    } catch (error) {
      setMenuError(errorMessage(error, t("common.errorTitle")));
    } finally {
      setMenuBusy(false);
    }
  };

  const exportDashboard = () => {
    if (!spec) return;
    setDashboardMenuOpen(false);
    const slug =
      spec.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "dashboard";
    downloadText(`${slug}.json`, JSON.stringify(spec, null, 2), "application/json;charset=utf-8");
    toast(t("dashboards.exported"));
  };

  const deleteCurrentDashboard = async () => {
    if (!record || !isLive) return;
    setMenuBusy(true);
    setMenuError("");
    try {
      await deleteDashboard(record.id);
      await queryClient.invalidateQueries({ queryKey: ["dashboards"] });
      setDeleteOpen(false);
      toast(t("dashboards.deleted"));
      void navigate({ to: "/dashboards" });
    } catch (error) {
      setMenuError(errorMessage(error, t("common.errorTitle")));
    } finally {
      setMenuBusy(false);
    }
  };

  const resetPreviewDashboard = () => {
    setDashboardMenuOpen(false);
    setPreviewSpec(cloneSpec(demoDashboardRecord.spec));
    setEditing(false);
    setDraftSpec(null);
    toast(t("dashboards.resetPreviewDone"));
  };

  const openInExplore = async (panel: Panel) => {
    setInspectedId(null);
    setPanelMenuId(null);
    const q = await queryTextForPanel(panel, isLive);
    void navigate({ to: "/explore", search: { q } as never });
  };

  const duplicatePanel = (panel: Panel) => {
    if (!spec) return;
    setPanelMenuId(null);
    const copy = cloneSpec({ ...spec, panels: [panel] }).panels[0];
    copy.id = makePanelId();
    copy.title = `${panel.title} (${t("dashboards.duplicatePanelSuffix")})`;
    if (editing && draftSpec) {
      setDraftSpec({ ...draftSpec, panels: [...draftSpec.panels, copy] });
    } else {
      setDraftSpec({ ...cloneSpec(spec), panels: [...cloneSpec(spec).panels, copy] });
      setEditing(true);
    }
    toast(t("dashboards.duplicatePanel"));
  };

  const removePanel = (panelId: string) => {
    setPanelMenuId(null);
    if (!editing) return;
    const count = draftSpec?.panels.length ?? 0;
    if (count <= 1) {
      toast(t("dashboards.lastPanel"));
      return;
    }
    setDraftSpec((current) =>
      current ? { ...current, panels: current.panels.filter((panel) => panel.id !== panelId) } : current,
    );
    if (inspectedId === panelId) setInspectedId(null);
    toast(t("dashboards.panelRemoved"));
  };

  const copyPanelQuery = async (panel: Panel) => {
    setPanelMenuId(null);
    const ok = await copyText(await queryTextForPanel(panel, isLive));
    toast(ok ? t("dashboards.copied") : t("common.copyFailed"));
  };

  const copyPanelSpec = async (panel: Panel) => {
    setPanelMenuId(null);
    const ok = await copyText(JSON.stringify(panel, null, 2));
    toast(ok ? t("dashboards.copied") : t("common.copyFailed"));
  };

  const explainPanel = async (panel: Panel) => {
    setPanelMenuId(null);
    const query = await queryTextForPanel(panel, isLive);
    const prompt = `Explain this dashboard panel "${panel.title}". Query: ${query}`;
    void navigate({ to: "/chat", search: { prompt } as never });
  };

  if (isLive) {
    if (boardsQuery.isPending || (selectedId && recordQuery.isPending)) {
      return <LoadingState label={t("dashboards.loading")} />;
    }
    if (boardsQuery.isError) {
      return (
        <ErrorState
          message={errorMessage(boardsQuery.error, t("common.errorTitle"))}
          onRetry={() => void boardsQuery.refetch()}
        />
      );
    }
    if (!boardsQuery.data || boardsQuery.data.length === 0) {
      return <EmptyState title={t("dashboards.emptyTitle")} message={t("dashboards.emptyBody")} />;
    }
    if (recordQuery.isError || !record) {
      return (
        <ErrorState
          message={
            recordQuery.error
              ? errorMessage(recordQuery.error, t("common.errorTitle"))
              : t("dashboards.emptyBody")
          }
          onRetry={() => void recordQuery.refetch()}
        />
      );
    }
  }

  if (!spec || !record) {
    return <EmptyState title={t("dashboards.emptyTitle")} message={t("dashboards.emptyBody")} />;
  }

  const variables = spec.variables ?? [];
  const inspectedData = inspectedModel ? bodyTable(inspectedModel.body) : null;
  const hasAnnotations = Boolean(spec.annotations?.deploys || spec.annotations?.anomalies);
  const displayName = spec.name || record.name;
  const displayDescription = spec.description ?? record.description;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.dashboards")}</span>
            <span>/</span>
            <span>{displayName}</span>
          </>
        }
        title={displayName}
        badges={
          <>
            {record.is_default && (
              <span className="badge accent">
                <span className="badge-dot" />
                {t("dashboard.default")}
              </span>
            )}
            <span className="badge outline">v{record.version}</span>
          </>
        }
        description={displayDescription}
        actions={
          <>
            {isLive && liveBoards.length > 1 && (
              <select
                className="select-inline"
                style={{ width: 180 }}
                aria-label={t("nav.dashboards")}
                value={selectedId}
                onChange={(event) =>
                  void navigate({
                    to: "/dashboards/$dashboardId",
                    params: { dashboardId: event.target.value },
                  })
                }
              >
                {liveBoards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
            )}
            <button className="btn" type="button" onClick={editing ? cancelEditing : startEditing}>
              <PencilSimple size={14} aria-hidden="true" />
              {editing ? t("dashboard.cancelEdit") : t("dashboard.edit")}
            </button>
            <button className="btn" type="button" onClick={() => setHistoryOpen(true)}>
              <ClockCounterClockwise size={14} aria-hidden="true" />
              {t("dashboard.history")}
            </button>
            <button className="btn" type="button" onClick={() => void duplicate()}>
              <Copy size={14} aria-hidden="true" />
              {t("dashboard.duplicate")}
            </button>
            <button className="btn" type="button" onClick={() => void copyLink()}>
              <Copy size={14} aria-hidden="true" />
              {t("dashboard.copyLink")}
            </button>
            <button className="btn" type="button" onClick={() => void refresh()}>
              <ArrowsClockwise size={14} aria-hidden="true" />
              {t("dashboard.refresh")}
            </button>
            <Popover
              open={dashboardMenuOpen}
              onOpenChange={setDashboardMenuOpen}
              label={t("dashboards.moreActions")}
              trigger={(props) => (
                <button
                  className="icon-btn bordered"
                  type="button"
                  {...props}
                  aria-label={t("dashboard.more")}
                >
                  <DotsThree size={16} />
                </button>
              )}
            >
              {(close) => (
                <>
                  <button
                    className="menu-row menu-button"
                    type="button"
                    onClick={() => {
                      close();
                      openRenameDashboard();
                    }}
                  >
                    <PencilSimple size={15} aria-hidden="true" />
                    <span>{t("dashboards.rename")}</span>
                  </button>
                  <button
                    className="menu-row menu-button"
                    type="button"
                    onClick={() => {
                      close();
                      exportDashboard();
                    }}
                  >
                    <DownloadSimple size={15} aria-hidden="true" />
                    <span>{t("dashboards.export")}</span>
                  </button>
                  <button
                    className="menu-row menu-button"
                    type="button"
                    onClick={() => {
                      close();
                      void duplicate();
                    }}
                  >
                    <Copy size={15} aria-hidden="true" />
                    <span>{t("dashboard.duplicate")}</span>
                  </button>
                  <div className="popover-section">
                    {isLive ? (
                      <button
                        className="menu-row menu-button"
                        type="button"
                        onClick={() => {
                          close();
                          setMenuError("");
                          setDeleteOpen(true);
                        }}
                      >
                        <Trash size={15} aria-hidden="true" />
                        <span>{t("dashboards.delete")}</span>
                      </button>
                    ) : (
                      <button
                        className="menu-row menu-button"
                        type="button"
                        onClick={() => {
                          close();
                          resetPreviewDashboard();
                        }}
                      >
                        <ArrowsClockwise size={15} aria-hidden="true" />
                        <span>{t("dashboards.resetPreview")}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </Popover>
          </>
        }
      />

      {editing && (
        <div className="edit-banner is-editing" style={{ display: "flex" }}>
          <PencilSimple size={15} aria-hidden="true" />
          <div>
            <strong>{t("dashboard.editBanner")}</strong>
            <span className="muted" style={{ display: "block", fontSize: 11.5 }}>
              {t("dashboards.editHint")}
            </span>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: 7 }}>
            <button className="btn sm" type="button" onClick={cancelEditing} disabled={saving}>
              {t("dashboard.cancelEdit")}
            </button>
            <button
              className="btn primary sm"
              type="button"
              onClick={() => void saveLayout()}
              disabled={!isDirty || saving}
            >
              <Check size={13} aria-hidden="true" />
              {saving ? t("common.loading") : t("dashboards.saveLayout")}
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <Notice tone="danger" role="alert">
          <div className="toolbar-inline">
            <span>{saveError}</span>
            {saveConflict && (
              <button className="btn sm" type="button" onClick={() => void loadLatestDashboard()}>
                {t("dashboards.loadLatest")}
              </button>
            )}
          </div>
        </Notice>
      )}

      <div className="context-bar" aria-label={t("a11y.dashboardFilters")}>
        <label className="toggle">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={(event) => setAutoRefresh(event.target.checked)}
          />
          <span className="toggle-track" />
          <span>{t("dashboard.autoRefresh")}</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} />
          <span className="toggle-track" />
          <span>{t("dashboard.compare")}</span>
        </label>
        <button className="btn subtle sm" type="button" onClick={widenRange}>
          <Scan size={13} aria-hidden="true" />
          {t("dashboard.zoomOut")}
        </button>
        <span className="divider" />
        <div className="context-carousel" aria-label={t("a11y.dashboardVariables")}>
          {variables.map((variable) => {
            const options = variable.options ?? (variable.value ? [variable.value] : []);
            const value = vars[variable.name] ?? variable.value ?? variable.default ?? options[0] ?? "";
            return (
              <button
                key={variable.name}
                className={cx("chip", value && "active")}
                type="button"
                onClick={() => cycleVariable(variable.name, options)}
                title={options.length > 1 ? t("dashboard.cycleVariableHint") : variable.name}
              >
                <span>${variable.name}</span>
                <span className="mono">={value || "all"}</span>
              </button>
            );
          })}
        </div>
        {hasAnnotations && (
          <>
            <span className="divider" />
            {spec.annotations?.deploys && (
              <span className="chip">
                <span className="badge-dot" style={{ background: "var(--warning)" }} />
                {t("dashboard.deploys")}
              </span>
            )}
            {spec.annotations?.anomalies && (
              <span className="chip">
                <ChartLineUp size={13} aria-hidden="true" />
                {t("dashboard.anomalies")}
              </span>
            )}
          </>
        )}
      </div>

      {isLive && panelResultsQuery.isError && (
        <Notice tone="warning" role="alert" className="section-card-gap">
          {errorMessage(panelResultsQuery.error, t("common.errorTitle"))}{" "}
          <button className="btn sm" type="button" onClick={() => void panelResultsQuery.refetch()}>
            {t("common.retry")}
          </button>
        </Notice>
      )}

      <div className="dashboard-grid">
        {models.map((model) => {
          const panel = effectivePanels.find((item) => item.id === model.id);
          if (!panel) return null;
          return (
            <section
              key={model.id}
              className={cx(
                "panel",
                `col-${model.width}`,
                model.height === "s" && "short",
                model.height === "l" && "tall",
              )}
              aria-labelledby={`panel-title-${model.id}`}
            >
              <div className="panel-header">
                <div className="panel-title-wrap">
                  {editing && (
                    <span className="drag-handle" aria-hidden="true" style={{ display: "inline-flex" }}>
                      <DotsThree size={14} />
                    </span>
                  )}
                  <div>
                    <h2 className="panel-title" id={`panel-title-${model.id}`}>
                      {model.title}
                    </h2>
                    {model.subtitle && <p className="panel-subtitle">{model.subtitle}</p>}
                  </div>
                </div>
                <div className="panel-actions">
                  <button
                    className="icon-btn"
                    type="button"
                    aria-label={t("dashboard.inspect")}
                    onClick={() => {
                      setInspectedId(model.id);
                      setInspectorTab("chart");
                    }}
                  >
                    <Scan size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    type="button"
                    aria-label={t("dashboard.fullscreen")}
                    onClick={() => setFullscreenId(model.id)}
                  >
                    <CornersOut size={15} />
                  </button>
                  <Popover
                    open={panelMenuId === model.id}
                    onOpenChange={(open) => setPanelMenuId(open ? model.id : null)}
                    label={t("dashboards.panelMenu")}
                    trigger={(props) => (
                      <button className="icon-btn" type="button" {...props} aria-label={t("dashboard.more")}>
                        <DotsThree size={16} />
                      </button>
                    )}
                  >
                    {(close) => (
                      <>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            setInspectedId(model.id);
                            setInspectorTab("chart");
                          }}
                        >
                          <Scan size={15} aria-hidden="true" />
                          <span>{t("dashboard.inspect")}</span>
                        </button>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            setFullscreenId(model.id);
                          }}
                        >
                          <CornersOut size={15} aria-hidden="true" />
                          <span>{t("dashboard.fullscreen")}</span>
                        </button>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            void openInExplore(panel);
                          }}
                        >
                          <ChartLineUp size={15} aria-hidden="true" />
                          <span>{t("dashboards.openInExplore")}</span>
                        </button>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            void copyPanelQuery(panel);
                          }}
                        >
                          <Copy size={15} aria-hidden="true" />
                          <span>{t("dashboards.copyQuery")}</span>
                        </button>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            void copyPanelSpec(panel);
                          }}
                        >
                          <Copy size={15} aria-hidden="true" />
                          <span>{t("dashboards.copySpec")}</span>
                        </button>
                        {agentAvailable && (
                          <button
                            className="menu-row menu-button"
                            type="button"
                            onClick={() => {
                              close();
                              void explainPanel(panel);
                            }}
                          >
                            <ChatCircleText size={15} aria-hidden="true" />
                            <span>{t("dashboards.explainInChat")}</span>
                          </button>
                        )}
                        <div className="popover-section">
                          <button
                            className="menu-row menu-button"
                            type="button"
                            onClick={() => {
                              close();
                              duplicatePanel(panel);
                            }}
                          >
                            <Copy size={15} aria-hidden="true" />
                            <span>{t("dashboards.duplicatePanel")}</span>
                          </button>
                          {editing && (
                            <button
                              className="menu-row menu-button"
                              type="button"
                              onClick={() => {
                                close();
                                removePanel(panel.id);
                              }}
                            >
                              <Trash size={15} aria-hidden="true" />
                              <span>{t("dashboards.removePanel")}</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </Popover>
                </div>
              </div>
              <div className="panel-body">
                <PanelBody model={model} />
              </div>
              {model.body.kind === "stat" &&
                (model.body.footerLeft || model.body.footerRight || model.body.footerBadge) && (
                  <div className="panel-footer">
                    <span>{model.body.footerLeft ?? t("dashboard.footerLive")}</span>
                    {model.body.footerBadge ? (
                      <span className={`badge ${model.body.footerBadge.tone}`}>
                        {model.body.footerBadge.text}
                      </span>
                    ) : (
                      <span className="mono">{model.body.footerRight}</span>
                    )}
                  </div>
                )}
              {model.body.kind !== "stat" && (model.body.footerLeft || model.body.footerRight) && (
                <div className="panel-footer">
                  <span>{model.body.footerLeft}</span>
                  <span className="mono">{model.body.footerRight}</span>
                </div>
              )}
              {editing && (
                <div className="panel-move-row" style={{ padding: "0 13px 10px" }}>
                  <button className="btn sm" type="button" onClick={() => movePanel(model.id, -1)}>
                    <CaretUp size={12} />
                    {t("dashboards.moveUp")}
                  </button>
                  <button className="btn sm" type="button" onClick={() => movePanel(model.id, 1)}>
                    <CaretDown size={12} />
                    {t("dashboards.moveDown")}
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {inspectedModel && inspectedPanel && (
        <SidePanel
          open={Boolean(inspectedModel)}
          onClose={() => setInspectedId(null)}
          title={t("dashboard.panelInspector")}
          subtitle={inspectedModel.title}
          footer={
            <>
              <button className="btn" type="button" onClick={() => setInspectedId(null)}>
                {t("common.close")}
              </button>
              <button className="btn" type="button" onClick={() => void openInExplore(inspectedPanel)}>
                <ChartLineUp size={14} aria-hidden="true" />
                {t("dashboard.openInExplore")}
              </button>
              <button
                className="btn primary"
                type="button"
                onClick={() => {
                  if (!editing) startEditing();
                  setInspectorTab("chart");
                }}
              >
                <PencilSimple size={14} aria-hidden="true" />
                {t("dashboard.editPanel")}
              </button>
            </>
          }
        >
          <div className="tabs" role="tablist" aria-label={t("a11y.inspectorTabs")}>
            {(["chart", "data", "spec"] as const).map((tab) => (
              <button
                key={tab}
                className={`tab${inspectorTab === tab ? " active" : ""}`}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab}
                onClick={() => setInspectorTab(tab)}
              >
                {tab === "chart"
                  ? t("dashboard.chartTab")
                  : tab === "data"
                    ? t("dashboard.dataTab")
                    : t("dashboard.specTab")}
              </button>
            ))}
          </div>

          {editing && (
            <div className="inspector-section">
              <h3 className="inspector-section-title">{t("dashboard.editPanel")}</h3>
              <div className="panel-control-row">
                <label className="field">
                  <span className="label">{t("dashboards.width")}</span>
                  <select
                    className="select-inline"
                    value={inspectedPanel.width ?? inspectedPanel.grid?.w ?? 6}
                    onChange={(event) =>
                      updatePanelLayout(inspectedPanel.id, { width: Number(event.target.value) })
                    }
                  >
                    {[4, 5, 6, 7, 8, 12].map((width) => (
                      <option key={width} value={width}>
                        {width} / 12
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="label">{t("dashboards.height")}</span>
                  <select
                    className="select-inline"
                    value={inspectedPanel.height ?? "m"}
                    onChange={(event) =>
                      updatePanelLayout(inspectedPanel.id, { height: event.target.value as "s" | "m" | "l" })
                    }
                  >
                    <option value="s">S</option>
                    <option value="m">M</option>
                    <option value="l">L</option>
                  </select>
                </label>
              </div>
              <div className="panel-move-row">
                <button className="btn sm" type="button" onClick={() => movePanel(inspectedPanel.id, -1)}>
                  <CaretUp size={12} />
                  {t("dashboards.moveUp")}
                </button>
                <button className="btn sm" type="button" onClick={() => movePanel(inspectedPanel.id, 1)}>
                  <CaretDown size={12} />
                  {t("dashboards.moveDown")}
                </button>
              </div>
            </div>
          )}

          {inspectorTab === "chart" && (
            <div className="inspector-section">
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">{inspectedModel.title}</h3>
                  <span className="badge success">ok</span>
                </div>
                <div className="card-body">
                  <PanelBody model={inspectedModel} large />
                </div>
              </div>
              <Notice tone="info" className="section-card-gap">
                {t("dashboard.inspectorChartHint")}
              </Notice>
            </div>
          )}

          {inspectorTab === "data" && (
            <div className="inspector-section">
              {inspectedResult?.frame ? (
                <FrameTable frame={inspectedResult.frame} />
              ) : inspectedData ? (
                <div className="result-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {inspectedData.columns.map((column) => (
                          <th key={column}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {inspectedData.rows.map((row, index) => (
                        <tr key={index}>
                          {row.map((cell, column) => (
                            <td key={column} className="mono">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="panel-empty">{t("common.noData")}</div>
              )}
            </div>
          )}

          {inspectorTab === "spec" && (
            <div className="inspector-section">
              <Notice tone="info" className="section-card-gap">
                {t("dashboard.inspectorSpecHint")}
              </Notice>
              <pre className="detail-code" style={{ marginTop: 10 }}>
                {JSON.stringify(inspectedPanel, null, 2)}
              </pre>
            </div>
          )}
        </SidePanel>
      )}

      <SidePanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={t("dashboards.history")}
        subtitle={t("dashboards.historyHint")}
        footer={
          <button className="btn" type="button" onClick={() => setHistoryOpen(false)}>
            {t("common.close")}
          </button>
        }
      >
        {historyQuery.isFetching ? (
          <LoadingState label={t("common.loading")} />
        ) : versions.length === 0 ? (
          <EmptyState title={t("dashboards.noHistory")} />
        ) : (
          <div className="chat-thread-drawer-list">
            {versions.map((version) => (
              <div className="card" key={version.version} style={{ padding: 11 }}>
                <div className="toolbar-inline">
                  <strong className="mono">v{version.version}</strong>
                  <span className="badge outline">{version.author_kind}</span>
                  <span className="muted" style={{ marginLeft: "auto", fontSize: 11 }}>
                    {formatRelativeDate(version.created_at)}
                  </span>
                </div>
                {version.message && <p style={{ margin: "6px 0 0", fontSize: 12 }}>{version.message}</p>}
                <div className="toolbar-inline" style={{ marginTop: 8 }}>
                  <span className="help">
                    {new Date(version.created_at).toLocaleString(i18n.language === "zh" ? "zh-CN" : "en-US")}
                  </span>
                  <button
                    className="btn sm"
                    type="button"
                    style={{ marginLeft: "auto" }}
                    disabled={!isLive}
                    title={!isLive ? t("common.previewOnly") : undefined}
                    onClick={async () => {
                      if (!isLive || !record) return;
                      try {
                        await restoreDashboardVersion(record.id, version.version);
                        await Promise.all([
                          queryClient.invalidateQueries({ queryKey: ["dashboard", record.id] }),
                          queryClient.invalidateQueries({ queryKey: ["dashboard-versions", record.id] }),
                          queryClient.invalidateQueries({ queryKey: ["dashboards"] }),
                        ]);
                        setHistoryOpen(false);
                        toast(t("dashboards.saved"));
                      } catch (error) {
                        toast(errorMessage(error, t("common.errorTitle")));
                      }
                    }}
                  >
                    {t("dashboards.restore")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SidePanel>

      <Modal
        open={Boolean(fullscreenModel)}
        onClose={() => setFullscreenId(null)}
        title={fullscreenModel?.title ?? ""}
        footer={
          <button className="btn" type="button" onClick={() => setFullscreenId(null)}>
            {t("common.close")}
          </button>
        }
      >
        {fullscreenModel && (
          <div className="panel-body" style={{ padding: 0 }}>
            <PanelBody model={fullscreenModel} large />
          </div>
        )}
      </Modal>

      <Modal
        open={renameOpen}
        onClose={() => !menuBusy && setRenameOpen(false)}
        title={t("dashboards.renameTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={() => setRenameOpen(false)} disabled={menuBusy}>
              {t("common.cancel")}
            </button>
            <button
              className="btn primary"
              type="submit"
              form="dashboard-rename-form"
              disabled={menuBusy || !renameForm.name.trim()}
            >
              {menuBusy ? t("common.loading") : t("common.save")}
            </button>
          </>
        }
      >
        <form id="dashboard-rename-form" onSubmit={submitRenameDashboard}>
          <div className="form-grid">
            <label className="field span-2">
              <span className="label">{t("dashboards.renameLabel")}</span>
              <input
                className="input"
                value={renameForm.name}
                maxLength={100}
                autoFocus
                onChange={(event) => setRenameForm((current) => ({ ...current, name: event.target.value }))}
              />
            </label>
            <label className="field span-2">
              <span className="label">{t("dashboards.renameDescription")}</span>
              <input
                className="input"
                value={renameForm.description}
                maxLength={240}
                onChange={(event) =>
                  setRenameForm((current) => ({ ...current, description: event.target.value }))
                }
              />
            </label>
          </div>
        </form>
        {menuError && (
          <Notice tone="danger" className="section-card-gap">
            {menuError}
          </Notice>
        )}
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => !menuBusy && setDeleteOpen(false)}
        title={t("dashboards.deleteTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={() => setDeleteOpen(false)} disabled={menuBusy}>
              {t("common.cancel")}
            </button>
            <button
              className="btn danger"
              type="button"
              onClick={() => void deleteCurrentDashboard()}
              disabled={menuBusy}
            >
              {menuBusy ? t("common.loading") : t("common.delete")}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{t("dashboards.deleteBody", { name: displayName })}</p>
        {menuError && (
          <Notice tone="danger" className="section-card-gap">
            {menuError}
          </Notice>
        )}
      </Modal>
    </>
  );
}

export type { DashboardPanelBody };
