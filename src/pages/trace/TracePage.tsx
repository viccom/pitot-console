import {
  ArrowLeft,
  CaretDown,
  CaretRight,
  Compass,
  Copy,
  List,
  MagnifyingGlass,
  Path as PathIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, errorMessage } from "@/api/client";
import { getSpanExtras, getTrace } from "@/api/traces";
import type { SpanExtras, TraceSpan } from "@/api/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { InvestigationBar } from "@/components/InvestigationBar";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/ToastProvider";
import { DEMO_DASHBOARD_ID, DEMO_TRACE_ID, demoSpanExtras, demoTrace } from "@/data/demo";
import { copyText } from "@/lib/clipboard";
import { cx } from "@/lib/cx";
import { formatDuration, formatTime, shortId } from "@/lib/format";
import { rangeWindow } from "@/lib/time";
import {
  buildFlameModel,
  buildTraceModel,
  criticalPathNodes,
  filterTraceNodes,
  spanMatchesFind,
  visibleNodes,
  type TraceKeepFilter,
  type TraceNode,
} from "@/lib/trace";
import { useSession } from "@/session/SessionProvider";
import { useTimeRange, type TimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

export type TracesSearch = { q?: string; range?: TimeRange };

function severityBadge(severity: string): string {
  const value = severity.toUpperCase();
  if (value === "ERROR" || value === "FATAL") return "danger";
  if (value === "WARN" || value === "WARNING") return "warning";
  if (value === "INFO") return "info";
  return "";
}

export function TracesIndexPage({ search }: { search: TracesSearch }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLive } = useSession();
  const [traceId, setTraceId] = useState("");
  useSetShellMeta({ section: "traces", title: t("nav.traces") });

  const openTrace = (event: FormEvent) => {
    event.preventDefault();
    let id = traceId.trim();
    const fromUrl = /\/traces\/([^/?#]+)/.exec(id)?.[1];
    if (fromUrl) id = fromUrl;
    if (!id) return;
    void navigate({ to: "/traces/$traceId", params: { traceId: id } });
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.traces")}</span>
            <span>/</span>
            <span>{t("trace.lookupTitle")}</span>
          </>
        }
        title={t("nav.traces")}
        description={t("trace.lookupBody")}
        actions={
          <button className="btn" type="button" onClick={() => void navigate({ to: "/explore" })}>
            <Compass size={14} aria-hidden="true" />
            {t("nav.explore")}
          </button>
        }
      />

      {search.q && (
        <Notice tone="info" className="section-card-gap">
          <div className="toolbar-inline">
            <span>
              <strong>{t("explore.title")}</strong>: <span className="mono">{search.q}</span>
            </span>
            <button
              className="btn sm"
              type="button"
              style={{ marginLeft: "auto" }}
              onClick={() => void navigate({ to: "/explore", search: { q: search.q } as never })}
            >
              {t("common.openInExplore")}
            </button>
          </div>
        </Notice>
      )}

      <div className="card trace-lookup-card section-card-gap">
        <div className="trace-lookup-body">
          <div>
            <h2 className="card-title">{t("trace.lookupTitle")}</h2>
            <p className="card-subtitle">{t("trace.lookupBody")}</p>
          </div>
          <form className="trace-lookup-form" onSubmit={openTrace}>
            <input
              className="input"
              type="search"
              value={traceId}
              onChange={(event) => setTraceId(event.target.value)}
              placeholder={t("trace.lookupPlaceholder")}
              aria-label={t("trace.traceId")}
            />
            <button className="btn primary" type="submit" disabled={!traceId.trim()}>
              <PathIcon size={14} aria-hidden="true" />
              {t("trace.open")}
            </button>
          </form>
          {!isLive && (
            <>
              <Notice tone="info">{t("trace.sampleHint")}</Notice>
              <div className="trace-sample-list">
                <Link to="/traces/$traceId" params={{ traceId: DEMO_TRACE_ID }} className="trace-sample-row">
                  <div>
                    <div className="trace-sample-name">GET /checkout</div>
                    <div className="section-hint">{t("trace.sampleMeta")}</div>
                  </div>
                  <span className="badge danger">
                    <span className="badge-dot" />
                    {t("trace.error")}
                  </span>
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function spanColorClass(serviceIndex: number): string {
  const mod = serviceIndex % 4;
  return mod === 0 ? "" : `c${mod + 1}`;
}

function previewExtrasFor(span: TraceSpan): SpanExtras {
  return (
    demoSpanExtras[span.span_id] ?? {
      attributes: {
        "span.kind": span.kind,
        status: span.status,
        ...(span.status_message ? { "status.message": span.status_message } : {}),
      },
      resource: { "service.name": span.service },
      events: [],
      scope: "pitot",
    }
  );
}

export function TraceDetailPage({ traceId }: { traceId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { isLive } = useSession();
  const { range } = useTimeRange();
  const timeWindow = useMemo(() => rangeWindow(range), [range]);

  const traceQuery = useQuery({
    queryKey: ["trace", traceId, timeWindow.from, timeWindow.to],
    queryFn: ({ signal }) =>
      getTrace(traceId, { from: timeWindow.from, to: timeWindow.to, limit: 500 }, signal),
    enabled: isLive,
    retry: false,
  });

  const result = isLive ? traceQuery.data : traceId === DEMO_TRACE_ID ? demoTrace : null;
  const data = result?.data ?? null;
  const model = useMemo(() => buildTraceModel(data?.spans ?? []), [data?.spans]);
  const flame = useMemo(() => buildFlameModel(data?.spans ?? []), [data?.spans]);
  const critical = useMemo(() => criticalPathNodes(model), [model]);

  const [view, setView] = useState<"waterfall" | "flame" | "critical">("waterfall");
  const [find, setFind] = useState("");
  const [keep, setKeep] = useState<TraceKeepFilter[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  const rootSpan = model.root?.span ?? null;
  useSetShellMeta({
    section: "traces",
    title: rootSpan ? `${rootSpan.operation} · ${shortId(traceId, 6, 4)}` : t("trace.title"),
  });

  const errorSpanId = useMemo(
    () => data?.spans.find((span) => /error/i.test(span.status))?.span_id ?? null,
    [data?.spans],
  );
  const effectiveSelectedSpanId = selectedSpanId ?? errorSpanId ?? model.root?.span.span_id ?? null;
  const selectedNode = effectiveSelectedSpanId ? model.byId.get(effectiveSelectedSpanId) : model.root;
  const selectedSpan = selectedNode?.span ?? null;

  const extrasQuery = useQuery({
    queryKey: ["span-extras", data?.trace_id, selectedSpan?.span_id],
    queryFn: ({ signal }) => getSpanExtras(data!.trace_id, selectedSpan!, signal),
    enabled: isLive && Boolean(data && selectedSpan),
    staleTime: Infinity,
    retry: false,
  });
  const selectedExtras = selectedSpan
    ? isLive
      ? (extrasQuery.data ?? null)
      : previewExtrasFor(selectedSpan)
    : null;

  const services = useMemo(
    () => [...new Set((data?.spans ?? []).map((span) => span.service))],
    [data?.spans],
  );
  const collapsedVisible = useMemo(() => visibleNodes(model, collapsed), [model, collapsed]);
  const filteredVisible = useMemo(() => filterTraceNodes(collapsedVisible, keep), [collapsedVisible, keep]);
  const hiddenCount = collapsedVisible.length - filteredVisible.length;
  const matchCount = find.trim()
    ? filteredVisible.filter((node) => spanMatchesFind(node.span, find)).length
    : 0;
  const errorCount = data?.spans.filter((span) => /error/i.test(span.status)).length ?? 0;

  const toggleKeep = (filter: TraceKeepFilter) => {
    setKeep((current) =>
      current.includes(filter) ? current.filter((item) => item !== filter) : [...current, filter],
    );
  };

  const copyTraceId = async () => {
    const copied = await copyText(traceId);
    toast(copied ? t("trace.copyDone") : t("common.copyFailed"));
  };

  const openLogs = () => {
    void navigate({ to: "/logs", search: { q: `trace_id:${traceId}` } as never });
  };

  const openExplore = () => {
    void navigate({ to: "/explore", search: { q: `spans where trace_id = "${traceId}"` } as never });
  };

  if (isLive && traceQuery.isPending) return <LoadingState label={t("common.loading")} />;
  if (isLive && traceQuery.isError) {
    const notFound = traceQuery.error instanceof ApiError && traceQuery.error.status === 404;
    return (
      <ErrorState
        title={notFound ? t("trace.notFound") : undefined}
        message={notFound ? t("trace.notFoundBody") : errorMessage(traceQuery.error, t("common.errorTitle"))}
        onRetry={notFound ? undefined : () => void traceQuery.refetch()}
        action={
          <Link to="/traces" className="btn">
            {t("trace.back")}
          </Link>
        }
      />
    );
  }
  if (!data || !model.root || !rootSpan) {
    return (
      <EmptyState
        title={t("trace.notFound")}
        message={t("trace.notFoundBody")}
        action={
          <Link to="/traces/$traceId" params={{ traceId: DEMO_TRACE_ID }} className="btn">
            {t("trace.sample")}
          </Link>
        }
      />
    );
  }

  const rulerTicks = Array.from({ length: 5 }, (_, index) => formatDuration((model.totalMs * index) / 4));

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.traces")}</span>
            <span>/</span>
            <span className="mono">{shortId(traceId, 8, 4)}</span>
          </>
        }
        title={rootSpan.operation}
        titleClassName="mono"
        badges={
          <>
            <span className={`badge ${data.has_error ? "danger" : "success"}`}>
              <span className="badge-dot" />
              {data.has_error ? t("trace.error") : t("trace.statusOk")}
            </span>
            <span className="badge outline">{t("trace.spanCount", { count: data.span_count })}</span>
          </>
        }
        description={data.services.join(" → ")}
        actions={
          <>
            <button className="btn" type="button" onClick={() => void navigate({ to: "/traces" })}>
              <ArrowLeft size={14} aria-hidden="true" />
              {t("trace.back")}
            </button>
            <button className="btn" type="button" onClick={() => void copyTraceId()}>
              <Copy size={14} aria-hidden="true" />
              {t("trace.copyId")}
            </button>
            <button className="btn primary" type="button" onClick={openExplore}>
              <Compass size={14} aria-hidden="true" />
              {t("trace.openExplore")}
            </button>
          </>
        }
      />

      <InvestigationBar
        trail={[
          isLive
            ? { label: t("nav.traces"), to: "/traces" }
            : { label: "Checkout Overview", to: `/dashboards/${DEMO_DASHBOARD_ID}` },
          { label: t("nav.logs"), to: "/logs" },
          { label: `Trace ${shortId(traceId, 6, 4)}` },
        ]}
        carried={[`trace_id=${shortId(traceId, 8, 4)}`, `service=${rootSpan.service}`, range]}
        onClear={() => {
          setKeep([]);
          setFind("");
        }}
      />

      <div className="context-bar" aria-label={t("a11y.traceSummary")}>
        <span className="mono" style={{ fontSize: 11.5 }}>
          {traceId}
        </span>
        <button
          className="icon-btn"
          type="button"
          aria-label={t("trace.copyId")}
          onClick={() => void copyTraceId()}
        >
          <Copy size={14} />
        </button>
        <span className="divider" />
        <div className="trace-stat">
          <span>{t("trace.duration")}</span>
          <strong>{formatDuration(data.duration_ms)}</strong>
        </div>
        <div className="trace-stat">
          <span>{t("trace.spans")}</span>
          <strong>{data.span_count}</strong>
        </div>
        <div className="trace-stat">
          <span>{t("trace.errors")}</span>
          <strong style={{ color: errorCount > 0 ? "var(--danger)" : "var(--success)" }}>{errorCount}</strong>
        </div>
        <div className="trace-stat">
          <span>{t("trace.service")}</span>
          <strong>{data.service_count}</strong>
        </div>
        <span className="badge warning" style={{ marginLeft: "auto" }}>
          {t("trace.criticalBadge")}
        </span>
        {data.has_error && <span className="badge danger">{t("trace.errorBadge")}</span>}
      </div>

      {data.truncated && (
        <Notice tone="warning" className="section-card-gap">
          {t("trace.loadedSpans", { loaded: data.spans.length, total: data.span_count })}
        </Notice>
      )}

      <div className="trace-layout">
        <section className="card trace-main-card" aria-label={t("a11y.traceVisualization")}>
          <div style={{ padding: "0 12px" }}>
            <div className="tabs" role="tablist" aria-label={t("a11y.traceView")}>
              {(["waterfall", "flame", "critical"] as const).map((item) => (
                <button
                  key={item}
                  className={`tab${view === item ? " active" : ""}`}
                  type="button"
                  role="tab"
                  aria-selected={view === item}
                  onClick={() => setView(item)}
                >
                  {t(`trace.${item}`)}
                </button>
              ))}
            </div>
          </div>

          {view === "waterfall" && (
            <>
              <div className="trace-toolbar" role="search">
                <label className="trace-find">
                  <MagnifyingGlass size={14} aria-hidden="true" />
                  <input
                    type="search"
                    value={find}
                    onChange={(event) => setFind(event.target.value)}
                    placeholder={t("trace.findPlaceholder")}
                    aria-label={t("trace.findPlaceholder")}
                  />
                </label>
                <span className="trace-filter-label">{t("trace.keep")}</span>
                {(
                  [
                    ["error", t("trace.filterError")],
                    ["payments", t("trace.filterPayments")],
                    ["slow", t("trace.filterSlow")],
                  ] as Array<[TraceKeepFilter, string]>
                ).map(([filter, label]) => (
                  <button
                    key={filter}
                    className="chip"
                    type="button"
                    aria-pressed={keep.includes(filter)}
                    onClick={() => toggleKeep(filter)}
                  >
                    {label}
                  </button>
                ))}
                <span className="trace-find-status" aria-live="polite">
                  {find.trim()
                    ? matchCount > 0
                      ? `${matchCount} ${t("trace.matches")}`
                      : t("trace.noMatches")
                    : ""}
                </span>
                <span className="toolbar-spacer" />
                <button className="btn sm" type="button" onClick={() => setCollapsed(new Set())}>
                  {t("trace.expandAll")}
                </button>
                <button
                  className="btn sm"
                  type="button"
                  onClick={() =>
                    setCollapsed(
                      new Set(
                        model.flat
                          .filter((node) => node.children.length > 0)
                          .map((node) => node.span.span_id),
                      ),
                    )
                  }
                >
                  {t("trace.collapseAll")}
                </button>
              </div>

              {hiddenCount > 0 && (
                <div className="trace-hidden-note">
                  <span aria-hidden="true">i</span>
                  <span>{t("trace.hiddenCount", { count: hiddenCount })}</span>
                  <button className="btn sm" type="button" onClick={() => setKeep([])}>
                    {t("trace.showAll")}
                  </button>
                </div>
              )}

              <div className="waterfall">
                <div className="waterfall-inner">
                  <div className="wf-head">
                    <div>
                      <span>{t("trace.service")}</span>&nbsp;/&nbsp;<span>{t("trace.span")}</span>
                    </div>
                    <div className="wf-ruler">
                      {rulerTicks.map((tick) => (
                        <span key={tick}>{tick}</span>
                      ))}
                    </div>
                  </div>
                  {filteredVisible.length === 0 ? (
                    <EmptyState title={t("trace.noMatches")} message={t("trace.criticalHint")} />
                  ) : (
                    filteredVisible.map((node) => (
                      <WaterfallRow
                        key={node.span.span_id}
                        node={node}
                        modelStart={model.startMs}
                        modelTotal={model.totalMs}
                        services={services}
                        critical={model.criticalIds.has(node.span.span_id)}
                        selected={effectiveSelectedSpanId === node.span.span_id}
                        find={find}
                        collapsed={collapsed.has(node.span.span_id)}
                        onToggleCollapse={() =>
                          setCollapsed((current) => {
                            const next = new Set(current);
                            if (next.has(node.span.span_id)) next.delete(node.span.span_id);
                            else next.add(node.span.span_id);
                            return next;
                          })
                        }
                        onSelect={() => setSelectedSpanId(node.span.span_id)}
                      />
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {view === "flame" && (
            <div className="flame-wrap">
              <Notice tone="info" className="section-card-gap">
                {t("trace.flameHint")}
              </Notice>
              <div className="flame-legend">
                {services.map((service, index) => (
                  <span className="flame-legend-item" key={service}>
                    <span
                      className="flame-legend-dot"
                      style={{ background: `var(--chart-${(index % 8) + 1})` }}
                    />
                    {service}
                  </span>
                ))}
              </div>
              <div className="flame-lanes">
                {Array.from({ length: flame.laneCount }, (_, lane) => (
                  <div className="flame-lane" key={lane}>
                    {flame.frames
                      .filter((frame) => frame.lane === lane)
                      .map((frame) => {
                        const serviceIndex = services.indexOf(frame.span.service);
                        const error = /error/i.test(frame.span.status);
                        const background = error ? "var(--danger)" : `var(--chart-${(serviceIndex % 8) + 1})`;
                        const label = `${frame.span.operation} · ${formatDuration(frame.span.duration_ms)}`;
                        return (
                          <button
                            key={frame.span.span_id}
                            className="flame-block"
                            type="button"
                            style={{
                              left: `${frame.left}%`,
                              width: `${Math.max(frame.width, 0.6)}%`,
                              background,
                            }}
                            title={`${label} · ${frame.span.service}`}
                            aria-label={label}
                            onClick={() => setSelectedSpanId(frame.span.span_id)}
                          >
                            {frame.width > 6 ? frame.span.operation : ""}
                          </button>
                        );
                      })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {view === "critical" && (
            <div className="critical-list">
              <Notice tone="info" className="section-card-gap">
                {t("trace.criticalHint")}
              </Notice>
              {critical.map((node) => (
                <button
                  key={node.span.span_id}
                  type="button"
                  className="critical-row"
                  style={{
                    width: "100%",
                    borderLeft: 0,
                    borderRight: 0,
                    borderTop: 0,
                    background: "transparent",
                    textAlign: "left",
                  }}
                  onClick={() => setSelectedSpanId(node.span.span_id)}
                >
                  <span className="critical-name">{node.span.operation}</span>
                  <div>
                    <div
                      className="critical-bar"
                      style={{ width: `${Math.max(3, (node.span.duration_ms / data.duration_ms) * 100)}%` }}
                    />
                  </div>
                  <span className="critical-duration">{formatDuration(node.span.duration_ms)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <aside className="card span-detail" aria-label={t("trace.selectedSpan")}>
          {selectedSpan ? (
            <>
              <div className="span-detail-header">
                <div className="eyebrow" style={{ marginBottom: 5 }}>
                  {t("trace.spanDetail")}
                </div>
                <h2 className="span-detail-name">{selectedSpan.operation}</h2>
                <div className="span-detail-meta">
                  <span className="badge outline">{selectedSpan.service}</span>
                  <span className={`badge ${/error/i.test(selectedSpan.status) ? "danger" : "success"}`}>
                    {/error/i.test(selectedSpan.status) ? t("trace.statusError") : t("trace.statusOk")}
                  </span>
                  <span className="badge">{formatDuration(selectedSpan.duration_ms)}</span>
                </div>
              </div>
              <div className="span-detail-body">
                <div className="span-section">
                  <h3 className="span-section-title">{t("trace.metadata")}</h3>
                  <dl className="kv-list">
                    <dt>{t("trace.traceId")}</dt>
                    <dd title={traceId}>{shortId(traceId, 8, 4)}</dd>
                    <dt>{t("trace.spanId")}</dt>
                    <dd>{selectedSpan.span_id}</dd>
                    <dt>{t("trace.parentSpan")}</dt>
                    <dd>{selectedSpan.parent_span_id ?? "—"}</dd>
                    <dt>{t("trace.started")}</dt>
                    <dd>{formatTime(selectedSpan.start, true)}</dd>
                  </dl>
                </div>
                <div className="span-section">
                  <h3 className="span-section-title">{t("trace.attributes")}</h3>
                  {isLive && extrasQuery.isPending ? (
                    <p className="span-attrs-loading">{t("trace.attributesLoading")}</p>
                  ) : isLive && extrasQuery.isError ? (
                    <p className="field-error">{errorMessage(extrasQuery.error, t("common.errorTitle"))}</p>
                  ) : selectedExtras && Object.keys(selectedExtras.attributes).length > 0 ? (
                    <dl className="kv-list">
                      {Object.entries(selectedExtras.attributes).map(([key, value]) => (
                        <div key={key} style={{ display: "contents" }}>
                          <dt>{key}</dt>
                          <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="help">{t("trace.noAttributes")}</p>
                  )}
                </div>
                {selectedExtras && selectedExtras.events.length > 0 && (
                  <div className="span-section">
                    <h3 className="span-section-title">{t("trace.events")}</h3>
                    {selectedExtras.events.map((event, index) => (
                      <div className="event-item" key={`${event.name}-${index}`}>
                        <span className="event-time">{formatDuration(event.offset_ns / 1_000_000)}</span>
                        <span>{event.name}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="span-section detail-actions">
                  <button className="btn sm primary" type="button" onClick={openLogs}>
                    <List size={13} aria-hidden="true" />
                    {t("trace.openLogs")}
                  </button>
                  <button className="btn sm" type="button" onClick={openExplore}>
                    <Compass size={13} aria-hidden="true" />
                    {t("trace.openExplore")}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="panel-empty">{t("common.noData")}</div>
          )}
        </aside>

        <section className="card trace-correlated-card" aria-label={t("trace.correlatedLogs")}>
          <div className="card-header">
            <div>
              <h2 className="card-title">{t("trace.correlatedLogs")}</h2>
              <p className="card-subtitle">{t("trace.correlatedSub")}</p>
            </div>
            <button className="btn sm" type="button" onClick={openLogs}>
              <List size={13} aria-hidden="true" />
              {t("trace.correlatedAction")}
            </button>
          </div>
          {data.logs.length === 0 ? (
            <div className="panel-empty">{t("common.noData")}</div>
          ) : (
            <div className="result-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>{t("logs.time")}</th>
                    <th style={{ width: 86 }}>{t("logs.severityCol")}</th>
                    <th style={{ width: 110 }}>{t("logs.serviceCol")}</th>
                    <th>{t("logs.messageCol")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.logs.map((log, index) => (
                    <tr key={`${log.time}-${index}`}>
                      <td className="mono nowrap">{formatTime(log.time, true)}</td>
                      <td>
                        <span className={`badge ${severityBadge(log.severity)}`}>{log.severity}</span>
                      </td>
                      <td>{log.service}</td>
                      <td>
                        <div className="log-message" title={log.body}>
                          {log.body}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function WaterfallRow({
  node,
  modelStart,
  modelTotal,
  services,
  critical,
  selected,
  find,
  collapsed,
  onToggleCollapse,
  onSelect,
}: {
  node: TraceNode;
  modelStart: number;
  modelTotal: number;
  services: string[];
  critical: boolean;
  selected: boolean;
  find: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const span = node.span;
  const error = /error/i.test(span.status);
  const match = find.trim() ? spanMatchesFind(span, find) : false;
  const left = ((node.startMs - modelStart) / modelTotal) * 100;
  const width = Math.max(0.6, (span.duration_ms / modelTotal) * 100);
  const serviceIndex = services.indexOf(span.service);
  return (
    <div
      className={cx("wf-row", selected && "selected", match && "find-match")}
      role="button"
      tabIndex={0}
      aria-selected={selected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="wf-name">
        {node.children.length > 0 ? (
          <button
            className="wf-chevron"
            type="button"
            aria-label={collapsed ? t("a11y.expandSpan") : t("a11y.collapseSpan")}
            aria-expanded={!collapsed}
            onClick={(event) => {
              event.stopPropagation();
              onToggleCollapse();
            }}
          >
            {collapsed ? <CaretRight size={12} /> : <CaretDown size={12} />}
          </button>
        ) : (
          <span className="wf-chevron-spacer" aria-hidden="true" />
        )}
        <span className="wf-indent" style={{ marginLeft: node.depth * 14 }}>
          {node.depth > 0 ? "└" : ""}
        </span>
        <span className="wf-service">{span.service}</span>
        <span className="wf-op" title={span.operation}>
          {span.operation}
        </span>
      </div>
      <div className="wf-timeline">
        <div
          className={cx(
            "wf-bar",
            critical && "critical",
            error && "error",
            !critical && !error && spanColorClass(serviceIndex),
          )}
          style={{ left: `${left}%`, width: `${width}%` }}
        />
      </div>
    </div>
  );
}
