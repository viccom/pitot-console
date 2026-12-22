import { ArrowLeft, Eye, Plus } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, errorMessage, type Problem } from "@/api/client";
import { createDashboard } from "@/api/dashboards";
import { parsePitotQL, runPanel } from "@/api/explore";
import type { Panel, PanelResult, Viz } from "@/api/types";
import { CodeEditor } from "@/components/CodeEditor";
import { EmptyState } from "@/components/DataState";
import { FrameTable } from "@/components/FrameTable";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/ToastProvider";
import { useSession } from "@/session/SessionProvider";
import { timeRanges, useTimeRange, type TimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

const querySources = ["spans", "logs", "metrics"] as const;
type QuerySource = (typeof querySources)[number];
type QueryMode = "query" | "sql";

const visualizations: Viz[] = ["bar", "timeseries", "table", "logs", "traces", "stat"];

function defaultTitle(query: string, fallback: string): string {
  const line = query.trim().split("\n")[0]?.trim() ?? "";
  if (!line) return fallback;
  return line.length > 56 ? `${line.slice(0, 55)}…` : line;
}

export function NewDashboardPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { isLive } = useSession();
  const { range: globalRange } = useTimeRange();

  useSetShellMeta({ section: "dashboards", title: t("dashboards.newTitle") });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [panelTitle, setPanelTitle] = useState("");
  const [mode, setMode] = useState<QueryMode>("query");
  const [source, setSource] = useState<QuerySource>("spans");
  const [queryText, setQueryText] = useState('spans where service = "checkout" | count() by service');
  const [sqlText, setSqlText] = useState(t("explore.sqlExample"));
  const [viz, setViz] = useState<Viz>("bar");
  const [range, setRange] = useState<TimeRange>(globalRange);
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<PanelResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState("");

  const buildPanel = async (): Promise<Panel> => {
    const fallbackTitle = t("dashboards.panelTitle");
    if (mode === "sql") {
      const sql = sqlText.trim();
      if (!sql) throw new Error(t("dashboards.queryRequired"));
      return {
        id: "panel",
        title: panelTitle.trim() || defaultTitle(sql, fallbackTitle),
        viz: "table",
        sql,
      };
    }
    const text = queryText.trim();
    if (!text) throw new Error(t("dashboards.queryRequired"));
    const parsed = await parsePitotQL({ text, viz, window: range });
    const compatibleViz = parsed.viz.compatible.some((item) => item.viz === viz)
      ? viz
      : (parsed.viz.compatible[0]?.viz ?? "table");
    return {
      id: "panel",
      title: panelTitle.trim() || defaultTitle(text, fallbackTitle),
      viz: compatibleViz,
      query: parsed.query,
      drill: parsed.query.from === "spans" ? "traces" : parsed.query.from === "logs" ? "logs" : undefined,
    };
  };

  const showProblems = (cause: unknown) => {
    if (cause instanceof ApiError && cause.problems.length > 0) {
      setProblems(cause.problems);
      setError(cause.message);
      return;
    }
    setError(errorMessage(cause, t("common.errorTitle")));
  };

  const preview = async () => {
    setPreviewing(true);
    setProblems([]);
    setError("");
    setPreviewResult(null);
    try {
      const panel = await buildPanel();
      const result = await runPanel(panel, range);
      setPreviewResult(result);
      if (result.status === "invalid") {
        setProblems(result.problems ?? []);
        setError(result.error ?? t("explore.queryError"));
      } else if (result.status === "error") {
        setError(result.error ?? t("explore.queryError"));
      }
    } catch (cause) {
      showProblems(cause);
    } finally {
      setPreviewing(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isLive) return;
    if (!name.trim()) {
      setError(t("dashboards.nameRequired"));
      return;
    }
    setCreating(true);
    setProblems([]);
    setError("");
    try {
      const panel = await buildPanel();
      const validation = await runPanel(panel, range);
      if (validation.status === "invalid" || validation.status === "error") {
        setPreviewResult(validation);
        setProblems(validation.problems ?? []);
        setError(validation.error ?? t("explore.queryError"));
        return;
      }
      const record = await createDashboard({
        version: 1,
        name: name.trim(),
        description: description.trim() || undefined,
        time: { range, refresh: "30s" },
        panels: [panel],
      });
      await queryClient.invalidateQueries({ queryKey: ["dashboards"] });
      toast(t("dashboards.created"));
      void navigate({ to: "/dashboards/$dashboardId", params: { dashboardId: record.id } });
    } catch (cause) {
      showProblems(cause);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.dashboards")}</span>
            <span>/</span>
            <span>{t("dashboards.newTitle")}</span>
          </>
        }
        title={t("dashboards.newTitle")}
        description={t("dashboards.newDescription")}
        actions={
          <button className="btn" type="button" onClick={() => void navigate({ to: "/dashboards" })}>
            <ArrowLeft size={14} aria-hidden="true" />
            {t("nav.dashboards")}
          </button>
        }
      />

      {!isLive && (
        <Notice tone="info" className="section-card-gap">
          {t("dashboards.createRequiresSignIn")}
        </Notice>
      )}

      <div className="editor-grid section-card-gap">
        <form className="card" onSubmit={submit} aria-label={t("dashboards.newTitle")}>
          <div className="card-header">
            <h2 className="card-title">{t("dashboards.newTitle")}</h2>
          </div>
          <div className="card-body">
            <div className="form-grid">
              <label className="field span-2">
                <span className="label">{t("dashboards.name")}</span>
                <input
                  className="input"
                  value={name}
                  maxLength={100}
                  placeholder={t("dashboards.namePlaceholder")}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="field span-2">
                <span className="label">{t("dashboards.description")}</span>
                <input
                  className="input"
                  value={description}
                  maxLength={240}
                  placeholder={t("dashboards.descriptionPlaceholder")}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <label className="field span-2">
                <span className="label">{t("dashboards.panelTitle")}</span>
                <input
                  className="input"
                  value={panelTitle}
                  maxLength={120}
                  placeholder={t("dashboards.panelTitlePlaceholder")}
                  onChange={(event) => setPanelTitle(event.target.value)}
                />
              </label>
            </div>

            <div className="form-section">{t("dashboards.queryMode")}</div>
            <div className="toolbar-inline" style={{ flexWrap: "wrap", gap: 8 }}>
              <div className="segmented" role="tablist" aria-label={t("dashboards.queryMode")}>
                {(["query", "sql"] as QueryMode[]).map((item) => (
                  <button
                    key={item}
                    className={mode === item ? "active" : ""}
                    type="button"
                    role="tab"
                    aria-selected={mode === item}
                    onClick={() => {
                      setMode(item);
                      if (item === "sql") setViz("table");
                    }}
                  >
                    {item === "query" ? "PitotQL" : "SQL"}
                  </button>
                ))}
              </div>
              {mode === "query" && (
                <select
                  className="select-inline"
                  style={{ width: 120 }}
                  aria-label={t("dashboards.source")}
                  value={source}
                  onChange={(event) => {
                    const next = event.target.value as QuerySource;
                    setSource(next);
                    setQueryText((current) => {
                      const rest = current
                        .trimStart()
                        .replace(/^(spans|logs|metrics)\b/i, "")
                        .trimStart();
                      return rest ? `${next} ${rest}` : next;
                    });
                    if (next === "logs") setViz("logs");
                    else if (next === "metrics" && viz === "logs") setViz("timeseries");
                    else if (next === "spans" && viz === "logs") setViz("bar");
                  }}
                >
                  {querySources.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              )}
              <select
                className="select-inline"
                style={{ width: 130 }}
                aria-label={t("dashboards.visualization")}
                value={mode === "sql" ? "table" : viz}
                disabled={mode === "sql"}
                onChange={(event) => setViz(event.target.value as Viz)}
              >
                {(mode === "sql" ? (["table"] as Viz[]) : visualizations).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select
                className="select-inline"
                style={{ width: 110 }}
                aria-label={t("dashboards.timeRange")}
                value={range}
                onChange={(event) => setRange(event.target.value as TimeRange)}
              >
                {timeRanges.map((item) => (
                  <option key={item} value={item}>
                    {t(`range.${item}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="section-card-gap">
              <CodeEditor
                value={mode === "sql" ? sqlText : queryText}
                onChange={(value) => {
                  if (mode === "sql") {
                    setSqlText(value);
                    return;
                  }
                  setQueryText(value);
                  const detected = /^\s*(spans|logs|metrics)\b/i.exec(value)?.[1]?.toLowerCase();
                  if (detected) setSource(detected as QuerySource);
                }}
                ariaLabel={mode === "sql" ? t("dashboards.sqlText") : t("dashboards.queryText")}
                minLines={mode === "sql" ? 7 : 4}
                placeholder={mode === "sql" ? t("explore.sqlExample") : t("explore.defaultQuery")}
              />
            </div>

            {error && (
              <Notice tone="danger" role="alert" className="section-card-gap">
                {error}
              </Notice>
            )}
            {problems.length > 0 && (
              <div className="section-card-gap">
                {problems.map((problem, index) => (
                  <Notice tone="danger" key={`${problem.path}-${index}`} className="section-card-gap">
                    <strong className="mono">{problem.path || "query"}</strong>: {problem.message}
                    {problem.hint && (
                      <span className="help" style={{ display: "block" }}>
                        {problem.hint}
                      </span>
                    )}
                  </Notice>
                ))}
              </div>
            )}

            <div className="toolbar-inline section-card-gap" style={{ justifyContent: "flex-end" }}>
              <button
                className="btn"
                type="button"
                onClick={() => void preview()}
                disabled={!isLive || previewing || creating}
              >
                <Eye size={14} aria-hidden="true" />
                {previewing ? t("dashboards.previewing") : t("dashboards.previewQuery")}
              </button>
              <button className="btn primary" type="submit" disabled={!isLive || creating || previewing}>
                <Plus size={14} aria-hidden="true" />
                {creating ? t("dashboards.creating") : t("dashboards.create")}
              </button>
            </div>
          </div>
        </form>

        <aside className="card" aria-label={t("dashboards.previewResult")}>
          <div className="card-header">
            <div>
              <h2 className="card-title">{t("dashboards.previewResult")}</h2>
              {previewResult && (
                <p className="card-subtitle">
                  {previewResult.status} · {previewResult.elapsed_ms} ms
                </p>
              )}
            </div>
          </div>
          <div className="card-body">
            {!isLive ? (
              <Notice tone="info">{t("dashboards.createRequiresSignIn")}</Notice>
            ) : previewing ? (
              <div className="panel-empty">{t("dashboards.previewing")}</div>
            ) : previewResult?.frame ? (
              <FrameTable frame={previewResult.frame} />
            ) : previewResult ? (
              <EmptyState
                title={t("explore.noResults")}
                message={previewResult.error ?? previewResult.diagnosis}
              />
            ) : (
              <Notice tone="info">{t("dashboards.previewQuery")}</Notice>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
