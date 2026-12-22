import { BookmarkSimple, Copy, DownloadSimple, FloppyDisk, Play, Scan, Trash } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, errorMessage, type Problem } from "@/api/client";
import { runLogsSearch } from "@/api/explore";
import { getLogExtras } from "@/api/logs";
import type { LogDistributionBucket } from "@/data/demo";
import { DEMO_DASHBOARD_ID, demoLogDistribution, demoLogPattern, demoLogs, type DemoLog } from "@/data/demo";
import { DistributionChart } from "@/components/DistributionChart";
import { EmptyState } from "@/components/DataState";
import { InvestigationBar } from "@/components/InvestigationBar";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { Popover } from "@/components/Popover";
import { useToast } from "@/components/ToastProvider";
import { copyText } from "@/lib/clipboard";
import { frameToLogs, frameToTimeSeries, type LogRow } from "@/lib/frame";
import { downloadCsv, formatTime, shortId } from "@/lib/format";
import { parseLogFilter, removeLogFilter, type LogFilterKind } from "@/lib/log-filter";
import { addSavedSearch, loadSavedSearches, removeSavedSearch } from "@/lib/saved-searches";
import { useSession } from "@/session/SessionProvider";
import { timeRangeChangeEvent, useTimeRange, type TimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

export type LogsSearch = { q?: string; sort?: "newest" | "oldest"; range?: TimeRange };

const severityRank: Record<string, number> = {
  trace: 0,
  debug: 1,
  info: 2,
  warn: 3,
  warning: 3,
  error: 4,
  fatal: 5,
};

function filterDemoLogs(logs: DemoLog[], source: string): DemoLog[] {
  const filter = parseLogFilter(source);
  return logs.filter((log) => {
    if (filter.service && log.service.toLowerCase() !== filter.service.toLowerCase()) return false;
    if (filter.traceId && log.trace_id.toLowerCase() !== filter.traceId.toLowerCase()) return false;
    if (filter.severity) {
      const target = severityRank[filter.severity.toLowerCase()] ?? 2;
      const rank = severityRank[log.severity.toLowerCase()] ?? 0;
      if (
        filter.severityOp === ">"
          ? rank <= target
          : filter.severityOp === "="
            ? rank !== target
            : rank < target
      )
        return false;
    }
    if (filter.errorsOnly && (severityRank[log.severity.toLowerCase()] ?? 0) < 4) return false;
    if (filter.free.length > 0) {
      const haystack = `${log.body} ${log.service} ${log.severity} ${log.trace_id}`.toLowerCase();
      if (!filter.free.every((term) => haystack.includes(term.toLowerCase()))) return false;
    }
    return true;
  });
}

function distributionFromVolume(
  frame: Parameters<typeof frameToTimeSeries>[0],
): LogDistributionBucket[] | null {
  if (!frame) return null;
  const series = frameToTimeSeries(frame);
  if (series.labels.length === 0 || series.series.length === 0) return null;
  const byName = new Map(series.series.map((item) => [item.name.toLowerCase(), item.values]));
  const at = (name: string, index: number) => Number(byName.get(name)?.[index] ?? 0);
  return series.labels.map((_, index) => ({
    info: at("trace", index) + at("debug", index) + at("info", index) + at("unspecified", index),
    warn: at("warn", index) + at("warning", index),
    error: at("error", index) + at("fatal", index),
  }));
}

function severityBadgeClass(severity: string): string {
  const value = severity.toUpperCase();
  if (value === "ERROR" || value === "FATAL") return "danger";
  if (value === "WARN" || value === "WARNING") return "warning";
  if (value === "INFO") return "info";
  return "";
}

function axisLabels(range: string): string[] {
  const minutes =
    range === "15m" ? 15 : range === "1h" ? 60 : range === "6h" ? 360 : range === "24h" ? 1440 : 10080;
  const now = Date.now();
  return Array.from({ length: 5 }, (_, index) => formatTime(now - ((4 - index) / 4) * minutes * 60_000));
}

function LogDetails({ log }: { log: LogRow }) {
  const { t } = useTranslation();
  const { isLive } = useSession();
  const { toast } = useToast();
  const demoLog = log as Partial<DemoLog>;
  const extras = useQuery({
    queryKey: ["log-extras", log.time, log.service, log.trace_id, log.body],
    queryFn: ({ signal }) => getLogExtras(log.raw, signal),
    enabled: isLive,
    staleTime: Infinity,
    retry: false,
  });
  const attributes = isLive ? (extras.data?.attributes ?? {}) : (demoLog.attributes ?? {});
  const resource = isLive ? (extras.data?.resource ?? {}) : (demoLog.resource ?? {});
  const spanId = isLive ? extras.data?.span_id || log.span_id : log.span_id;
  const scope = isLive ? extras.data?.scope || "" : (demoLog.scope ?? "");
  const body = isLive ? (extras.data?.body ?? log.body) : log.body;

  return (
    <div className="log-detail" onClick={(event) => event.stopPropagation()}>
      <div>
        <h3 className="detail-block-title">{t("logs.body")}</h3>
        <pre className="detail-code">{body}</pre>
        {isLive && extras.isPending && <p className="help section-card-gap">{t("logs.detailsLoading")}</p>}
        {isLive && extras.isError && <p className="field-error section-card-gap">{t("logs.detailsError")}</p>}
        {Object.keys(attributes).length > 0 && (
          <>
            <h3 className="detail-block-title" style={{ marginTop: 12 }}>
              {t("logs.attributes")}
            </h3>
            <dl className="kv-list">
              {Object.entries(attributes).map(([key, value]) => (
                <div key={key} style={{ display: "contents" }}>
                  <dt>{key}</dt>
                  <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {(log.trace_id || spanId || scope) && (
          <>
            <h3 className="detail-block-title" style={{ marginTop: 12 }}>
              {t("logs.detail")}
            </h3>
            <dl className="kv-list">
              {log.trace_id && (
                <>
                  <dt>{t("logs.traceId")}</dt>
                  <dd>{log.trace_id}</dd>
                </>
              )}
              {spanId && (
                <>
                  <dt>{t("logs.spanId")}</dt>
                  <dd>{spanId}</dd>
                </>
              )}
              {scope && (
                <>
                  <dt>{t("logs.scope")}</dt>
                  <dd>{scope}</dd>
                </>
              )}
            </dl>
          </>
        )}
      </div>
      <div>
        <h3 className="detail-block-title">{t("logs.resource")}</h3>
        {Object.keys(resource).length > 0 ? (
          <dl className="kv-list">
            {Object.entries(resource).map(([key, value]) => (
              <div key={key} style={{ display: "contents" }}>
                <dt>{key}</dt>
                <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="help">{t("common.noData")}</p>
        )}
        <div className="detail-actions" style={{ marginTop: 14 }}>
          {log.trace_id && (
            <Link to="/traces/$traceId" params={{ traceId: log.trace_id }} className="btn sm primary">
              <Scan size={13} aria-hidden="true" />
              {t("logs.openTrace")}
            </Link>
          )}
          {log.trace_id && (
            <button
              className="btn sm"
              type="button"
              onClick={() =>
                void copyText(log.trace_id).then((ok) =>
                  toast(ok ? t("common.copied") : t("common.copyFailed")),
                )
              }
            >
              <Copy size={13} aria-hidden="true" />
              {t("common.copy")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function LogsPage({
  search,
  onSearch,
}: {
  search: LogsSearch;
  onSearch: (next: LogsSearch, replace?: boolean) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { isLive } = useSession();
  const { range } = useTimeRange();

  const [queryText, setQueryText] = useState(search.q ?? "");
  const [sort, setSort] = useState<"newest" | "oldest">(search.sort ?? "newest");
  const [syncedSearch, setSyncedSearch] = useState<LogsSearch>(search);
  const [logs, setLogs] = useState<LogRow[]>(() => (isLive ? [] : filterDemoLogs(demoLogs, search.q ?? "")));
  const [distribution, setDistribution] = useState<LogDistributionBucket[] | null>(
    isLive ? null : demoLogDistribution,
  );
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [hasRun, setHasRun] = useState(!isLive);
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [savedSearches, setSavedSearches] = useState<string[]>(loadSavedSearches);
  const [savedOpen, setSavedOpen] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestedQuery = useRef<string | null>(null);

  if (search.q !== syncedSearch.q || search.sort !== syncedSearch.sort) {
    const previous = syncedSearch;
    setSyncedSearch(search);
    if (search.q !== previous.q) {
      const nextQuery = search.q ?? "";
      setQueryText(nextQuery);
      if (!isLive) {
        setLogs(filterDemoLogs(demoLogs, nextQuery));
        setHasRun(true);
      }
    }
    if (search.sort !== previous.sort) setSort(search.sort ?? "newest");
  }

  useSetShellMeta({ section: "logs", title: t("nav.logs") });

  const filter = useMemo(() => parseLogFilter(queryText), [queryText]);
  const axis = useMemo(() => axisLabels(range), [range]);

  const runSearch = useCallback(
    async (source: string) => {
      controllerRef.current?.abort();
      const abort = new AbortController();
      controllerRef.current = abort;
      const normalized = source.trim();
      setRunning(true);
      setError("");
      setProblems([]);
      if (!isLive) {
        setLogs(filterDemoLogs(demoLogs, source));
        setDistribution(demoLogDistribution);
        setHasRun(true);
        lastRequestedQuery.current = normalized;
        setRunning(false);
        onSearch({ q: normalized || undefined, sort }, true);
        return;
      }
      try {
        const response = await runLogsSearch(source, range, abort.signal);
        if (abort.signal.aborted) return;
        lastRequestedQuery.current = normalized;
        setHasRun(true);
        if (response.search.status === "invalid") {
          setProblems(response.search.problems ?? []);
          setLogs([]);
        } else {
          setLogs(frameToLogs(response.search.frame));
          if (response.search.status === "error") setError(response.search.error ?? t("explore.queryError"));
        }
        setDistribution(response.volume ? distributionFromVolume(response.volume.frame) : null);
        onSearch({ q: normalized || undefined, sort }, true);
      } catch (cause) {
        if (abort.signal.aborted) return;
        lastRequestedQuery.current = normalized;
        if (cause instanceof ApiError && cause.problems.length > 0) {
          setProblems(cause.problems);
        } else {
          setError(errorMessage(cause, t("common.errorTitle")));
        }
        setHasRun(true);
      } finally {
        if (controllerRef.current === abort) setRunning(false);
      }
    },
    [isLive, onSearch, range, sort, t],
  );

  useEffect(() => () => controllerRef.current?.abort(), []);

  const urlQuery = search.q ?? "";
  useEffect(() => {
    if (!isLive || lastRequestedQuery.current === urlQuery) return;
    void runSearch(urlQuery);
  }, [isLive, runSearch, urlQuery]);

  useEffect(() => {
    const onRangeChange = () => {
      if (isLive) void runSearch(queryText);
    };
    window.addEventListener(timeRangeChangeEvent, onRangeChange);
    return () => window.removeEventListener(timeRangeChangeEvent, onRangeChange);
  }, [isLive, queryText, runSearch]);

  const sortedLogs = useMemo(() => {
    const next = [...logs];
    next.sort((a, b) => {
      const aTime = typeof a.time === "number" ? a.time : Date.parse(String(a.time));
      const bTime = typeof b.time === "number" ? b.time : Date.parse(String(b.time));
      return sort === "newest" ? bTime - aTime : aTime - bTime;
    });
    return next;
  }, [logs, sort]);

  const rowKey = (log: LogRow, index: number) => `${String(log.time)}-${log.service}-${index}`;

  const toggleRow = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const removeFilter = (kind: LogFilterKind) => {
    const next = removeLogFilter(queryText, kind);
    if (next === queryText) return;
    setQueryText(next);
    void runSearch(next);
  };

  const saveSearch = () => {
    setSavedSearches((current) => addSavedSearch(current, queryText));
    toast(t("logs.saved"));
  };

  const applySavedSearch = (value: string) => {
    setQueryText(value);
    setSavedOpen(false);
    void runSearch(value);
    toast(t("logs.savedSearchApplied"));
  };

  const deleteSavedSearch = (value: string) => {
    setSavedSearches((current) => removeSavedSearch(current, value));
  };

  const openPatternInExplore = () => {
    const filter = queryText
      .trim()
      .replace(/^logs\b/i, "")
      .replace(/^where\b/i, "")
      .trim();
    const query = `${filter ? `logs where ${filter}` : "logs"} | count() by body_template sort count limit 20`;
    void navigate({
      to: "/explore",
      search: { q: query, tab: "query", viz: "log_patterns" } as never,
    });
  };

  const exportCsv = () => {
    downloadCsv(
      `pitot-logs-${Date.now()}.csv`,
      ["time", "severity", "service", "body", "trace_id"],
      sortedLogs.map((log) => [log.timeLabel, log.severity, log.service, log.body, log.trace_id]),
    );
    toast(t("explore.exported"));
  };

  const livePattern = useMemo(() => {
    if (!isLive) return demoLogPattern;
    const counts = new Map<string, number>();
    for (const log of sortedLogs) {
      if ((severityRank[log.severity.toLowerCase()] ?? 0) < 4) continue;
      const template = log.body.replace(/\d+/g, "N").slice(0, 56);
      counts.set(template, (counts.get(template) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] < 2) return null;
    return {
      count: top[1],
      title: t("logs.pattern"),
      text: t("logs.patternSummary", { count: top[1], pattern: top[0] }),
    };
  }, [isLive, sortedLogs, t]);

  const totalRows = sortedLogs.length;

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.logs")}</span>
            <span>/</span>
            <span className="mono">
              {filter.service ? `service:${filter.service}` : t("logs.allServices")}
            </span>
          </>
        }
        title={t("logs.title")}
        description={t("logs.description")}
        actions={
          <>
            <Popover
              open={savedOpen}
              onOpenChange={setSavedOpen}
              label={t("logs.savedSearches")}
              trigger={(props) => (
                <button className="btn" type="button" {...props}>
                  <BookmarkSimple size={14} aria-hidden="true" />
                  {t("logs.savedSearches")}
                  {savedSearches.length > 0 && <span className="badge outline">{savedSearches.length}</span>}
                </button>
              )}
            >
              {(close) => (
                <>
                  <p className="popover-title">{t("logs.savedSearches")}</p>
                  {savedSearches.length === 0 ? (
                    <p className="help" style={{ margin: 0, padding: "4px 6px" }}>
                      {t("logs.savedSearchesEmpty")}
                    </p>
                  ) : (
                    <div className="saved-search-list">
                      {savedSearches.map((value) => {
                        const label = value || t("logs.allLogs");
                        return (
                          <div className="saved-search-row" key={value || "__all__"}>
                            <button
                              className="menu-row menu-button saved-search-apply"
                              type="button"
                              onClick={() => {
                                close();
                                applySavedSearch(value);
                              }}
                            >
                              <span className="mono truncate">{label}</span>
                            </button>
                            <button
                              className="icon-btn"
                              type="button"
                              aria-label={`${t("logs.deleteSavedSearch")}: ${label}`}
                              onClick={() => deleteSavedSearch(value)}
                            >
                              <Trash size={13} aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </Popover>
            <button className="btn" type="button" onClick={saveSearch}>
              <FloppyDisk size={14} aria-hidden="true" />
              {t("logs.save")}
            </button>
            <button className="btn" type="button" onClick={exportCsv} disabled={sortedLogs.length === 0}>
              <DownloadSimple size={14} aria-hidden="true" />
              {t("logs.export")}
            </button>
          </>
        }
      />

      <InvestigationBar
        trail={[
          isLive
            ? { label: t("nav.dashboards"), to: "/dashboards" }
            : { label: "Checkout Overview", to: `/dashboards/${DEMO_DASHBOARD_ID}` },
          { label: t("nav.logs") },
        ]}
        carried={[
          ...(isLive ? [] : [`$namespace=shop`]),
          filter.service ? `service:${filter.service}` : isLive ? "service:any" : "$service=checkout",
          filter.severity ? `severity${filter.severityOp ?? ">="}${filter.severity}` : "severity:any",
          range,
        ]}
        onClear={() => {
          setQueryText("");
          void runSearch("");
        }}
      />

      <div className="logs-searchbar" role="search">
        <label className="logs-search-input">
          <span className="prompt">›</span>
          <input
            type="search"
            value={queryText}
            placeholder={t("logs.placeholder")}
            aria-label={t("logs.placeholder")}
            onChange={(event) => setQueryText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void runSearch(queryText);
              }
            }}
            style={{
              border: 0,
              background: "transparent",
              outline: 0,
              flex: 1,
              minWidth: 0,
              font: "inherit",
              color: "inherit",
            }}
          />
        </label>
        {filter.service && (
          <span className="chip active">
            <span>{t("logs.service")}</span>
            <span className="mono">:{filter.service}</span>
            {filter.canRemove && (
              <button
                className="chip-remove"
                type="button"
                aria-label={t("a11y.removeServiceFilter")}
                onClick={() => removeFilter("service")}
              >
                ×
              </button>
            )}
          </span>
        )}
        {filter.severity && (
          <span className="chip active">
            <span>{t("logs.severity")}</span>
            <span className="mono">
              {filter.severityOp ?? ">="} {filter.severity}
            </span>
            {filter.canRemove && (
              <button
                className="chip-remove"
                type="button"
                aria-label={t("a11y.removeSeverityFilter")}
                onClick={() => removeFilter("severity")}
              >
                ×
              </button>
            )}
          </span>
        )}
        {filter.traceId && (
          <span className="chip active">
            <span>trace_id</span>
            <span className="mono">{shortId(filter.traceId, 8, 4)}</span>
            {filter.canRemove && (
              <button
                className="chip-remove"
                type="button"
                aria-label={t("a11y.removeTraceFilter")}
                onClick={() => removeFilter("traceId")}
              >
                ×
              </button>
            )}
          </span>
        )}
        {filter.errorsOnly && (
          <span className="chip active">
            <span>{t("logs.errorsOnly")}</span>
            {filter.canRemove && (
              <button
                className="chip-remove"
                type="button"
                aria-label={t("a11y.removeErrorsFilter")}
                onClick={() => removeFilter("errorsOnly")}
              >
                ×
              </button>
            )}
          </span>
        )}
        <button
          className="btn primary"
          type="button"
          onClick={() => void runSearch(queryText)}
          disabled={running}
        >
          <Play size={13} aria-hidden="true" />
          {running ? t("explore.running") : t("logs.run")}
        </button>
      </div>

      {error && (
        <Notice tone="danger" role="alert" className="section-card-gap">
          {error}
        </Notice>
      )}
      {problems.length > 0 && (
        <Notice tone="danger" role="alert" className="section-card-gap">
          {problems.map((problem) => (
            <span key={problem.path} style={{ display: "block" }}>
              <strong className="mono">{problem.path}</strong>: {problem.message}
            </span>
          ))}
        </Notice>
      )}

      <section className="card distribution-card" aria-labelledby="log-volume-title">
        <div className="distribution-head">
          <div className="distribution-title" id="log-volume-title">
            {t("logs.volume")}
          </div>
          <div className="toolbar-inline">
            <div className="legend">
              <span className="legend-item">
                <span className="legend-dot" style={{ background: "var(--chart-1)" }} />
                {t("logs.legendInfo")}
              </span>
              <span className="legend-item">
                <span className="legend-dot" style={{ background: "var(--chart-2)" }} />
                {t("logs.legendWarn")}
              </span>
              <span className="legend-item">
                <span className="legend-dot" style={{ background: "var(--chart-5)" }} />
                {t("logs.legendError")}
              </span>
            </div>
            <Link to="/traces" className="btn sm">
              <Scan size={13} aria-hidden="true" />
              {t("logs.viewTraces")}
            </Link>
          </div>
        </div>
        {distribution && distribution.length > 0 ? (
          <DistributionChart buckets={distribution} />
        ) : (
          <div className="panel-empty" style={{ minHeight: 72 }}>
            {t("common.noData")}
          </div>
        )}
        <div className="dist-axis">
          {axis.map((label, index) => (
            <span key={`${label}-${index}`}>{label}</span>
          ))}
        </div>
      </section>

      {livePattern && (
        <div className="pattern-card" role="note">
          <div className="pattern-main">
            <span className="pattern-count">{livePattern.count}×</span>
            <div>
              <div className="pattern-title">{livePattern.title}</div>
              <div className="pattern-desc">{livePattern.text}</div>
            </div>
          </div>
          <button
            className="btn sm"
            type="button"
            title={t("logs.patternOpenQuery")}
            onClick={openPatternInExplore}
          >
            {t("common.open")}
          </button>
        </div>
      )}

      <section className="card table-card" aria-label={t("a11y.logResults")}>
        <div className="results-toolbar">
          <div className="toolbar-inline">
            <strong className="card-title">{t("logs.count", { count: totalRows })}</strong>
            <span className="section-hint">{t("logs.expandHint")}</span>
          </div>
          <div className="toolbar-inline">
            <select
              className="select-inline"
              style={{ width: 122 }}
              aria-label={t("a11y.sortOrder")}
              value={sort}
              onChange={(event) => {
                const next = event.target.value as "newest" | "oldest";
                setSort(next);
                onSearch({ q: queryText.trim() || undefined, sort: next }, true);
              }}
            >
              <option value="newest">{t("logs.newest")}</option>
              <option value="oldest">{t("logs.oldest")}</option>
            </select>
          </div>
        </div>
        {hasRun && !running && sortedLogs.length === 0 ? (
          <EmptyState title={t("logs.noLogs")} message={t("logs.noLogsHint")} />
        ) : (
          <div className="result-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>{t("logs.time")}</th>
                  <th style={{ width: 86 }}>{t("logs.severityCol")}</th>
                  <th style={{ width: 110 }}>{t("logs.serviceCol")}</th>
                  <th>{t("logs.messageCol")}</th>
                  <th style={{ width: 136 }}>{t("logs.traceCol")}</th>
                </tr>
              </thead>
              <tbody>
                {sortedLogs.map((log, index) => {
                  const key = rowKey(log, index);
                  const isExpanded = expanded.has(key);
                  return (
                    <LogRowPair key={key} log={log} expanded={isExpanded} onToggle={() => toggleRow(key)} />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function LogRowPair({ log, expanded, onToggle }: { log: LogRow; expanded: boolean; onToggle: () => void }) {
  return (
    <>
      <tr
        className="clickable"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle();
          }
        }}
      >
        <td className="mono nowrap">{log.timeLabel}</td>
        <td>
          <span className={`badge ${severityBadgeClass(log.severity)}`}>{log.severity}</span>
        </td>
        <td>{log.service}</td>
        <td>
          <div className="log-message" title={log.body}>
            {log.body}
          </div>
        </td>
        <td>
          {log.trace_id ? (
            <Link
              to="/traces/$traceId"
              params={{ traceId: log.trace_id }}
              className="mono"
              style={{ color: "var(--accent)" }}
              onClick={(event) => event.stopPropagation()}
            >
              {shortId(log.trace_id, 8, 4)}
            </Link>
          ) : (
            <span className="mono muted">—</span>
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="log-detail-row">
          <td colSpan={5}>
            <LogDetails log={log} />
          </td>
        </tr>
      )}
    </>
  );
}
