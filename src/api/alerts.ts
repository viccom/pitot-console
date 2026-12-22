import { request } from "./client";
import type {
  AlertEvent,
  AlertRule,
  AlertRuleDraft,
  AlertSummary,
  EmailOptions,
  RuleTest,
  TelemetrySchema,
} from "./types";

const rulePath = (id: string) => `/api/alerting/rules/${encodeURIComponent(id)}`;

export async function listAlertRules(signal?: AbortSignal): Promise<AlertRule[]> {
  const response = await request<{ rules: AlertRule[] }>("/api/alerting/rules", { signal });
  return response.rules;
}

export async function listAlertEvents(signal?: AbortSignal): Promise<AlertEvent[]> {
  const response = await request<{ alerts: AlertEvent[] }>("/api/alerting/alerts", { signal });
  return response.alerts;
}

export function getAlertSummary(signal?: AbortSignal): Promise<AlertSummary> {
  return request<AlertSummary>("/api/alerting/summary", { signal });
}

export function getEmailOptions(signal?: AbortSignal): Promise<EmailOptions> {
  return request<EmailOptions>("/api/alerting/email", { signal });
}

export function createAlertRule(rule: AlertRuleDraft): Promise<AlertRule> {
  return request<AlertRule>("/api/alerting/rules", { method: "POST", json: rule });
}

export function replaceAlertRule(id: string, rule: AlertRuleDraft): Promise<AlertRule> {
  return request<AlertRule>(rulePath(id), { method: "PUT", json: rule });
}

export function deleteAlertRule(id: string): Promise<unknown> {
  return request<unknown>(rulePath(id), { method: "DELETE" });
}

export function testAlertRule(id: string): Promise<RuleTest> {
  return request<RuleTest>(`${rulePath(id)}/test`, { method: "POST" });
}

export function getAlertSchema(namespace: string, signal?: AbortSignal): Promise<TelemetrySchema> {
  const params = new URLSearchParams({ window: "1h" });
  if (namespace) params.set("namespace", namespace);
  return request<TelemetrySchema>(`/api/telemetry/schema?${params.toString()}`, { signal });
}
