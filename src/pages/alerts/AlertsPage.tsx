import { Bell, Check, Clock, Play, Plus, ShieldCheck, Trash } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  createAlertRule,
  deleteAlertRule,
  getAlertSchema,
  getAlertSummary,
  getEmailOptions,
  listAlertEvents,
  listAlertRules,
  replaceAlertRule,
  testAlertRule,
} from "@/api/alerts";
import { errorMessage } from "@/api/client";
import type { AlertRule, AlertRuleDraft, RuleTest, TelemetrySchema } from "@/api/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { Modal } from "@/components/Modal";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/ToastProvider";
import {
  demoAlertEvents,
  demoAlertRules,
  demoEmailOptions,
  demoNamespaces,
  demoRuleTest,
  demoSchema,
  demoServices,
} from "@/data/demo";
import { alertExpressionTemplates, expressionVariables, percentMistake } from "@/lib/alerts";
import {
  formatDecimal,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelativeDate,
  formatSeconds,
  formatTime,
  parseDurationSeconds,
} from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

type RuleForm = {
  name: string;
  description: string;
  namespace: string;
  service: string;
  expression: string;
  forSeconds: string;
  cooldown: string;
  repeat: string;
  notifyOnResolve: boolean;
  email: string;
  webhook: string;
  enabled: boolean;
};

const emptyForm: RuleForm = {
  name: "",
  description: "",
  namespace: "",
  service: "",
  expression: "",
  forSeconds: "60s",
  cooldown: "5m",
  repeat: "1h",
  notifyOnResolve: true,
  email: "",
  webhook: "",
  enabled: true,
};

function formFromRule(rule: AlertRule): RuleForm {
  return {
    name: rule.name,
    description: rule.description ?? "",
    namespace: rule.namespace ?? "",
    service: rule.service ?? "",
    expression: rule.expression,
    forSeconds: formatSeconds(rule.for_seconds),
    cooldown: formatSeconds(rule.cooldown_s),
    repeat: formatSeconds(rule.repeat_interval_s),
    notifyOnResolve: rule.notify_on_resolve,
    email: (rule.email_recipients ?? []).join(", "),
    webhook: rule.webhook_url ?? "",
    enabled: rule.enabled,
  };
}

function splitEmails(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

function draftFromForm(form: RuleForm): { draft?: AlertRuleDraft; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const forSeconds = parseDurationSeconds(form.forSeconds);
  const cooldown = parseDurationSeconds(form.cooldown);
  const repeat = parseDurationSeconds(form.repeat);
  if (!form.name.trim()) errors.name = "required";
  if (!form.expression.trim()) errors.expression = "required";
  if (forSeconds === null || cooldown === null || repeat === null) errors.duration = "invalid";
  if (Object.keys(errors).length > 0) return { errors };
  const emails = splitEmails(form.email);
  return {
    errors,
    draft: {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      enabled: form.enabled,
      namespace: form.namespace.trim() || undefined,
      service: form.service.trim() || undefined,
      expression: form.expression.trim(),
      for_seconds: forSeconds!,
      cooldown_s: cooldown!,
      repeat_interval_s: repeat!,
      notify_on_resolve: form.notifyOnResolve,
      email_recipients: emails.length > 0 ? emails : undefined,
      webhook_url: form.webhook.trim() || undefined,
    },
  };
}

function ruleLikeFromForm(form: RuleForm, existing?: AlertRule, fallbackName = "Untitled rule"): AlertRule {
  const variables = expressionVariables(form.expression);
  return {
    id: existing?.id ?? "preview-rule",
    name: form.name || existing?.name || fallbackName,
    description: form.description || undefined,
    enabled: form.enabled,
    namespace: form.namespace || undefined,
    service: form.service || undefined,
    expression: form.expression,
    for_seconds: parseDurationSeconds(form.forSeconds) ?? 60,
    cooldown_s: parseDurationSeconds(form.cooldown) ?? 300,
    repeat_interval_s: parseDurationSeconds(form.repeat) ?? 3600,
    webhook_url: form.webhook || undefined,
    webhook_headers: existing?.webhook_headers,
    webhook_template: existing?.webhook_template,
    notify_on_resolve: form.notifyOnResolve,
    email_recipients: splitEmails(form.email),
    primary_variable: variables[0],
    variables,
    email_status: existing?.email_status,
    email_status_detail: existing?.email_status_detail,
    email_status_at: existing?.email_status_at,
    created_at: existing?.created_at ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

let previewRuleSequence = 0;

function makePreviewRule(form: RuleForm, existing?: AlertRule, fallbackName = "Untitled rule"): AlertRule {
  const rule = ruleLikeFromForm(form, existing, fallbackName);
  const now = new Date().toISOString();
  if (!existing) {
    previewRuleSequence += 1;
    rule.id = `rule_preview_${previewRuleSequence}`;
    rule.created_at = now;
    rule.email_status = "sent";
  }
  rule.updated_at = now;
  return rule;
}

function formatAlertValue(variable: string | undefined, value: number | string | null): string {
  if (value === null || value === undefined) return "—";
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value);
  if (variable === "error_rate" || variable === "call_error_rate") return formatPercent(value);
  if (variable === "p50" || variable === "p95") return formatDuration(value);
  if (variable?.endsWith("_delta")) return `${value > 0 ? "+" : ""}${formatDecimal(value)}%`;
  if (variable === "throughput" || variable === "log_count") return formatNumber(value);
  return formatDecimal(value);
}

function badgeForState(state: string): { tone: string; key: string } {
  switch (state) {
    case "firing":
      return { tone: "danger", key: "alerts.firingBadge" };
    case "pending":
      return { tone: "warning", key: "alerts.pending" };
    case "resolved":
      return { tone: "success", key: "alerts.resolvedBadge" };
    default:
      return { tone: "", key: "alerts.quiet" };
  }
}

function deliveryBadge(status: string | undefined): { tone: string; label: string } | null {
  if (!status) return null;
  switch (status) {
    case "sent":
      return { tone: "success", label: "sent" };
    case "retrying":
    case "pending":
      return { tone: "warning", label: status };
    case "failed":
      return { tone: "danger", label: status };
    case "suppressed":
      return { tone: "warning", label: status };
    case "unavailable":
      return { tone: "", label: status };
    default:
      return { tone: "", label: status };
  }
}

function schemaOptions(schema: TelemetrySchema | undefined, field: string): string[] {
  if (!schema) return [];
  const columns = Object.values(schema.signals ?? {}).flatMap((signal) => signal.columns ?? []);
  const fromColumns = columns
    .filter((column) => column.name === field)
    .flatMap((column) => (column.values ?? []).map((value) => value.value));
  const services = field === "service" ? (schema.services ?? []).map((item) => item.value) : [];
  return [...new Set([...fromColumns, ...services])].sort();
}

export function AlertsPage() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isLive } = useSession();

  useSetShellMeta({ section: "alerts", title: t("nav.alerts") });

  const rulesQuery = useQuery({
    queryKey: ["alerting", "rules"],
    queryFn: ({ signal }) => listAlertRules(signal),
    enabled: isLive,
    retry: false,
  });
  const eventsQuery = useQuery({
    queryKey: ["alerting", "alerts"],
    queryFn: ({ signal }) => listAlertEvents(signal),
    enabled: isLive,
    retry: false,
  });
  const summaryQuery = useQuery({
    queryKey: ["alerting", "summary"],
    queryFn: ({ signal }) => getAlertSummary(signal),
    enabled: isLive,
    retry: false,
  });
  const emailQuery = useQuery({
    queryKey: ["alerting", "email"],
    queryFn: ({ signal }) => getEmailOptions(signal),
    enabled: isLive,
    retry: false,
  });

  const [previewRules, setPreviewRules] = useState<AlertRule[]>(demoAlertRules);
  const [selectedId, setSelectedId] = useState<string | null>(
    isLive ? null : (demoAlertRules[0]?.id ?? null),
  );
  const [creating, setCreating] = useState(false);
  const [draftForm, setDraftForm] = useState<RuleForm | null>(() =>
    isLive ? null : demoAlertRules[0] ? formFromRule(demoAlertRules[0]) : emptyForm,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<"rules" | "history">("rules");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<RuleTest | null>(null);
  const [testError, setTestError] = useState("");
  const [testedAt, setTestedAt] = useState<Date | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const rules = useMemo(
    () => (isLive ? (rulesQuery.data ?? []) : previewRules),
    [isLive, previewRules, rulesQuery.data],
  );
  const isCreating = creating || rules.length === 0;
  const effectiveSelectedId = isCreating ? null : (selectedId ?? rules[0]?.id ?? null);
  const selectedRule = effectiveSelectedId
    ? (rules.find((rule) => rule.id === effectiveSelectedId) ?? null)
    : null;
  const form = draftForm ?? (selectedRule ? formFromRule(selectedRule) : emptyForm);
  const setForm = (next: RuleForm | ((current: RuleForm) => RuleForm)) => {
    setDraftForm(typeof next === "function" ? next(form) : next);
  };

  const schemaQuery = useQuery({
    queryKey: ["alert-schema", "all"],
    queryFn: ({ signal }) => getAlertSchema("", signal),
    enabled: isLive,
    staleTime: 60_000,
    retry: false,
  });

  const alerts = useMemo(
    () => (isLive ? (eventsQuery.data ?? []) : demoAlertEvents),
    [eventsQuery.data, isLive],
  );
  const emailOptions = isLive ? emailQuery.data : demoEmailOptions;
  const schema = isLive ? schemaQuery.data : demoSchema;
  const namespaces = isLive ? schemaOptions(schema, "namespace") : demoNamespaces;
  const services = isLive ? schemaOptions(schema, "service") : demoServices;

  const summary = useMemo(() => {
    if (isLive && summaryQuery.data) return summaryQuery.data;
    return {
      firing: alerts.filter((alert) => alert.state === "firing").length,
      pending: alerts.filter((alert) => alert.state === "pending").length,
      resolved: alerts.filter((alert) => alert.state === "resolved").length,
    };
  }, [alerts, isLive, summaryQuery.data]);

  const variables = expressionVariables(form.expression);
  const percentIssue = percentMistake(form.expression);
  const dirty =
    isCreating || !selectedRule || JSON.stringify(form) !== JSON.stringify(formFromRule(selectedRule));

  const updateForm = <K extends keyof RuleForm>(key: K, value: RuleForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key as string]) setErrors((current) => ({ ...current, [key]: "" }));
    if (key === "forSeconds" || key === "cooldown" || key === "repeat") {
      setErrors((current) => ({ ...current, duration: "" }));
    }
    setTestResult(null);
    setTestError("");
    setTestedAt(null);
  };

  const selectRule = (rule: AlertRule) => {
    setCreating(false);
    setSelectedId(rule.id);
    setForm(formFromRule(rule));
    setErrors({});
    setSaveError("");
    setTestResult(null);
    setTestError("");
    setTestedAt(null);
  };

  const startCreate = () => {
    setCreating(true);
    setSelectedId(null);
    setForm(emptyForm);
    setErrors({});
    setSaveError("");
    setTestResult(null);
    setTestError("");
    setActiveTab("rules");
  };

  const saveRule = async () => {
    const { draft, errors: validationErrors } = draftFromForm(form);
    setErrors(validationErrors);
    setSaveError("");
    if (!draft) return;
    if (selectedRule) {
      draft.webhook_headers = selectedRule.webhook_headers;
      draft.webhook_template = selectedRule.webhook_template;
    }
    setSaving(true);
    try {
      if (isLive) {
        if (isCreating || !effectiveSelectedId) {
          const created = await createAlertRule(draft);
          queryClient.setQueryData<AlertRule[]>(["alerting", "rules"], (current) => [
            created,
            ...(current ?? []),
          ]);
          setSelectedId(created.id);
          setCreating(false);
          setForm(formFromRule(created));
        } else {
          const updated = await replaceAlertRule(effectiveSelectedId, draft);
          queryClient.setQueryData<AlertRule[]>(["alerting", "rules"], (current) =>
            (current ?? []).map((rule) => (rule.id === effectiveSelectedId ? updated : rule)),
          );
          setForm(formFromRule(updated));
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["alerting", "rules"] }),
          queryClient.invalidateQueries({ queryKey: ["alerting", "alerts"] }),
          queryClient.invalidateQueries({ queryKey: ["alerting", "summary"] }),
        ]);
      } else {
        const existing = selectedRule;
        const rule = makePreviewRule(form, existing ?? undefined, t("alerts.untitledRule"));
        if (isCreating || !existing) {
          setPreviewRules((current) => [rule, ...current]);
          setSelectedId(rule.id);
          setCreating(false);
        } else {
          setPreviewRules((current) => current.map((item) => (item.id === rule.id ? rule : item)));
        }
        setForm(formFromRule(rule));
      }
      setTestResult(null);
      toast(t("alerts.saved"));
    } catch (cause) {
      setSaveError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (rule: AlertRule) => {
    const nextRule = { ...rule, enabled: !rule.enabled };
    const draft = draftFromForm(formFromRule(nextRule)).draft;
    if (!draft) return;
    draft.webhook_headers = rule.webhook_headers;
    draft.webhook_template = rule.webhook_template;
    if (!isLive) {
      setPreviewRules((current) => current.map((item) => (item.id === rule.id ? nextRule : item)));
      if (effectiveSelectedId === rule.id) setForm((current) => ({ ...current, enabled: nextRule.enabled }));
      return;
    }
    try {
      const updated = await replaceAlertRule(rule.id, draft);
      queryClient.setQueryData<AlertRule[]>(["alerting", "rules"], (current) =>
        (current ?? []).map((item) => (item.id === rule.id ? updated : item)),
      );
      if (effectiveSelectedId === rule.id) setForm(formFromRule(updated));
      await queryClient.invalidateQueries({ queryKey: ["alerting", "rules"] });
    } catch (cause) {
      toast(errorMessage(cause, t("common.errorTitle")));
    }
  };

  const runTest = async () => {
    setTestError("");
    setTesting(true);
    try {
      if (isLive) {
        if (!effectiveSelectedId) {
          setTestError(t("alerts.testSaved"));
          return;
        }
        const result = await testAlertRule(effectiveSelectedId);
        setTestResult(result);
      } else {
        const rule = ruleLikeFromForm(form, selectedRule ?? undefined, t("alerts.untitledRule"));
        setTestResult(demoRuleTest(rule));
      }
      setTestedAt(new Date());
    } catch (cause) {
      setTestError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setTesting(false);
    }
  };

  const confirmDelete = async () => {
    if (!effectiveSelectedId) return;
    setDeleting(true);
    setDeleteError("");
    try {
      if (isLive) {
        await deleteAlertRule(effectiveSelectedId);
        queryClient.setQueryData<AlertRule[]>(["alerting", "rules"], (current) =>
          (current ?? []).filter((rule) => rule.id !== effectiveSelectedId),
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["alerting", "rules"] }),
          queryClient.invalidateQueries({ queryKey: ["alerting", "alerts"] }),
          queryClient.invalidateQueries({ queryKey: ["alerting", "summary"] }),
        ]);
      }
      const remaining = rules.filter((rule) => rule.id !== effectiveSelectedId);
      if (!isLive) setPreviewRules(remaining);
      if (remaining[0]) {
        setSelectedId(remaining[0].id);
        setCreating(false);
        setForm(formFromRule(remaining[0]));
      } else {
        setSelectedId(null);
        setCreating(true);
        setForm(emptyForm);
      }
      setDeleteOpen(false);
      setTestResult(null);
      toast(t("alerts.deleted"));
    } catch (cause) {
      setDeleteError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setDeleting(false);
    }
  };

  const displayTest: RuleTest | null =
    testResult ??
    (!isLive
      ? demoRuleTest(ruleLikeFromForm(form, selectedRule ?? undefined, t("alerts.untitledRule")))
      : null);

  const emailCount = splitEmails(form.email).length;
  const webhookCount = form.webhook.trim() ? 1 : 0;
  const notifyEstimate =
    emailCount + webhookCount === 0
      ? t("alerts.notConfigured")
      : `${emailCount} email${emailCount === 1 ? "" : "s"}${webhookCount ? " + webhook" : ""} · ${form.repeat}`;

  if (isLive && (rulesQuery.isPending || eventsQuery.isPending)) {
    return <LoadingState label={t("common.loading")} />;
  }
  if (isLive && rulesQuery.isError) {
    return (
      <ErrorState
        message={errorMessage(rulesQuery.error, t("common.errorTitle"))}
        onRetry={() => void rulesQuery.refetch()}
      />
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.alerts")}</span>
            <span>/</span>
            <span>{isCreating ? t("alerts.newTitle") : t("alerts.rules")}</span>
          </>
        }
        title={t("alerts.title")}
        description={t("alerts.description")}
        actions={
          <button className="btn primary" type="button" onClick={startCreate}>
            <Plus size={14} aria-hidden="true" />
            {t("alerts.newRule")}
          </button>
        }
      />

      <div className="summary-strip" aria-label={t("a11y.alertSummary")}>
        <div className="summary-card">
          <div>
            <div className="summary-label">{t("alerts.firing")}</div>
            <div className="summary-value">{summary.firing}</div>
          </div>
          <div className="summary-icon danger">
            <Bell size={16} aria-hidden="true" />
          </div>
        </div>
        <div className="summary-card">
          <div>
            <div className="summary-label">{t("alerts.pending")}</div>
            <div className="summary-value">{summary.pending}</div>
          </div>
          <div className="summary-icon warning">
            <Clock size={16} aria-hidden="true" />
          </div>
        </div>
        <div className="summary-card">
          <div>
            <div className="summary-label">{t("alerts.resolved")}</div>
            <div className="summary-value">{summary.resolved}</div>
          </div>
          <div className="summary-icon success">
            <Check size={16} aria-hidden="true" />
          </div>
        </div>
      </div>

      <div className="card rule-list-card">
        <div style={{ padding: "0 12px" }}>
          <div className="tabs" role="tablist" aria-label={t("a11y.alertsView")}>
            <button
              className={`tab${activeTab === "rules" ? " active" : ""}`}
              type="button"
              role="tab"
              aria-selected={activeTab === "rules"}
              onClick={() => setActiveTab("rules")}
            >
              {t("alerts.rules")}
            </button>
            <button
              className={`tab${activeTab === "history" ? " active" : ""}`}
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => setActiveTab("history")}
            >
              {t("alerts.history")}
            </button>
          </div>
        </div>

        {activeTab === "rules" && (
          <div className="result-table-wrap">
            {rules.length === 0 ? (
              <EmptyState
                title={t("alerts.noRules")}
                action={
                  <button className="btn primary" type="button" onClick={startCreate}>
                    {t("alerts.newRule")}
                  </button>
                }
              />
            ) : (
              <table className="data-table" aria-label={t("alerts.rules")}>
                <thead>
                  <tr>
                    <th>{t("alerts.rule")}</th>
                    <th>{t("alerts.scope")}</th>
                    <th>{t("alerts.expression")}</th>
                    <th>{t("alerts.lastFired")}</th>
                    <th>{t("alerts.delivery")}</th>
                    <th>{t("alerts.enabled")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule) => {
                    const events = alerts.filter((event) => event.rule_id === rule.id);
                    const latestFired = events
                      .map((event) => event.fired_at)
                      .filter((value): value is string => Boolean(value))
                      .sort()
                      .at(-1);
                    const firing = events.some((event) => event.state === "firing");
                    const delivery = deliveryBadge(rule.email_status ?? events.at(-1)?.last_delivery_status);
                    return (
                      <tr
                        key={rule.id}
                        className={`rule-row${effectiveSelectedId === rule.id ? " selected" : ""}`}
                        tabIndex={0}
                        onClick={() => selectRule(rule)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectRule(rule);
                          }
                        }}
                      >
                        <td>
                          <div className="rule-name">{rule.name}</div>
                          {rule.description && <div className="rule-desc">{rule.description}</div>}
                        </td>
                        <td className="mono">
                          {rule.namespace || "all"}
                          {rule.service ? ` / ${rule.service}` : ""}
                        </td>
                        <td>
                          <div className="rule-expression" title={rule.expression}>
                            {rule.expression}
                          </div>
                        </td>
                        <td>{latestFired ? formatRelativeDate(latestFired) : "—"}</td>
                        <td>
                          {delivery ? (
                            <span className={`badge ${delivery.tone}`}>
                              <span className="badge-dot" />
                              {delivery.label}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          <label className="toggle" onClick={(event) => event.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={() => void toggleRule(rule)}
                              aria-label={`${rule.name} ${t("alerts.enabled")}`}
                            />
                            <span className="toggle-track" />
                            <span className={`badge ${firing ? "danger" : rule.enabled ? "success" : ""}`}>
                              {firing
                                ? t("alerts.firingBadge")
                                : rule.enabled
                                  ? t("alerts.enabledValue")
                                  : t("alerts.disabledValue")}
                            </span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <>
            <div className="card-header">
              <div>
                <h2 className="card-title">{t("alerts.history")}</h2>
                <p className="card-subtitle">{t("alerts.historyDesc")}</p>
              </div>
              <span className="badge">
                {t("alerts.resolved")} {summary.resolved}
              </span>
            </div>
            {alerts.length === 0 ? (
              <EmptyState title={t("alerts.noHistory")} />
            ) : (
              <div className="result-table-wrap table-scroll">
                <table className="data-table" aria-label={t("alerts.history")}>
                  <thead>
                    <tr>
                      <th>{t("alerts.state")}</th>
                      <th>{t("alerts.historyRule")}</th>
                      <th>{t("alerts.historyScope")}</th>
                      <th>{t("alerts.historyValue")}</th>
                      <th>{t("alerts.historyFired")}</th>
                      <th>{t("alerts.historyResolved")}</th>
                      <th>{t("alerts.historyDelivery")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...alerts]
                      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
                      .map((alert) => {
                        const rule = rules.find((item) => item.id === alert.rule_id);
                        const badge = badgeForState(alert.state);
                        const delivery = deliveryBadge(alert.last_delivery_status);
                        return (
                          <tr key={alert.id}>
                            <td>
                              <span className={`badge ${badge.tone}`}>
                                <span className="badge-dot" />
                                {t(badge.key)}
                              </span>
                            </td>
                            <td>{rule?.name ?? alert.rule_id}</td>
                            <td className="mono">
                              {alert.namespace || "all"} / {alert.service || "all"}
                            </td>
                            <td className="mono">
                              {alert.value === undefined
                                ? "—"
                                : formatAlertValue(rule?.primary_variable, alert.value)}
                            </td>
                            <td className="mono nowrap">
                              {alert.fired_at ? formatTime(alert.fired_at) : "—"}
                            </td>
                            <td className="mono nowrap">
                              {alert.resolved_at ? formatTime(alert.resolved_at) : "—"}
                            </td>
                            <td>
                              {delivery ? (
                                <span className={`badge ${delivery.tone}`}>{delivery.label}</span>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <div className="section-heading">
        <div>
          <h2 className="section-title">{isCreating ? t("alerts.newTitle") : t("alerts.edit")}</h2>
          <div className="section-hint">{t("alerts.ruleSelectHint")}</div>
        </div>
        <div className="toolbar-inline">
          {selectedRule && !isCreating && (
            <button className="btn danger" type="button" onClick={() => setDeleteOpen(true)}>
              <Trash size={14} aria-hidden="true" />
              {t("common.delete")}
            </button>
          )}
          <button className="btn primary" type="button" onClick={() => void saveRule()} disabled={saving}>
            <Check size={14} aria-hidden="true" />
            {saving ? t("common.loading") : t("alerts.saveRule")}
          </button>
        </div>
      </div>

      {saveError && (
        <Notice tone="danger" role="alert" className="section-card-gap">
          {saveError}
        </Notice>
      )}

      <div className="editor-grid">
        <section className="card" aria-label={t("a11y.ruleEditor")}>
          <div className="card-body">
            <div className="form-grid">
              <label className="field span-2">
                <span className="label">{t("alerts.ruleName")}</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(event) => updateForm("name", event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name && <span className="field-error">{t("alerts.nameRequired")}</span>}
              </label>
              <label className="field span-2">
                <span className="label">{t("alerts.descriptionLabel")}</span>
                <input
                  className="input"
                  value={form.description}
                  onChange={(event) => updateForm("description", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="label">{t("alerts.namespace")}</span>
                <input
                  className="input mono"
                  list="alert-namespaces"
                  value={form.namespace}
                  onChange={(event) => updateForm("namespace", event.target.value)}
                  placeholder="all"
                />
                <datalist id="alert-namespaces">
                  {namespaces.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                <span className="label">{t("alerts.service")}</span>
                <input
                  className="input mono"
                  list="alert-services"
                  value={form.service}
                  onChange={(event) => updateForm("service", event.target.value)}
                  placeholder="all"
                />
                <datalist id="alert-services">
                  {services.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </label>
              <label className="field span-2">
                <span className="label">{t("alerts.expression")}</span>
                <textarea
                  className="textarea mono"
                  rows={2}
                  value={form.expression}
                  onChange={(event) => updateForm("expression", event.target.value)}
                  aria-invalid={Boolean(errors.expression)}
                />
                {errors.expression && <span className="field-error">{t("alerts.expressionRequired")}</span>}
                {percentIssue ? (
                  <span className="help warning">
                    {percentIssue.variable} {percentIssue.threshold}% → {percentIssue.fraction}
                  </span>
                ) : (
                  <span className="help success">
                    <Check size={12} aria-hidden="true" /> {t("alerts.percentHint")}
                  </span>
                )}
              </label>
            </div>

            <div className="form-section">{t("alerts.templates")}</div>
            <div className="chip-row">
              {alertExpressionTemplates.map((template) => (
                <button
                  key={template}
                  className="chip"
                  type="button"
                  onClick={() => updateForm("expression", template)}
                >
                  {template}
                </button>
              ))}
            </div>

            <div className="form-section">{t("alerts.timing")}</div>
            <div className="form-grid">
              <label className="field">
                <span className="label">{t("alerts.hold")}</span>
                <input
                  className="input mono"
                  value={form.forSeconds}
                  onChange={(event) => updateForm("forSeconds", event.target.value)}
                  aria-invalid={Boolean(errors.duration)}
                />
              </label>
              <label className="field">
                <span className="label">{t("alerts.cooldown")}</span>
                <input
                  className="input mono"
                  value={form.cooldown}
                  onChange={(event) => updateForm("cooldown", event.target.value)}
                  aria-invalid={Boolean(errors.duration)}
                />
              </label>
              <label className="field">
                <span className="label">{t("alerts.repeat")}</span>
                <input
                  className="input mono"
                  value={form.repeat}
                  onChange={(event) => updateForm("repeat", event.target.value)}
                  aria-invalid={Boolean(errors.duration)}
                />
              </label>
              <div className="field" style={{ justifyContent: "flex-end" }}>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={form.notifyOnResolve}
                    onChange={(event) => updateForm("notifyOnResolve", event.target.checked)}
                  />
                  <span className="toggle-track" />
                  <span>{t("alerts.notifyResolve")}</span>
                </label>
                <span className="help">{t("alerts.notifyResolveHint")}</span>
              </div>
            </div>
            {errors.duration && <span className="field-error">{t("alerts.invalidDuration")}</span>}

            <div className="form-section">{t("alerts.notifications")}</div>
            <div className="form-grid">
              <label className="field span-2">
                <span className="label">{t("alerts.email")}</span>
                <input
                  className="input"
                  value={form.email}
                  onChange={(event) => updateForm("email", event.target.value)}
                  disabled={emailOptions ? !emailOptions.available : false}
                  placeholder="oncall@example.com"
                />
                <span className="help">
                  {emailOptions && !emailOptions.available
                    ? (emailOptions.message ?? t("alerts.deliveryOk"))
                    : emailOptions?.max_recipients
                      ? `${t("alerts.emailHint")} (${emailOptions.max_recipients})`
                      : t("alerts.emailHint")}
                </span>
              </label>
              <label className="field span-2">
                <span className="label">{t("alerts.webhook")}</span>
                <input
                  className="input mono"
                  value={form.webhook}
                  onChange={(event) => updateForm("webhook", event.target.value)}
                  placeholder="https://hooks.example.com/pitot"
                />
                <span className="help">{t("alerts.webhookHint")}</span>
              </label>
            </div>

            <div className="alert-form-actions">
              <div className="left">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(event) => updateForm("enabled", event.target.checked)}
                  />
                  <span className="toggle-track" />
                  <span>{form.enabled ? t("alerts.enabledValue") : t("alerts.disabledValue")}</span>
                </label>
              </div>
              <div className="right">
                <button className="btn" type="button" onClick={() => void runTest()} disabled={testing}>
                  <Play size={14} aria-hidden="true" />
                  {testing ? t("alerts.testing") : t("alerts.test")}
                </button>
              </div>
            </div>
          </div>
        </section>

        <aside className="card dry-run-card" aria-label={t("alerts.dryRun")}>
          <div className="dry-run-head">
            <div>
              <h2 className="card-title">{t("alerts.dryRun")}</h2>
              <p className="card-subtitle">{t("alerts.dryRunHint")}</p>
            </div>
            <span className={`badge ${dirty ? "warning" : "outline"}`}>
              {dirty ? t("common.previewOnly") : t("alerts.testSaved")}
            </span>
          </div>
          <div className="card-body" style={{ paddingTop: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 11,
                color: "var(--text-3)",
                marginBottom: 3,
              }}
            >
              <span>
                {testedAt
                  ? `${t("alerts.lastRunLabel")} ${formatTime(testedAt)}`
                  : isLive
                    ? t("alerts.testSaved")
                    : t("alerts.lastRun")}
              </span>
              <span>{t("alerts.dryRunMeta")}</span>
            </div>
            {testError && <Notice tone="danger">{testError}</Notice>}
            <div id="dry-run-rows">
              {displayTest?.results ? (
                displayTest.results.map((row, index) => (
                  <div className="dry-run-row" key={`${row.namespace}-${row.service}-${index}`}>
                    <div>
                      <div className="dry-run-service">{row.service}</div>
                      <div className="dry-run-detail">
                        {row.error
                          ? row.error
                          : row.no_data
                            ? t("alerts.noDataReason")
                            : row.env
                              ? Object.entries(row.env)
                                  .filter(([, value]) => value !== null && value !== undefined)
                                  .map(([key, value]) => `${key} ${formatAlertValue(key, value)}`)
                                  .join(" · ")
                              : "—"}
                      </div>
                    </div>
                    <span
                      className={`badge ${row.error ? "danger" : row.no_data ? "" : row.triggered ? "danger" : "success"}`}
                    >
                      {row.error
                        ? t("common.errorTitle")
                        : row.no_data
                          ? t("alerts.noData")
                          : row.triggered
                            ? t("alerts.wouldFire")
                            : t("alerts.quietResult")}
                    </span>
                  </div>
                ))
              ) : (
                <div className="panel-empty">{isLive ? t("alerts.testSaved") : t("common.noData")}</div>
              )}
            </div>
            <div className="rule-health">
              <div className="health-row">
                <span
                  className={`badge ${percentIssue ? "warning" : form.expression.trim() ? "success" : ""}`}
                >
                  <ShieldCheck size={12} aria-hidden="true" />
                  {percentIssue
                    ? `${percentIssue.variable} ${percentIssue.threshold}% → ${percentIssue.fraction}`
                    : form.expression.trim()
                      ? t("alerts.healthOk")
                      : t("common.noData")}
                </span>
                <span className="muted">
                  <span>{t("alerts.nextEval")}</span> · <span className="mono">~15s</span>
                </span>
              </div>
              <div className="help">{t("alerts.healthHint")}</div>
              <div className="health-row">
                <span className="muted">{t("alerts.notifyEstimate")}</span>
                <span className="muted">{notifyEstimate}</span>
              </div>
              {variables.length > 0 && (
                <div className="health-row">
                  <span className="muted">{t("alerts.celVariables")}</span>
                  <span className="mono muted">{variables.join(", ")}</span>
                </div>
              )}
            </div>
            <div className="dry-run-foot">
              <button
                className="btn primary"
                type="button"
                style={{ width: "100%" }}
                onClick={() => void runTest()}
                disabled={testing || (isLive && !effectiveSelectedId) || !form.expression.trim()}
              >
                <Play size={14} aria-hidden="true" />
                {testing ? t("alerts.testing") : t("alerts.test")}
              </button>
              {emailOptions?.available && (
                <div className="notice success" style={{ marginTop: 10, padding: "8px 9px" }}>
                  <span className="icon" aria-hidden="true">
                    <Check size={14} />
                  </span>
                  <div>
                    <div style={{ fontWeight: 650 }}>{t("alerts.deliveryOk")}</div>
                    <div className="help">
                      {emailOptions.hourly_limit
                        ? `${emailOptions.max_recipients} recipients · ${emailOptions.hourly_limit}/hour`
                        : t("alerts.deliveryLimit")}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title={t("alerts.deleteTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              {t("common.cancel")}
            </button>
            <button
              className="btn danger"
              type="button"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              {deleting ? t("common.loading") : t("common.delete")}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{t("alerts.deleteBody", { name: selectedRule?.name ?? form.name })}</p>
        {deleteError && (
          <Notice tone="danger" className="section-card-gap">
            {deleteError}
          </Notice>
        )}
      </Modal>
    </>
  );
}
