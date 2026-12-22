import {
  Check,
  Compass,
  Copy,
  Database,
  DownloadSimple,
  FloppyDisk,
  Play,
  Scan,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, errorMessage, type Problem } from "@/api/client";
import { getTelemetrySchema, listDashboards, patchDashboard } from "@/api/dashboards";
import { formatPitotQL, parsePitotQL, runPanel, type ParsedPitotQL, type QueryNotice } from "@/api/explore";
import type { DashboardSummary, Panel, PanelResult, Query, TelemetrySchema, Viz } from "@/api/types";
import { BarChart } from "@/components/BarChart";
import { BarList } from "@/components/BarList";
import { CodeEditor } from "@/components/CodeEditor";
import { EmptyState } from "@/components/DataState";
import { FrameTable } from "@/components/FrameTable";
import { InvestigationBar } from "@/components/InvestigationBar";
import { Modal } from "@/components/Modal";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { TimeSeriesChart } from "@/components/TimeSeriesChart";
import { useToast } from "@/components/ToastProvider";
import {
  demoExploreOutliers,
  demoExploreResult,
  demoExploreSql,
  demoRecentQueries,
  demoSchema,
  DEMO_DASHBOARD_ID,
} from "@/data/demo";
import { computeOutliers, frameRows, frameToBars, frameToTimeSeries, timeColumnOf } from "@/lib/frame";
import { downloadCsv, formatDuration, formatTime } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { formatBuilderQuery } from "@/lib/pitotql";
import { readStorage, writeStorage } from "@/lib/storage";
import { useSession } from "@/session/SessionProvider";
import { timeRangeChangeEvent, useTimeRange, type TimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

export type ExploreTab = "query" | "builder" | "sql";
export type ExploreSearch = { q?: string; sql?: string; tab?: ExploreTab; viz?: Viz; range?: TimeRange };
type RunSnapshot = { tab: ExploreTab; queryText: string; sqlText: string; selectedViz: Viz; builder: Query };

const recentQueriesKey = "pitot.console.recentQueries";
const visualizations: Viz[] = ["table", "timeseries", "bar", "logs", "traces", "stat"];

const initialBuilder: Query = {
  from: "spans",
  where: ["service = 'checkout'", "status = 'error'"],
  measures: ["count()"],
  by: ["service", "operation"],
  limit: 10,
};

function defaultPanelTitle(kind: "query" | "sql", source: string, fallback: string): string {
  const firstLine = source.trim().split("\n")[0]?.trim() ?? "";
  if (!firstLine) return fallback;
  if (kind === "sql") return "SQL";
  return firstLine.length > 48 ? `${firstLine.slice(0, 47)}…` : firstLine;
}

function makePanelId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return `panel_${crypto.randomUUID().slice(0, 8)}`;
  return `panel_${Date.now().toString(36)}`;
}

function loadRecentQueries(isLive: boolean): Array<{ text: string; time: string }> {
  const raw = readStorage(recentQueriesKey);
  if (!raw) return isLive ? [] : demoRecentQueries;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.every(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof (item as { text?: unknown }).text === "string" &&
          typeof (item as { time?: unknown }).time === "string",
      )
    ) {
      return parsed as Array<{ text: string; time: string }>;
    }
  } catch {
    // Fall back to the sample list when storage is corrupt.
  }
  return isLive ? [] : demoRecentQueries;
}

function BuilderChips({
  label,
  items,
  onRemove,
  onAdd,
  placeholder,
  addLabel,
}: {
  label: string;
  items: string[];
  onRemove: (index: number) => void;
  onAdd: (value: string) => void;
  placeholder: string;
  addLabel: string;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const commit = () => {
    const value = draft.trim();
    if (!value) return;
    onAdd(value);
    setDraft("");
    setAdding(false);
  };
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="chip-row">
        {items.map((item, index) => (
          <span className="chip active" key={`${item}-${index}`}>
            <span>{item}</span>
            <button
              className="chip-remove"
              type="button"
              aria-label={`Remove ${item}`}
              onClick={() => onRemove(index)}
            >
              ×
            </button>
          </span>
        ))}
        {adding ? (
          <input
            className="chip-input"
            autoFocus
            value={draft}
            placeholder={placeholder}
            aria-label={addLabel}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              } else if (event.key === "Escape") {
                setAdding(false);
                setDraft("");
              }
            }}
            onBlur={() => {
              if (!draft.trim()) setAdding(false);
            }}
          />
        ) : (
          <button className="chip-add" type="button" onClick={() => setAdding(true)}>
            + {addLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export function ExplorePage({
  search,
  onSearch,
}: {
  search: ExploreSearch;
  onSearch: (next: ExploreSearch, replace?: boolean) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isLive } = useSession();
  const { range } = useTimeRange();

  const defaultQuery = isLive ? "" : t("explore.defaultQuery");
  const [queryText, setQueryText] = useState(search.q ?? defaultQuery);
  const [sqlText, setSqlText] = useState(search.sql ?? t("explore.sqlExample"));
  const [tab, setTab] = useState<ExploreTab>(search.tab ?? "query");
  const [selectedViz, setSelectedViz] = useState<Viz>(search.viz ?? "bar");
  const [syncedSearch, setSyncedSearch] = useState<ExploreSearch>(search);
  const [builder, setBuilder] = useState<Query>(initialBuilder);
  const [result, setResult] = useState<PanelResult | null>(() => {
    if (isLive) return null;
    return search.sql ? { ...demoExploreResult, sql: search.sql } : demoExploreResult;
  });
  const [resultKind, setResultKind] = useState<"query" | "sql">("query");
  const [notices, setNotices] = useState<QueryNotice[]>(() =>
    !isLive && search.q ? [{ path: "", message: t("explore.previewNotice") }] : [],
  );
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [inspectedTab, setInspectedTab] = useState<"chart" | "table" | "sql" | "problems">("chart");
  const [schemaFilter, setSchemaFilter] = useState("");
  const [recentQueries, setRecentQueries] = useState(() => loadRecentQueries(isLive));
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveTargetOverride, setSaveTargetOverride] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const lastObservedSearch = useRef<{ q?: string; sql?: string }>({ q: undefined, sql: undefined });
  const lastPanelRef = useRef<Panel | null>(
    isLive
      ? null
      : demoExploreResult
        ? { id: "explore", title: "Explore", viz: "bar", query: initialBuilder }
        : null,
  );

  if (
    search.q !== syncedSearch.q ||
    search.sql !== syncedSearch.sql ||
    search.tab !== syncedSearch.tab ||
    search.viz !== syncedSearch.viz
  ) {
    const previous = syncedSearch;
    setSyncedSearch(search);
    if (search.q !== previous.q) {
      setQueryText(search.q ?? defaultQuery);
      if (!isLive) {
        setNotices(search.q ? [{ path: "", message: t("explore.previewNotice") }] : []);
      }
    }
    if (search.sql !== undefined && search.sql !== previous.sql) setSqlText(search.sql);
    if (search.tab !== previous.tab) setTab(search.tab ?? "query");
    if (search.viz !== previous.viz) setSelectedViz(search.viz ?? "bar");
  }

  useSetShellMeta({ section: "explore", title: t("nav.explore") });

  useEffect(() => () => controllerRef.current?.abort(), []);

  const schemaQuery = useQuery({
    queryKey: ["telemetry-schema", range],
    queryFn: ({ signal }) => getTelemetrySchema({ window: range }, signal),
    enabled: isLive,
    staleTime: 60_000,
    retry: false,
  });
  const schema: TelemetrySchema = useMemo(
    () => (isLive ? (schemaQuery.data ?? { signals: {} }) : demoSchema),
    [isLive, schemaQuery.data],
  );

  const dashboardsQuery = useQuery({
    queryKey: ["dashboards"],
    queryFn: ({ signal }) => listDashboards(signal),
    enabled: isLive && saveOpen,
    retry: false,
  });
  const saveTargetId =
    saveTargetOverride ||
    dashboardsQuery.data?.find((board) => board.is_default)?.id ||
    dashboardsQuery.data?.[0]?.id ||
    "";

  const rememberQuery = useCallback((text: string) => {
    const entry = { text, time: formatTime(Date.now()).slice(0, 5) };
    setRecentQueries((current) => {
      const next = [entry, ...current.filter((item) => item.text !== text)].slice(0, 5);
      writeStorage(recentQueriesKey, JSON.stringify(next));
      return next;
    });
  }, []);

  const openTab = (next: ExploreTab) => {
    setTab(next);
    onSearch({ q: queryText || undefined, sql: sqlText || undefined, tab: next, viz: selectedViz }, true);
  };

  const commitSearch = useCallback(
    (next: ExploreSearch) => {
      lastObservedSearch.current = { q: next.q, sql: next.sql };
      onSearch(next, true);
    },
    [onSearch],
  );

  const runQuery = useCallback(
    async (snapshot?: RunSnapshot) => {
      controllerRef.current?.abort();
      const abort = new AbortController();
      controllerRef.current = abort;
      const activeTab = snapshot?.tab ?? tab;
      const activeQueryText = snapshot?.queryText ?? queryText;
      const activeSqlText = snapshot?.sqlText ?? sqlText;
      const activeViz = snapshot?.selectedViz ?? selectedViz;
      const activeBuilder = snapshot?.builder ?? builder;
      setRunning(true);
      setError("");
      setProblems([]);
      setNotices([]);
      try {
        if (activeTab === "sql") {
          const source = activeSqlText.trim();
          if (!source) return;
          if (!isLive) {
            setResult({ ...demoExploreResult, sql: source, elapsed_ms: 172 });
            setResultKind("sql");
            setNotices([{ path: "", message: t("explore.previewNotice") }]);
            setInspectedTab("table");
            lastPanelRef.current = { id: "explore", title: "SQL", viz: "table", sql: source };
            rememberQuery(source);
            commitSearch({
              q: activeQueryText.trim() || undefined,
              sql: source,
              tab: "sql",
              viz: "table",
            });
            return;
          }
          const panel: Panel = {
            id: "explore",
            title: "SQL",
            viz: "table",
            sql: source,
            drill: undefined,
          };
          const response = await runPanel(panel, range, { signal: abort.signal });
          if (abort.signal.aborted) return;
          setResult(response);
          setResultKind("sql");
          lastPanelRef.current = panel;
          if (response.status === "invalid") {
            setProblems(response.problems ?? []);
            setInspectedTab("problems");
          } else {
            if (response.status === "error") setError(response.error ?? t("explore.queryError"));
            setInspectedTab("table");
          }
          rememberQuery(source);
          commitSearch({
            q: activeQueryText.trim() || undefined,
            sql: source,
            tab: "sql",
            viz: "table",
          });
          return;
        }

        let source = activeQueryText.trim();
        if (activeTab === "builder") {
          source = isLive ? "" : formatBuilderQuery(activeBuilder);
          if (!isLive) setQueryText(source);
        }
        if (!source && activeTab !== "builder") return;

        if (!isLive) {
          setResult(demoExploreResult);
          setResultKind("query");
          setProblems([]);
          const previewNotices: QueryNotice[] = [{ path: "", message: t("explore.previewNotice") }];
          if (/status\s*=\s*["']?error/i.test(source)) {
            previewNotices.push({ path: "", message: t("explore.notice") });
          }
          setNotices(previewNotices);
          setInspectedTab("chart");
          lastPanelRef.current = {
            id: "explore",
            title: "Explore",
            viz: activeViz,
            query: activeBuilder,
          };
          rememberQuery(source);
          commitSearch({
            q: source,
            sql: activeSqlText.trim() || undefined,
            tab: activeTab,
            viz: activeViz,
          });
          return;
        }

        let parsed: ParsedPitotQL;
        if (activeTab === "builder") {
          const formatted = await formatPitotQL({ query: activeBuilder, viz: activeViz }, abort.signal);
          if (abort.signal.aborted) return;
          source = formatted.text;
          setQueryText(formatted.text);
          parsed = await parsePitotQL({ text: source, viz: activeViz, window: range }, abort.signal);
        } else {
          parsed = await parsePitotQL({ text: source, viz: activeViz, window: range }, abort.signal);
        }
        if (abort.signal.aborted) return;
        setNotices(parsed.notices ?? []);
        const viz: Viz = parsed.viz.compatible.some((item) => item.viz === activeViz)
          ? activeViz
          : (parsed.viz.compatible[0]?.viz ?? "table");
        const panel: Panel = {
          id: "explore",
          title: defaultPanelTitle("query", source, "Explore"),
          viz,
          query: parsed.query,
          drill: parsed.query.from === "spans" ? "traces" : parsed.query.from === "logs" ? "logs" : undefined,
        };
        const response = await runPanel(panel, range, { signal: abort.signal });
        if (abort.signal.aborted) return;
        setResult(response);
        setResultKind("query");
        lastPanelRef.current = panel;
        if (response.status === "invalid") {
          setProblems(response.problems ?? []);
          setInspectedTab("problems");
        } else {
          if (response.status === "error") setError(response.error ?? t("explore.queryError"));
          setInspectedTab("chart");
        }
        rememberQuery(source);
        commitSearch({
          q: source,
          sql: activeSqlText.trim() || undefined,
          tab: activeTab,
          viz,
        });
      } catch (cause) {
        if (abort.signal.aborted) return;
        if (cause instanceof ApiError && cause.problems.length > 0) {
          setProblems(cause.problems);
          setInspectedTab("problems");
        } else {
          setError(errorMessage(cause, t("explore.queryError")));
        }
      } finally {
        if (controllerRef.current === abort) setRunning(false);
      }
    },
    [builder, commitSearch, isLive, queryText, range, rememberQuery, selectedViz, sqlText, t, tab],
  );

  useEffect(() => {
    const previous = lastObservedSearch.current;
    lastObservedSearch.current = { q: search.q, sql: search.sql };
    if (!isLive) return;
    if (search.tab === "sql") {
      if (!search.sql || search.sql === previous.sql) return;
    } else if (!search.q || search.q === previous.q) {
      return;
    }
    const nextTab = search.tab ?? "query";
    void runQuery({
      tab: nextTab,
      queryText: search.q ?? queryText,
      sqlText: search.sql ?? sqlText,
      selectedViz: search.viz ?? selectedViz,
      builder,
    });
  }, [
    search.q,
    search.sql,
    search.tab,
    search.viz,
    isLive,
    builder,
    queryText,
    sqlText,
    selectedViz,
    runQuery,
  ]);

  useEffect(() => {
    const onRangeChange = () => {
      if (!isLive || !result) return;
      void runQuery({ tab, queryText, sqlText, selectedViz, builder });
    };
    window.addEventListener(timeRangeChangeEvent, onRangeChange);
    return () => window.removeEventListener(timeRangeChangeEvent, onRangeChange);
  }, [isLive, result, tab, queryText, sqlText, selectedViz, builder, runQuery]);

  const formatCurrent = async () => {
    if (!isLive) {
      toast(t("common.previewOnly"));
      return;
    }
    try {
      if (tab === "sql") {
        toast(t("explore.formatSqlUnsupported"));
        return;
      }
      let query: Query;
      if (tab === "builder") {
        query = builder;
      } else {
        const parsed = await parsePitotQL({
          text: queryText,
          viz: selectedViz,
          window: range,
        });
        query = parsed.query;
      }
      const formatted = await formatPitotQL({ query, viz: selectedViz });
      setQueryText(formatted.text);
      setNotices(formatted.notices ?? []);
    } catch (cause) {
      if (cause instanceof ApiError && cause.problems.length > 0) {
        setProblems(cause.problems);
        setInspectedTab("problems");
      } else {
        setError(errorMessage(cause, t("explore.queryError")));
      }
    }
  };

  const exportCsv = () => {
    if (!result?.frame) return;
    const rows = frameRows(result.frame);
    downloadCsv(
      `pitot-explore-${Date.now()}.csv`,
      result.frame.columns.map((column) => column.name),
      rows.map((row) => result.frame!.columns.map((column) => row[column.name] ?? null)),
    );
    toast(t("explore.exported"));
  };

  const drill = () => {
    const panel = lastPanelRef.current;
    const direction = panel?.drill ?? (panel?.query?.from === "logs" ? "logs" : "traces");
    if (direction === "logs") {
      void navigate({ to: "/logs", search: { q: queryText } as never });
    } else {
      void navigate({ to: "/traces", search: { q: queryText } as never });
    }
  };

  const openSaveDialog = () => {
    if (!result || (result.status !== "ok" && result.status !== "empty")) return;
    if (!isLive) {
      toast(t("explore.savedPreview"));
      return;
    }
    setSaveError("");
    setSaveOpen(true);
  };

  const saveToDashboard = async () => {
    const basePanel = lastPanelRef.current;
    const boards: DashboardSummary[] = dashboardsQuery.data ?? [];
    const target = boards.find((board) => board.id === saveTargetId);
    if (!basePanel || !target) return;
    setSaving(true);
    setSaveError("");
    try {
      const panel: Panel = {
        ...basePanel,
        id: makePanelId(),
        title:
          basePanel.title && basePanel.title !== "Explore" && basePanel.title !== "SQL"
            ? basePanel.title
            : defaultPanelTitle(resultKind, resultKind === "sql" ? sqlText : queryText, "Explore panel"),
      };
      await patchDashboard(target.id, [{ op: "add_panel", panel }], target.version, "Add panel from Explore");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboards"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", target.id] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-panels", target.id] }),
      ]);
      setSaveOpen(false);
      toast(t("explore.saved"));
      void navigate({ to: "/dashboards/$dashboardId", params: { dashboardId: target.id } });
    } catch (cause) {
      setSaveError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setSaving(false);
    }
  };

  const resultFrame = result?.frame;
  const rows = resultFrame?.rows ?? 0;
  const chartData = useMemo(() => (resultFrame ? frameToBars(resultFrame) : []), [resultFrame]);
  const timeSeries = useMemo(
    () => (resultFrame ? frameToTimeSeries(resultFrame) : { labels: [], series: [] }),
    [resultFrame],
  );
  const hasTimeSeries = Boolean(timeColumnOf(resultFrame));
  const outliers = useMemo(() => {
    if (!isLive) return demoExploreOutliers;
    return computeOutliers(result?.frame, result?.previous);
  }, [isLive, result]);

  const schemaGroups = useMemo(() => {
    const query = schemaFilter.trim().toLowerCase();
    return Object.entries(schema.signals ?? {}).map(([signal, value]) => ({
      signal,
      columns: (value.columns ?? []).filter((column) =>
        query ? `${column.name} ${column.type}`.toLowerCase().includes(query) : true,
      ),
    }));
  }, [schema, schemaFilter]);

  const resultProblems = problems.length > 0 || notices.length > 0 || Boolean(error);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.explore")}</span>
            <span>/</span>
            <span className="mono">{builder.from}</span>
          </>
        }
        title={t("explore.title")}
        description={t("explore.description")}
        actions={
          <>
            <button className="btn" type="button" onClick={() => void formatCurrent()}>
              <SlidersHorizontal size={14} aria-hidden="true" />
              {t("explore.format")}
            </button>
            <button className="btn" type="button" onClick={openSaveDialog} disabled={!result || running}>
              <FloppyDisk size={14} aria-hidden="true" />
              {t("explore.save")}
            </button>
            <button
              className="btn primary"
              type="button"
              onClick={() => void runQuery()}
              disabled={running || (tab !== "builder" && !(tab === "sql" ? sqlText : queryText).trim())}
            >
              <Play size={14} aria-hidden="true" />
              {running ? t("explore.running") : t("explore.run")}
            </button>
          </>
        }
      />

      <InvestigationBar
        trail={[
          isLive
            ? { label: t("nav.dashboards"), to: "/dashboards" }
            : { label: "Checkout Overview", to: `/dashboards/${DEMO_DASHBOARD_ID}` },
          { label: t("nav.explore") },
        ]}
        carried={isLive ? [builder.from, range] : ["$namespace=shop", "$service=checkout", range]}
        onClear={() => {
          setQueryText(defaultQuery);
          setSqlText(t("explore.sqlExample"));
          setBuilder(initialBuilder);
          setProblems([]);
          setNotices([]);
          setError("");
          setResult(isLive ? null : demoExploreResult);
          onSearch({ tab: "query", viz: "bar" }, true);
        }}
      />

      <div className="explore-toolbar">
        <div className="segmented" role="tablist" aria-label={t("a11y.queryMode")}>
          {(["query", "builder", "sql"] as ExploreTab[]).map((item) => (
            <button
              key={item}
              className={tab === item ? "active" : ""}
              type="button"
              role="tab"
              aria-selected={tab === item}
              onClick={() => openTab(item)}
            >
              {t(`explore.${item}`)}
            </button>
          ))}
        </div>
        <span className="chip active">
          <Database size={13} aria-hidden="true" />
          {t("explore.sourceLabel")} · {builder.from}
        </span>
        <span className="chip">
          <span>{t(`range.${range}`)}</span>
        </span>
        <span className="toolbar-spacer" />
        <select
          className="select-inline"
          style={{ width: 128 }}
          aria-label={t("a11y.visualization")}
          value={selectedViz}
          onChange={(event) => {
            const viz = event.target.value as Viz;
            setSelectedViz(viz);
            onSearch({ q: queryText || undefined, sql: sqlText || undefined, tab, viz }, true);
          }}
        >
          {visualizations.map((viz) => (
            <option key={viz} value={viz}>
              {viz}
            </option>
          ))}
        </select>
        {result && (
          <span
            className={`badge ${result.status === "ok" ? "success" : result.status === "empty" ? "warning" : "danger"}`}
          >
            <span className="badge-dot" />
            {result.status === "ok"
              ? t("explore.statusOk")
              : result.status === "empty"
                ? t("common.noData")
                : t("explore.queryError")}
          </span>
        )}
      </div>

      <div className="explore-layout">
        <div>
          <section className="card editor-card" aria-label={t("a11y.queryEditor")}>
            <div className="card-header">
              <div className="toolbar-inline">
                <span className="badge accent">{tab === "sql" ? "SQL" : "PitotQL"}</span>
                <span className="card-subtitle" style={{ margin: 0 }}>
                  {builder.from}
                </span>
              </div>
              <div className="toolbar-inline">
                <span className="kbd">⌘Enter</span>
                <button
                  className="icon-btn"
                  type="button"
                  aria-label={t("explore.copyQuery")}
                  onClick={() => {
                    void copyText(tab === "sql" ? sqlText : queryText).then((ok) =>
                      toast(ok ? t("explore.copyQueryDone") : t("common.copyFailed")),
                    );
                  }}
                >
                  <Copy size={15} />
                </button>
              </div>
            </div>

            {tab !== "builder" && (
              <CodeEditor
                value={tab === "sql" ? sqlText : queryText}
                onChange={tab === "sql" ? setSqlText : setQueryText}
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault();
                    void runQuery();
                  }
                }}
                ariaLabel={tab === "sql" ? t("explore.sqlTitle") : t("explore.query")}
                minLines={tab === "sql" ? 7 : 4}
                placeholder={tab === "sql" ? t("explore.sqlExample") : t("explore.defaultQuery")}
              />
            )}

            {tab === "builder" && (
              <div className="builder-panel">
                <Notice tone="info">{t("explore.builderHint")}</Notice>
                <div className="form-grid" style={{ marginTop: 12 }}>
                  <div className="field span-2">
                    <span className="label">{t("explore.builderSource")}</span>
                    <div className="chip-row">
                      {(["spans", "logs", "metrics"] as const).map((source) => (
                        <button
                          key={source}
                          className={`chip${builder.from === source ? " active" : ""}`}
                          type="button"
                          onClick={() => setBuilder((current) => ({ ...current, from: source }))}
                        >
                          {source}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="span-2">
                    <BuilderChips
                      label={t("explore.builderMeasures")}
                      items={builder.measures ?? []}
                      onRemove={(index) =>
                        setBuilder((current) => ({
                          ...current,
                          measures: (current.measures ?? []).filter((_, i) => i !== index),
                        }))
                      }
                      onAdd={(value) =>
                        setBuilder((current) => ({
                          ...current,
                          measures: [...(current.measures ?? []), value],
                        }))
                      }
                      placeholder={t("explore.measurePlaceholder")}
                      addLabel={t("explore.addMeasure")}
                    />
                  </div>
                  <div className="span-2">
                    <BuilderChips
                      label={t("explore.builderFilters")}
                      items={builder.where ?? []}
                      onRemove={(index) =>
                        setBuilder((current) => ({
                          ...current,
                          where: (current.where ?? []).filter((_, i) => i !== index),
                        }))
                      }
                      onAdd={(value) =>
                        setBuilder((current) => ({ ...current, where: [...(current.where ?? []), value] }))
                      }
                      placeholder={t("explore.fieldPlaceholder")}
                      addLabel={t("explore.addFilter")}
                    />
                  </div>
                  <div className="span-2">
                    <BuilderChips
                      label={t("explore.builderGroup")}
                      items={builder.by ?? []}
                      onRemove={(index) =>
                        setBuilder((current) => ({
                          ...current,
                          by: (current.by ?? []).filter((_, i) => i !== index),
                        }))
                      }
                      onAdd={(value) =>
                        setBuilder((current) => ({ ...current, by: [...(current.by ?? []), value] }))
                      }
                      placeholder={t("explore.groupPlaceholder")}
                      addLabel={t("explore.addGroup")}
                    />
                  </div>
                  <label className="field">
                    <span className="label">{t("explore.builderBucket")}</span>
                    <input
                      className="input"
                      value={builder.bucket ?? ""}
                      placeholder={t("explore.builderBucketValue")}
                      onChange={(event) =>
                        setBuilder((current) => ({ ...current, bucket: event.target.value || undefined }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span className="label">{t("explore.builderLimit")}</span>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={1000}
                      value={builder.limit ?? 10}
                      onChange={(event) =>
                        setBuilder((current) => ({
                          ...current,
                          limit: Number(event.target.value) || undefined,
                        }))
                      }
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="editor-footer">
              <span>
                {tab === "builder"
                  ? `${formatBuilderQuery(builder)}`
                  : tab === "sql"
                    ? t("explore.sqlHint")
                    : t("explore.notice")}
              </span>
              <span className="mono">{tab === "sql" ? "DuckDB SQL" : t("explore.shortcutRun")}</span>
            </div>
          </section>

          <section className="card results-card" aria-label={t("a11y.queryResults")}>
            <div className="results-toolbar">
              <div className="tabs" role="tablist" aria-label={t("a11y.resultView")}>
                {(["chart", "table", "sql", "problems"] as const).map((item) => (
                  <button
                    key={item}
                    className={`tab${inspectedTab === item ? " active" : ""}`}
                    type="button"
                    role="tab"
                    aria-selected={inspectedTab === item}
                    onClick={() => setInspectedTab(item)}
                  >
                    {item === "chart"
                      ? t("explore.chart")
                      : item === "table"
                        ? t("explore.table")
                        : item === "sql"
                          ? t("explore.sqlTab")
                          : `${t("explore.problems")}${problems.length > 0 ? ` (${problems.length})` : ""}`}
                  </button>
                ))}
              </div>
              <div className="toolbar-inline">
                <div className="results-meta">
                  <strong>{t("explore.resultRows", { count: rows })}</strong>
                  <span>{formatDuration(result?.elapsed_ms ?? 0)}</span>
                </div>
                <button className="btn sm" type="button" onClick={drill} disabled={!result}>
                  <Scan size={13} aria-hidden="true" />
                  {t("explore.drill")}
                </button>
                <button className="btn sm" type="button" onClick={exportCsv} disabled={!resultFrame}>
                  <DownloadSimple size={13} aria-hidden="true" />
                  {t("explore.export")}
                </button>
              </div>
            </div>

            {inspectedTab === "chart" && (
              <div className="result-chart">
                <div className="distribution-head">
                  <div className="distribution-title">{t("explore.chartTitle")}</div>
                  <div className="legend">
                    <span className="legend-item">
                      <span className="legend-dot" />
                      {t("explore.legendCurrent")}
                    </span>
                    <span className="legend-item">
                      <span className="legend-dot c2" />
                      {t("explore.legendPrev")}
                    </span>
                  </div>
                </div>
                {!resultFrame ? (
                  <EmptyState
                    title={t("explore.noResults")}
                    message={isLive ? t("explore.run") : t("common.noData")}
                  />
                ) : hasTimeSeries && timeSeries.series.length > 0 ? (
                  <TimeSeriesChart
                    labels={timeSeries.labels}
                    series={timeSeries.series}
                    height={250}
                    ariaLabel={t("explore.chartTitle")}
                  />
                ) : chartData.length > 0 ? (
                  <BarChart data={chartData} ariaLabel={t("explore.chartTitle")} />
                ) : (
                  <EmptyState title={t("explore.noResults")} />
                )}
              </div>
            )}

            {inspectedTab === "table" &&
              (resultFrame ? (
                <FrameTable frame={resultFrame} />
              ) : (
                <EmptyState title={t("explore.noResults")} message={t("explore.run")} />
              ))}

            {inspectedTab === "sql" && (
              <pre className="detail-code" style={{ margin: 13 }}>
                {result?.sql ?? (resultKind === "sql" ? sqlText : demoExploreSql)}
              </pre>
            )}

            {inspectedTab === "problems" && (
              <div style={{ padding: 13, display: "grid", gap: 8 }}>
                {error && (
                  <Notice tone="danger" role="alert">
                    {error}
                  </Notice>
                )}
                {problems.map((problem, index) => (
                  <Notice tone="danger" key={index}>
                    <strong className="mono">{problem.path || "query"}</strong>: {problem.message}
                    {problem.hint && (
                      <span className="help" style={{ display: "block" }}>
                        {problem.hint}
                      </span>
                    )}
                  </Notice>
                ))}
                {notices.map((notice, index) => (
                  <Notice tone="info" key={index}>
                    {notice.message}
                  </Notice>
                ))}
                {!resultProblems && (
                  <Notice tone="success">
                    <Check size={14} aria-hidden="true" /> {t("explore.statusOk")}
                  </Notice>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="explore-side">
          <aside className="card schema-panel" aria-label={t("explore.schema")}>
            <div className="card-header">
              <div>
                <h2 className="card-title">{t("explore.schema")}</h2>
                <p className="card-subtitle">spans · logs · metrics</p>
              </div>
              <span className="badge outline">{range}</span>
            </div>
            <div className="card-body" style={{ padding: 10 }}>
              <input
                className="input"
                type="search"
                placeholder={t("explore.searchFields")}
                value={schemaFilter}
                onChange={(event) => setSchemaFilter(event.target.value)}
                style={{ marginBottom: 7 }}
              />
              {isLive && schemaQuery.isPending ? (
                <div className="panel-empty">{t("common.loading")}</div>
              ) : isLive && schemaQuery.isError ? (
                <Notice tone="warning">{errorMessage(schemaQuery.error, t("common.errorTitle"))}</Notice>
              ) : (
                <div className="schema-list">
                  {schemaGroups.length === 0 && <div className="panel-empty">{t("common.noData")}</div>}
                  {schemaGroups.map(({ signal, columns }) => (
                    <div key={signal}>
                      <div className="schema-group">{signal}</div>
                      {columns.map((column) => (
                        <div className="schema-field" key={`${signal}-${column.name}`}>
                          <span className="field-name">{column.name}</span>
                          <span className="field-type">{column.type}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="card-body" style={{ padding: "10px 12px", borderTop: "1px solid var(--border)" }}>
              <div className="notice" style={{ padding: "7px 8px" }}>
                <span className="icon" aria-hidden="true">
                  <Compass size={14} />
                </span>
                <span className="help">{t("explore.completion")}</span>
              </div>
            </div>
          </aside>

          <section className="card" aria-labelledby="outliers-title">
            <div className="card-header">
              <div>
                <h2 className="card-title" id="outliers-title">
                  {t("explore.outliers")}
                </h2>
                <p className="card-subtitle">{t("explore.outliersHint")}</p>
              </div>
              {outliers.length > 0 && <span className="badge warning">{outliers.length}</span>}
            </div>
            <div className="card-body" style={{ padding: "6px 12px 12px" }}>
              {outliers.length > 0 ? (
                <BarList
                  rows={outliers.map((item) => ({
                    label: item.label,
                    value: item.currentShare,
                    display: `${Math.round(item.currentShare * 100)}%`,
                    baseline: item.baselineShare,
                  }))}
                />
              ) : (
                <div className="panel-empty">{t("common.noData")}</div>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="recent-queries-title">
            <div className="card-header">
              <h2 className="card-title" id="recent-queries-title">
                {t("explore.recentQueries")}
              </h2>
              <span className="badge outline">{recentQueries.length}</span>
            </div>
            <div className="card-body" style={{ padding: "7px 10px" }}>
              {recentQueries.map((item, index) => (
                <button
                  key={`${item.text}-${index}`}
                  className="recent-query"
                  type="button"
                  style={{ width: "100%", border: 0, background: "transparent", textAlign: "left" }}
                  onClick={() => {
                    const isSql = /^\s*select\b/i.test(item.text);
                    if (isSql) {
                      setSqlText(item.text);
                      setTab("sql");
                      void runQuery({
                        tab: "sql",
                        queryText,
                        sqlText: item.text,
                        selectedViz,
                        builder,
                      });
                    } else {
                      setQueryText(item.text);
                      setTab("query");
                      void runQuery({
                        tab: "query",
                        queryText: item.text,
                        sqlText,
                        selectedViz,
                        builder,
                      });
                    }
                  }}
                >
                  <span className="mono truncate">{item.text}</span>
                  <span className="muted">{item.time}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => !saving && setSaveOpen(false)}
        title={t("explore.save")}
        footer={
          <>
            <button className="btn" type="button" onClick={() => setSaveOpen(false)} disabled={saving}>
              {t("common.cancel")}
            </button>
            <button
              className="btn primary"
              type="button"
              onClick={() => void saveToDashboard()}
              disabled={saving || !saveTargetId}
            >
              {saving ? t("common.loading") : t("common.save")}
            </button>
          </>
        }
      >
        {dashboardsQuery.isPending ? (
          <div className="panel-empty">{t("common.loading")}</div>
        ) : dashboardsQuery.isError ? (
          <Notice tone="danger">{errorMessage(dashboardsQuery.error, t("common.errorTitle"))}</Notice>
        ) : (dashboardsQuery.data ?? []).length === 0 ? (
          <EmptyState title={t("dashboards.emptyTitle")} message={t("dashboards.emptyBody")} />
        ) : (
          <div className="field">
            <label htmlFor="explore-save-dashboard">{t("nav.dashboards")}</label>
            <select
              id="explore-save-dashboard"
              className="select-inline"
              value={saveTargetId}
              onChange={(event) => setSaveTargetOverride(event.target.value)}
            >
              {(dashboardsQuery.data ?? []).map((board) => (
                <option key={board.id} value={board.id}>
                  {board.name} · v{board.version}
                </option>
              ))}
            </select>
            {saveError && (
              <Notice tone="danger" className="section-card-gap">
                {saveError}
              </Notice>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
