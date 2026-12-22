export type Viz =
  | "stat"
  | "gauge"
  | "timeseries"
  | "bar"
  | "table"
  | "text"
  | "heatmap"
  | "histogram"
  | "scatter"
  | "state_timeline"
  | "logs"
  | "log_patterns"
  | "traces"
  | "service_map"
  | "health";

export type Unit =
  "ms" | "s" | "ns" | "percent" | "ratio" | "count" | "per_second" | "per_minute" | "bytes" | "none";

export type HealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown";
export type PanelStatus = "ok" | "empty" | "error" | "invalid";

export type Query = {
  from: "spans" | "logs" | "metrics";
  where?: string[];
  measures?: string[];
  by?: string[];
  bucket?: string;
  histogram?: { field: string; buckets: "log2" | "explicit" };
  sort?: string;
  limit?: number;
};

export type Panel = {
  id: string;
  title: string;
  description?: string;
  viz: Viz;
  width?: number;
  height?: "s" | "m" | "l";
  query?: Query;
  sql?: string;
  unit?: Unit;
  x_unit?: Unit;
  reduce?: "window" | "last" | "mean" | "min" | "max" | "sum";
  thresholds?: Array<{ value: number; status: "ok" | "warn" | "bad"; label?: string }>;
  better?: "lower" | "higher";
  min?: number;
  max?: number;
  options?: {
    style?: "line" | "area" | "bars" | "stacked";
    scale?: "linear" | "log";
    top?: number;
    legend?: "auto" | "hidden";
    x_scale?: "linear" | "log";
    y_scale?: "linear" | "log";
    highlight?: string;
  };
  drill?: "traces" | "logs";
  time?: { range?: string; shift?: string };
  content?: string;
  grid?: { x: number; y: number; w: number; h: number; auto_height?: boolean };
};

export type Variable = {
  name: string;
  kind: "query" | "custom" | "constant" | "text";
  from?: string;
  field?: string;
  where?: string[];
  options?: string[];
  value?: string;
  default?: string;
  multi?: boolean;
  include_all?: boolean;
};

export type DashboardTime = {
  range?: string;
  from?: string;
  to?: string;
  refresh?: string;
  compare?: "previous_period";
};

export type DashboardSpec = {
  version: 1;
  name: string;
  description?: string;
  time: DashboardTime;
  variables?: Variable[];
  annotations?: { deploys?: boolean; anomalies?: boolean };
  panels: Panel[];
};

export type DashboardSummary = {
  id: string;
  name: string;
  description: string;
  is_default: boolean;
  version: number;
  panel_count: number;
  updated_at: string;
};

export type DashboardRecord = {
  id: string;
  name: string;
  description: string;
  is_default: boolean;
  version: number;
  spec: DashboardSpec;
  created_at: string;
  updated_at: string;
};

export type VersionInfo = {
  version: number;
  author_kind: "user" | "agent" | "system";
  author_id?: string;
  message?: string;
  created_at: string;
};

export type Cell = string | number | null;

export type Column = {
  name: string;
  type: "time" | "number" | "string" | "json";
  role: "time" | "dimension" | "measure";
  unit?: string;
};

export type Frame = {
  periods?: Record<string, { from: string; to: string }>;
  trends?: Record<string, Array<Array<number | null>>>;
  note?: string;
  columns: Column[];
  values: Cell[][];
  rows: number;
  totals?: Cell[];
  truncated?: boolean;
  trend?: { start_ms: number; step_ms: number };
};

export type PanelResult = {
  id: string;
  status: PanelStatus;
  problems?: Array<{ path: string; message: string; hint?: string }>;
  frame?: Frame;
  previous?: Frame;
  error?: string;
  reason?: "busy";
  retryable?: boolean;
  diagnosis?: string;
  sql?: string;
  interval?: string;
  elapsed_ms: number;
  from_ms?: number;
  to_ms?: number;
  fresh_to_ms?: number;
  better?: "lower" | "higher";
  shift_ms?: number;
};

export type QueryRunBody = {
  dashboard: DashboardSpec;
  panels?: string[];
  time?: DashboardTime;
  vars?: Record<string, string | string[]>;
  widths?: Record<string, number>;
  compare?: boolean;
};

export type QueryBody = QueryRunBody;

export type Provenance = { window: string; generated_at: string; complete: boolean };

export type Result<T> = {
  summary: string;
  data: T;
  provenance: Provenance;
};

export type TraceSpan = {
  span_id: string;
  parent_span_id?: string;
  service: string;
  operation: string;
  kind: string;
  start: string;
  duration_ms: number;
  status: string;
  status_message?: string;
};

export type LogEntry = {
  time: string;
  severity: string;
  service: string;
  body: string;
  trace_id?: string;
  span_id?: string;
};

export type TraceDetail = {
  trace_id: string;
  duration_ms: number;
  has_error: boolean;
  services: string[];
  spans: TraceSpan[];
  logs: LogEntry[];
  span_count: number;
  service_count: number;
  truncated: boolean;
};

export type SpanEvent = { offset_ns: number; name: string; attributes: Record<string, unknown> };
export type SpanExtras = {
  attributes: Record<string, unknown>;
  resource: Record<string, unknown>;
  events: SpanEvent[];
  scope: string;
};

export type AlertRule = {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  service?: string;
  namespace?: string;
  expression: string;
  for_seconds: number;
  cooldown_s: number;
  repeat_interval_s: number;
  webhook_url?: string;
  webhook_headers?: string;
  webhook_template?: string;
  notify_on_resolve: boolean;
  email_recipients?: string[];
  primary_variable?: string;
  variables: string[];
  email_status?: string;
  email_status_detail?: string;
  email_status_at?: string;
  created_at: string;
  updated_at: string;
};

export type AlertRuleDraft = Omit<
  AlertRule,
  | "id"
  | "created_at"
  | "updated_at"
  | "primary_variable"
  | "variables"
  | "email_status"
  | "email_status_detail"
  | "email_status_at"
>;

export type EmailOptions = {
  available: boolean;
  message?: string;
  reason?: "alerts_disabled" | "email_not_configured";
  default_destination: boolean;
  max_recipients: number;
  hourly_limit?: number;
};

export type AlertSummary = { firing: number; pending: number; resolved: number };

export type AlertEvent = {
  id: string;
  rule_id: string;
  namespace: string;
  service: string;
  state: "pending" | "firing" | "resolved" | string;
  value?: number;
  fired_at?: string;
  resolved_at?: string;
  last_evaluated_at?: string;
  last_delivery_status?: string;
  last_delivery_at?: string;
  created_at: string;
};

export type RuleTest = {
  rule: AlertRule;
  results: Array<{
    namespace: string;
    service: string;
    triggered: boolean;
    error?: string;
    no_data?: boolean;
    env?: Record<string, number | string | null> | null;
  }> | null;
};

export type SchemaColumn = {
  name: string;
  type: string;
  description?: string;
  sql_type?: string;
  values?: Array<{ value: string; count?: number }>;
};

export type TelemetrySchema = {
  signals: Record<
    string,
    {
      columns: SchemaColumn[];
      attributes?: Array<{ key: string; scope: string; type: string; count?: number }>;
    }
  >;
  sql_relations?: Record<string, { description?: string; columns: SchemaColumn[] }>;
  services?: Array<{ value: string; count?: number }>;
  measures?: string[];
  buckets?: string[];
};

export type AuthStatus = {
  setup_required: boolean;
  auth_enabled: boolean;
  auth_mode: "local" | "oidc";
  agent_available: boolean;
  smtp_configured: boolean;
  self_signup: boolean;
  account_ownership: string;
};

export type Viewer = {
  id: string;
  email: string;
  display_name: string;
  status: "active" | "suspended";
  role: string;
};

export type AgentThreadSummary = {
  id: string;
  title: string;
  updated_at: string;
};

export type AgentThreadPage = {
  items: AgentThreadSummary[];
  next_cursor: string | null;
};
