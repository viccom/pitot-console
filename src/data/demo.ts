import type { Message } from "@ag-ui/client";
import type {
  AlertEvent,
  AlertRule,
  AuthStatus,
  Column,
  DashboardRecord,
  DashboardSpec,
  DashboardSummary,
  EmailOptions,
  Frame,
  LogEntry,
  PanelResult,
  Result,
  RuleTest,
  SchemaColumn,
  SpanExtras,
  TelemetrySchema,
  TraceDetail,
  TraceSpan,
  VersionInfo,
} from "@/api/types";
import type { LogRow, OutlierRow } from "@/lib/frame";
import type { DashboardPanelBody, ServiceMapEdge, ServiceMapNode } from "@/lib/dashboard-model";

export const DEMO_TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
export const DEMO_DASHBOARD_ID = "checkout-overview";
export const DEMO_THREAD_ID = "th_01J9F2K8X4Z6";
export const DEMO_SERVICE_TRACE_ID = "9c1e8a4b7d2f3c5e9a1b8d4f7c2e9f21";

const TRACE_BASE = Date.parse("2026-12-22T14:31:08.000+08:00");
const LOG_BASE = Date.parse("2026-12-22T14:30:58.412+08:00");
const UPDATED_AT = "2026-12-22T14:31:00+08:00";

const isoAfterTrace = (ms: number) => new Date(TRACE_BASE + ms).toISOString();
const isoBeforeLog = (ms: number) => new Date(LOG_BASE + ms).toISOString();

export const demoAuthStatus: AuthStatus = {
  setup_required: false,
  auth_enabled: true,
  auth_mode: "local",
  agent_available: false,
  smtp_configured: false,
  self_signup: false,
  account_ownership: "local",
};

function column(name: string, type: Column["type"], role: Column["role"], unit?: string): Column {
  return { name, type, role, ...(unit ? { unit } : {}) };
}

/* ------------------------------ Dashboard ------------------------------ */

export const demoDashboardSpec: DashboardSpec = {
  version: 1,
  name: "Checkout Overview",
  description:
    "Checkout SLOs, payment health, and the latest error trail. Variables and the time range carry into Explore, Logs, and Traces.",
  time: { range: "1h", refresh: "30s" },
  variables: [
    { name: "namespace", kind: "custom", options: ["shop"], value: "shop" },
    {
      name: "service",
      kind: "query",
      from: "spans",
      field: "service",
      value: "checkout",
      default: "checkout",
    },
    { name: "env", kind: "custom", options: ["prod", "staging"], value: "prod" },
  ],
  annotations: { deploys: true, anomalies: true },
  panels: [
    {
      id: "request_rate",
      title: "Request rate",
      description: "Requests per second across services",
      viz: "timeseries",
      width: 8,
      height: "m",
      unit: "per_second",
      query: { from: "spans", measures: ["count()"], bucket: "auto", by: ["service"] },
      options: { style: "area", legend: "auto" },
    },
    {
      id: "error_rate",
      title: "Error rate",
      description: "Share of spans with an error status",
      viz: "stat",
      width: 4,
      height: "m",
      unit: "percent",
      better: "lower",
      thresholds: [{ value: 0.01, status: "bad", label: "threshold 1.0%" }],
      query: { from: "spans", measures: ["error_rate()"], bucket: "auto" },
    },
    {
      id: "p95_latency",
      title: "P95 latency",
      description: "95th percentile span duration",
      viz: "timeseries",
      width: 6,
      height: "m",
      unit: "ms",
      better: "lower",
      thresholds: [{ value: 500, status: "bad", label: "SLO 500ms" }],
      query: { from: "spans", measures: ["p95(duration_ms)"], bucket: "auto" },
    },
    {
      id: "service_map",
      title: "Service map",
      description: "Request flow and health by service",
      viz: "service_map",
      width: 6,
      height: "m",
      query: { from: "spans", measures: ["count()"], by: ["service"] },
    },
    {
      id: "top_operations",
      title: "Top operations",
      description: "Most frequent operations in the window",
      viz: "bar",
      width: 5,
      height: "s",
      query: { from: "spans", measures: ["count()"], by: ["operation"], sort: "count() desc", limit: 5 },
    },
    {
      id: "recent_errors",
      title: "Recent errors",
      description: "Latest error logs correlated with traces",
      viz: "logs",
      width: 7,
      height: "s",
      query: { from: "logs", where: ["severity >= 'ERROR'"], limit: 8 },
    },
  ],
};

export const demoDashboardRecord: DashboardRecord = {
  id: DEMO_DASHBOARD_ID,
  name: demoDashboardSpec.name,
  description: demoDashboardSpec.description ?? "",
  is_default: true,
  version: 12,
  spec: demoDashboardSpec,
  created_at: "2026-11-18T09:12:00+08:00",
  updated_at: UPDATED_AT,
};

export const demoDashboardSummaries: DashboardSummary[] = [
  {
    id: DEMO_DASHBOARD_ID,
    name: "Checkout Overview",
    description: demoDashboardSpec.description ?? "",
    is_default: true,
    version: 12,
    panel_count: 6,
    updated_at: UPDATED_AT,
  },
  {
    id: "payments-slo",
    name: "Payments SLO",
    description: "Payment provider latency, error budget, and retries.",
    is_default: false,
    version: 4,
    panel_count: 7,
    updated_at: "2026-12-21T18:05:00+08:00",
  },
];

export const demoDashboardVersions: VersionInfo[] = [
  {
    version: 12,
    author_kind: "user",
    author_id: "ops@acme.dev",
    message: "Adjusted error threshold",
    created_at: "2026-12-22T14:12:00+08:00",
  },
  {
    version: 11,
    author_kind: "agent",
    author_id: "pitot-agent",
    message: "Added payment latency panel",
    created_at: "2026-12-21T16:40:00+08:00",
  },
  { version: 10, author_kind: "system", message: "Initial import", created_at: "2026-12-18T10:00:00+08:00" },
];

const requestRateLabels = [
  "13:45",
  "13:50",
  "13:55",
  "14:00",
  "14:05",
  "14:10",
  "14:15",
  "14:20",
  "14:25",
  "14:30",
];
const requestRateCurrent = [980, 1040, 1010, 1120, 1080, 1160, 1210, 1190, 1240, 1284];
const requestRatePrevious = [920, 960, 980, 1000, 1020, 1040, 1050, 1080, 1090, 1120];
const p95Labels = ["13:45", "13:50", "13:55", "14:00", "14:05", "14:10", "14:15", "14:20", "14:25", "14:30"];
const p95Values = [320, 335, 328, 352, 344, 380, 372, 410, 398, 412];
const p95Previous = [300, 310, 305, 320, 325, 340, 338, 355, 350, 370];

const serviceMapNodes: ServiceMapNode[] = [
  { id: "gateway", label: "gateway", meta: "1.2k req/s", status: "ok", x: 14, y: 74, width: 102 },
  { id: "checkout", label: "checkout", meta: "2.4% err", status: "warn", x: 164, y: 24, width: 112 },
  { id: "cart", label: "cart", meta: "842 req/s", status: "ok", x: 164, y: 120, width: 96 },
  { id: "payments", label: "payments", meta: "504 · 9.3% err", status: "bad", x: 324, y: 70, width: 126 },
];

const serviceMapEdges: ServiceMapEdge[] = [
  { from: "gateway", to: "checkout" },
  { from: "gateway", to: "cart" },
  { from: "checkout", to: "payments", alert: true },
];

export const demoDashboardPanelBodies: Record<string, DashboardPanelBody> = {
  request_rate: {
    kind: "timeseries",
    labels: requestRateLabels,
    series: [{ name: "requests", values: requestRateCurrent }],
    previous: requestRatePrevious,
    valueLabel: "1,284 req/s",
    footerLeft: "Auto refresh · 30s",
    footerRight: "1,284",
  },
  error_rate: {
    kind: "stat",
    value: "2.4%",
    delta: "▲ 1.8 pp",
    deltaTone: "bad",
    badge: { tone: "warning", text: "threshold 1.0%" },
    caption: "p95 SLO 1.0% · 12 error spans/min",
    sparkline: [1.2, 1.4, 1.3, 1.6, 1.5, 1.9, 1.8, 2.3, 2.2, 2.8, 3.1, 2.4],
    footerLeft: "Live",
    footerRight: "▲ 0.8%",
    footerBadge: { tone: "danger", text: "+0.8%" },
  },
  p95_latency: {
    kind: "timeseries",
    labels: p95Labels,
    series: [{ name: "p95", values: p95Values }],
    previous: p95Previous,
    valueLabel: "412 ms",
    threshold: { value: 500, label: "SLO 500ms" },
    footerLeft: "Updated just now",
    footerRight: "threshold 500ms",
  },
  service_map: {
    kind: "service_map",
    nodes: serviceMapNodes,
    edges: serviceMapEdges,
    footerLeft: "shop",
    footerRight: "4 services · 3 edges",
  },
  top_operations: {
    kind: "bars",
    rows: [
      { label: "GET /checkout", value: 542, display: "542" },
      { label: "POST /cart", value: 361, display: "361" },
      { label: "POST /payments/charge", value: 231, display: "231" },
      { label: "GET /search", value: 150, display: "150" },
      { label: "GET /health", value: 74, display: "74" },
    ],
  },
  recent_errors: {
    kind: "log_list",
    rows: [
      { time: "14:30:58", severity: "ERROR", message: "payment timeout after 3000ms" },
      { time: "14:30:42", severity: "ERROR", message: "upstream 504 from payments" },
      { time: "14:29:17", severity: "WARN", message: "retry budget exhausted for charge" },
      { time: "14:28:03", severity: "WARN", message: "cart cache miss ratio above 20%" },
    ],
  },
};

/* ------------------------------- Explore ------------------------------- */

function schemaColumn(name: string, type: string, values?: string[]): SchemaColumn {
  return { name, type, ...(values ? { values: values.map((value) => ({ value })) } : {}) };
}

export const demoSchema: TelemetrySchema = {
  signals: {
    spans: {
      columns: [
        schemaColumn("service", "string", ["checkout", "cart", "payments", "search", "gateway"]),
        schemaColumn("operation", "string"),
        schemaColumn("duration_ms", "number"),
        schemaColumn("status", "string", ["STATUS_CODE_OK", "STATUS_CODE_ERROR"]),
        schemaColumn("start_time", "time"),
        schemaColumn("trace_id", "string"),
        schemaColumn("attributes", "map"),
      ],
      attributes: [
        { key: "http.method", scope: "span", type: "string", count: 542 },
        { key: "http.route", scope: "span", type: "string", count: 542 },
        { key: "error.type", scope: "span", type: "string", count: 31 },
      ],
    },
    logs: {
      columns: [
        schemaColumn("time", "time"),
        schemaColumn("severity", "string", ["INFO", "WARN", "ERROR"]),
        schemaColumn("service", "string", ["checkout", "cart", "payments", "gateway"]),
        schemaColumn("body", "string"),
        schemaColumn("trace_id", "string"),
        schemaColumn("span_id", "string"),
        schemaColumn("attributes", "map"),
      ],
    },
    metrics: {
      columns: [
        schemaColumn("name", "string"),
        schemaColumn("value", "number"),
        schemaColumn("unit", "string"),
        schemaColumn("service", "string"),
      ],
    },
  },
  services: [
    { value: "checkout", count: 542 },
    { value: "cart", count: 361 },
    { value: "payments", count: 273 },
  ],
  measures: ["count()", "error_rate()", "p50(duration_ms)", "p95(duration_ms)", "p99(duration_ms)"],
  buckets: ["auto", "1m", "5m", "15m", "1h"],
};

export const demoExploreFrame: Frame = {
  columns: [
    column("operation", "string", "dimension"),
    column("service", "string", "dimension"),
    column("requests", "number", "measure"),
    column("p95_ms", "number", "measure", "ms"),
    column("errors", "number", "measure"),
  ],
  values: [
    ["GET /checkout", "POST /cart", "POST /payments/charge", "GET /search", "GET /health", "POST /refund"],
    ["checkout", "cart", "payments", "search", "gateway", "payments"],
    [542, 361, 231, 150, 74, 42],
    [412, 188, 624, 96, 11, 540],
    [31, 12, 24, 2, 0, 5],
  ],
  rows: 6,
  totals: [null, null, 1400, 624, 74],
};

export const demoExploreSql =
  "SELECT service, operation, count() AS requests, p95(duration_ms) AS p95_ms, count_if(status = 'STATUS_CODE_ERROR') AS errors\n" +
  "FROM spans\nWHERE service = 'checkout' AND status = 'STATUS_CODE_ERROR'\n  AND $__timeFilter(start_time)\n" +
  "GROUP BY service, operation\nORDER BY requests DESC\nLIMIT 10;";

export const demoExploreResult: PanelResult = {
  id: "explore",
  status: "ok",
  frame: demoExploreFrame,
  sql: demoExploreSql,
  elapsed_ms: 184,
};

export const demoExploreOutliers: OutlierRow[] = [
  { label: "POST /payments/charge", currentShare: 0.74, baselineShare: 0.18, delta: 0.56 },
  { label: "status = 504", currentShare: 0.61, baselineShare: 0.03, delta: 0.58 },
  { label: "region = us-east-1", currentShare: 0.52, baselineShare: 0.31, delta: 0.21 },
];

export const demoRecentQueries: Array<{ text: string; time: string }> = [
  { text: 'service = "checkout" and status = "error"', time: "12:31" },
  { text: "p95(duration_ms) by operation", time: "12:18" },
  { text: "severity >= warn | count()", time: "11:54" },
];

/* --------------------------------- Logs -------------------------------- */

export type DemoLog = LogRow & {
  attributes: Record<string, unknown>;
  resource: Record<string, unknown>;
  scope: string;
};

function demoLog(
  date: string,
  severity: string,
  service: string,
  body: string,
  traceId: string,
  spanId: string,
  attributes: Record<string, unknown>,
  resource: Record<string, unknown>,
): DemoLog {
  const time = Date.parse(date);
  return {
    time,
    timeLabel:
      new Date(time).toLocaleTimeString("en-GB", { hour12: false }) +
      "." +
      String(new Date(time).getMilliseconds()).padStart(3, "0"),
    severity,
    service,
    body,
    trace_id: traceId,
    span_id: spanId,
    namespace: "shop",
    attributes,
    resource,
    scope: `${service}.runtime`,
    raw: { time, severity, service, body, trace_id: traceId, span_id: spanId, namespace: "shop" },
  };
}

export const demoLogs: DemoLog[] = [
  demoLog(
    "2026-12-22T14:30:58.412+08:00",
    "ERROR",
    "checkout",
    "payment timeout after 3000ms (route=/checkout)",
    DEMO_TRACE_ID,
    "00f067aa0ba902b7",
    { "http.route": "/checkout", "http.response.status_code": 504, "error.type": "timeout" },
    { "service.name": "checkout", "host.name": "checkout-7d9c4", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:30:58.415+08:00",
    "ERROR",
    "payments",
    "upstream 504 from payment gateway",
    DEMO_TRACE_ID,
    "1a2b3c4d5e6f7a8b",
    { "rpc.system": "grpc", "rpc.service": "payments.PaymentService", error: true },
    { "service.name": "payments", "host.name": "payments-6b7f9", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:30:58.421+08:00",
    "WARN",
    "checkout",
    "retry budget exhausted for charge",
    DEMO_TRACE_ID,
    "4f8a2c1d9b7e6a30",
    { attempts: 3, backoff_ms: "250, 500, 1000" },
    { "service.name": "checkout", "host.name": "checkout-7d9c4", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:30:42.087+08:00",
    "ERROR",
    "checkout",
    "upstream 504 from payments/charge",
    DEMO_TRACE_ID,
    "00f067aa0ba902b7",
    { "http.response.status_code": 504, duration_ms: 612 },
    { "service.name": "checkout", "host.name": "checkout-7d9c4", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:29:17.650+08:00",
    "WARN",
    "cart",
    "retry budget exhausted for charge",
    "",
    "",
    { attempts: 3, backoff_ms: "250, 500, 1000" },
    { "service.name": "cart", "host.name": "cart-58f8c", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:28:03.194+08:00",
    "WARN",
    "cart",
    "cart cache miss ratio above 20%",
    "",
    "",
    { observed: 0.27, threshold: 0.2 },
    { "service.name": "cart", "host.name": "cart-58f8c", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:27:41.013+08:00",
    "INFO",
    "gateway",
    "GET /checkout 200 42ms",
    DEMO_TRACE_ID,
    "a1b2c3d4e5f60718",
    { "http.route": "/checkout", "http.response.status_code": 200 },
    { "service.name": "gateway", "host.name": "gateway-7d9c4", "deployment.environment": "prod" },
  ),
  demoLog(
    "2026-12-22T14:26:19.500+08:00",
    "INFO",
    "checkout",
    "order confirmed (order_id=ord_01J9F2G2P7)",
    DEMO_TRACE_ID,
    "b2c3d4e5f6071829",
    { "order.id": "ord_01J9F2G2P7", "http.route": "/checkout" },
    { "service.name": "checkout", "host.name": "checkout-7d9c4", "deployment.environment": "prod" },
  ),
];

export type LogDistributionBucket = { info: number; warn: number; error: number };

export const demoLogDistribution: LogDistributionBucket[] = Array.from({ length: 36 }, (_, index) => {
  const wave = Math.sin(index / 3.2) * 0.36 + 0.64;
  const incident = index >= 25 ? 1.8 : 1;
  const info = Math.max(3, Math.round(96 * wave));
  const warn = Math.max(0, Math.round((10 + (index % 5) * 4) * wave * incident));
  const error =
    index >= 23 ? Math.max(1, Math.round((2 + (index - 23) * 5.5) * wave)) : index % 9 === 0 ? 1 : 0;
  return { info, warn, error };
});

export const demoLogPattern = {
  count: 74,
  title: "Payment timeout cluster",
  text: "74 errors share the same template over 12 minutes; 92% started after the payments deploy at 14:18.",
};

/* --------------------------------- Trace ------------------------------- */

const demoSpans: TraceSpan[] = [
  {
    span_id: "7c9d2e4f1a0b3c5d",
    service: "checkout",
    operation: "GET /checkout",
    kind: "server",
    start: isoAfterTrace(0),
    duration_ms: 1240,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "7b2d1d0a6e5c9b11",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "auth",
    operation: "auth.verify",
    kind: "internal",
    start: isoAfterTrace(12),
    duration_ms: 42,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "9d3b4e5f6a7c8b12",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "cart",
    operation: "cart.load",
    kind: "client",
    start: isoAfterTrace(62),
    duration_ms: 86,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "c4d5e6f7a8b9c0d1",
    parent_span_id: "9d3b4e5f6a7c8b12",
    service: "cart",
    operation: "redis.get",
    kind: "client",
    start: isoAfterTrace(70),
    duration_ms: 24,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "2f3a4b5c6d7e8f90",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "checkout",
    operation: "validate.cart",
    kind: "internal",
    start: isoAfterTrace(154),
    duration_ms: 12,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "4f8a2c1d9b7e6a30",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "payments",
    operation: "payments.charge",
    kind: "client",
    start: isoAfterTrace(174),
    duration_ms: 612,
    status: "STATUS_CODE_ERROR",
    status_message: "upstream timeout after 3000ms",
  },
  {
    span_id: "e6f7a8b9c0d1e2f3",
    parent_span_id: "4f8a2c1d9b7e6a30",
    service: "payments",
    operation: "payment.authorize",
    kind: "internal",
    start: isoAfterTrace(198),
    duration_ms: 580,
    status: "STATUS_CODE_ERROR",
    status_message: "gateway timeout",
  },
  {
    span_id: "1a2b3c4d5e6f7a8b",
    parent_span_id: "e6f7a8b9c0d1e2f3",
    service: "payments",
    operation: "POST /charge",
    kind: "client",
    start: isoAfterTrace(224),
    duration_ms: 540,
    status: "STATUS_CODE_ERROR",
    status_message: "504 Gateway Timeout",
  },
  {
    span_id: "5c6d7e8f9a0b1c2d",
    parent_span_id: "1a2b3c4d5e6f7a8b",
    service: "payments",
    operation: "http.client",
    kind: "client",
    start: isoAfterTrace(250),
    duration_ms: 490,
    status: "STATUS_CODE_ERROR",
    status_message: "upstream timeout",
  },
  {
    span_id: "3d4e5f6a7b8c9d0e",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "inventory",
    operation: "inventory.reserve",
    kind: "client",
    start: isoAfterTrace(842),
    duration_ms: 92,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "2b3c4d5e6f7a8b9c",
    parent_span_id: "7c9d2e4f1a0b3c5d",
    service: "checkout",
    operation: "order.save",
    kind: "internal",
    start: isoAfterTrace(966),
    duration_ms: 74,
    status: "STATUS_CODE_OK",
  },
  {
    span_id: "6e7f8a9b0c1d2e3f",
    parent_span_id: "2b3c4d5e6f7a8b9c",
    service: "checkout",
    operation: "order.persist",
    kind: "client",
    start: isoAfterTrace(980),
    duration_ms: 46,
    status: "STATUS_CODE_OK",
  },
];

const demoCorrelatedLogs: LogEntry[] = [
  {
    time: isoBeforeLog(0),
    severity: "ERROR",
    service: "checkout",
    body: "payment timeout after 3000ms (route=/checkout)",
    trace_id: DEMO_TRACE_ID,
    span_id: "00f067aa0ba902b7",
  },
  {
    time: isoBeforeLog(3),
    severity: "ERROR",
    service: "payments",
    body: "upstream 504 from payment gateway",
    trace_id: DEMO_TRACE_ID,
    span_id: "1a2b3c4d5e6f7a8b",
  },
  {
    time: isoBeforeLog(9),
    severity: "WARN",
    service: "checkout",
    body: "retry budget exhausted for charge",
    trace_id: DEMO_TRACE_ID,
    span_id: "4f8a2c1d9b7e6a30",
  },
];

export const demoTrace: Result<TraceDetail> = {
  summary: "Checkout request timed out while authorizing payment at the upstream gateway.",
  provenance: { window: "1h", generated_at: UPDATED_AT, complete: true },
  data: {
    trace_id: DEMO_TRACE_ID,
    duration_ms: 1240,
    has_error: true,
    services: ["checkout", "auth", "cart", "inventory", "payments"],
    spans: demoSpans,
    logs: demoCorrelatedLogs,
    span_count: demoSpans.length,
    service_count: 5,
    truncated: false,
  },
};

export const demoSpanExtras: Record<string, SpanExtras> = {
  "4f8a2c1d9b7e6a30": {
    attributes: {
      "http.method": "POST",
      "http.route": "/payments/charge",
      "rpc.system": "grpc",
      error: true,
      "error.message": "upstream timeout after 3000ms",
    },
    resource: { "service.name": "payments", "host.name": "payments-6b7f9", "deployment.environment": "prod" },
    events: [
      { offset_ns: 0, name: "request.start", attributes: { attempt: 1 } },
      { offset_ns: 4_000_000, name: "retry.scheduled", attributes: { backoff_ms: 250 } },
      { offset_ns: 612_000_000, name: "request.timeout", attributes: { status_code: 504 } },
    ],
    scope: "pitot.http",
  },
  "1a2b3c4d5e6f7a8b": {
    attributes: {
      "http.method": "POST",
      "http.route": "/charge",
      "http.response.status_code": 504,
      "error.message": "504 Gateway Timeout",
    },
    resource: { "service.name": "payments", "host.name": "payments-6b7f9", "deployment.environment": "prod" },
    events: [
      { offset_ns: 0, name: "http.request", attributes: { method: "POST" } },
      { offset_ns: 540_000_000, name: "http.timeout", attributes: { timeout_ms: 3000 } },
    ],
    scope: "pitot.http",
  },
  "7c9d2e4f1a0b3c5d": {
    attributes: { "http.method": "GET", "http.route": "/checkout", "http.response.status_code": 504 },
    resource: { "service.name": "checkout", "host.name": "checkout-7d9c4", "deployment.environment": "prod" },
    events: [
      { offset_ns: 0, name: "request.received", attributes: {} },
      { offset_ns: 1_240_000_000, name: "request.completed", attributes: { status: 504 } },
    ],
    scope: "pitot.http",
  },
};

/* -------------------------------- Alerts ------------------------------- */

const ruleBase = {
  for_seconds: 60,
  cooldown_s: 300,
  repeat_interval_s: 3600,
  notify_on_resolve: true,
  created_at: "2026-12-10T09:00:00+08:00",
  updated_at: "2026-12-22T14:20:00+08:00",
};

export const demoAlertRules: AlertRule[] = [
  {
    ...ruleBase,
    id: "rule_checkout_errors",
    name: "Checkout errors",
    description: "Error rate > 5% and throughput > 10/s",
    enabled: true,
    namespace: "shop",
    service: "checkout",
    expression: "error_rate > 0.05 && throughput > 10",
    webhook_url: "https://hooks.acme.dev/pitot/checkout",
    email_recipients: ["oncall@acme.dev", "payments@acme.dev"],
    primary_variable: "error_rate",
    variables: ["error_rate", "throughput"],
    email_status: "sent",
  },
  {
    ...ruleBase,
    id: "rule_payment_p95",
    name: "Payment p95 latency",
    description: "p95 > 700ms for 2 minutes",
    enabled: true,
    namespace: "shop",
    service: "payments",
    expression: "p95 > 700",
    for_seconds: 120,
    webhook_url: "",
    email_recipients: ["payments@acme.dev"],
    primary_variable: "p95",
    variables: ["p95"],
    email_status: "sent",
  },
  {
    ...ruleBase,
    id: "rule_traffic_drop",
    name: "Traffic drop",
    description: "Traffic down 40% from baseline",
    enabled: false,
    namespace: "",
    service: "",
    expression: "throughput < baseline * 0.6",
    for_seconds: 300,
    cooldown_s: 900,
    repeat_interval_s: 7200,
    notify_on_resolve: false,
    webhook_url: "",
    email_recipients: [],
    primary_variable: "throughput",
    variables: ["throughput"],
    email_status: "suppressed",
  },
];

export const demoAlertEvents: AlertEvent[] = [
  {
    id: "alert_firing_checkout",
    rule_id: "rule_checkout_errors",
    namespace: "shop",
    service: "checkout",
    state: "firing",
    value: 0.093,
    fired_at: "2026-12-22T14:30:58+08:00",
    last_evaluated_at: "2026-12-22T14:31:00+08:00",
    last_delivery_status: "sent",
    last_delivery_at: "2026-12-22T14:30:59+08:00",
    created_at: "2026-12-22T14:30:58+08:00",
  },
  {
    id: "alert_pending_latency",
    rule_id: "rule_payment_p95",
    namespace: "shop",
    service: "payments",
    state: "pending",
    value: 0.412,
    last_evaluated_at: "2026-12-22T14:31:00+08:00",
    created_at: "2026-12-22T14:29:00+08:00",
  },
  ...Array.from({ length: 12 }, (_, index): AlertEvent => {
    const firingAt = new Date(Date.parse("2026-12-22T13:00:00+08:00") - index * 47 * 60_000);
    const resolvedAt = new Date(firingAt.getTime() + (8 + index * 2) * 60_000);
    const rule = index % 2 === 0 ? demoAlertRules[1] : demoAlertRules[2];
    return {
      id: `alert_resolved_${index + 1}`,
      rule_id: rule.id,
      namespace: rule.namespace || "shop",
      service: rule.service || "checkout",
      state: "resolved",
      value: index % 2 === 0 ? 0.412 : -0.08,
      fired_at: firingAt.toISOString(),
      resolved_at: resolvedAt.toISOString(),
      last_evaluated_at: resolvedAt.toISOString(),
      last_delivery_status: index % 3 === 0 ? "suppressed" : "sent",
      last_delivery_at: firingAt.toISOString(),
      created_at: firingAt.toISOString(),
    };
  }),
];

export const demoEmailOptions: EmailOptions = {
  available: true,
  default_destination: true,
  max_recipients: 10,
  hourly_limit: 20,
};

export const demoNamespaces = ["shop", "billing"];
export const demoServices = ["checkout", "cart", "payments", "search", "gateway", "inventory"];

export function demoRuleTest(rule: AlertRule): RuleTest {
  if (rule.expression.includes("error_rate")) {
    return {
      rule,
      results: [
        {
          namespace: rule.namespace ?? "shop",
          service: rule.service || "checkout",
          triggered: true,
          env: { error_rate: 0.093, throughput: 1284 },
        },
        {
          namespace: rule.namespace ?? "shop",
          service: "cart",
          triggered: false,
          env: { error_rate: 0.011, throughput: 842 },
        },
        {
          namespace: rule.namespace ?? "shop",
          service: "payments",
          triggered: false,
          no_data: true,
          env: null,
        },
      ],
    };
  }
  if (rule.expression.includes("p95")) {
    return {
      rule,
      results: [
        {
          namespace: rule.namespace ?? "shop",
          service: "payments",
          triggered: false,
          env: { p95: 412, throughput: 842 },
        },
        {
          namespace: rule.namespace ?? "shop",
          service: "checkout",
          triggered: false,
          env: { p95: 380, throughput: 1284 },
        },
        {
          namespace: rule.namespace ?? "shop",
          service: "search",
          triggered: false,
          no_data: true,
          env: null,
        },
      ],
    };
  }
  if (rule.expression.includes("throughput")) {
    return {
      rule,
      results: [
        {
          namespace: "shop",
          service: "checkout",
          triggered: false,
          env: { throughput: 1284, throughput_delta: -8 },
        },
        {
          namespace: "shop",
          service: "cart",
          triggered: false,
          env: { throughput: 842, throughput_delta: 2 },
        },
        { namespace: "shop", service: "payments", triggered: false, no_data: true, env: null },
      ],
    };
  }
  return {
    rule,
    results: [
      {
        namespace: rule.namespace ?? "shop",
        service: rule.service || "checkout",
        triggered: true,
        env: { throughput: 1284, throughput_delta: -8 },
      },
      {
        namespace: rule.namespace ?? "shop",
        service: "cart",
        triggered: false,
        env: { throughput: 842, throughput_delta: 2 },
      },
      {
        namespace: rule.namespace ?? "shop",
        service: "payments",
        triggered: false,
        no_data: true,
        env: null,
      },
    ],
  };
}

/* --------------------------------- Chat -------------------------------- */

export const demoAgentThreads = [
  { id: DEMO_THREAD_ID, title: "Checkout error spike", updated_at: "2026-12-22T14:31:00+08:00" },
  { id: "th_01J9F2K8X5A1", title: "P99 latency regression", updated_at: "2026-12-22T11:20:00+08:00" },
];

export const demoChatMessages: Message[] = [
  { id: "msg-user-1", role: "user", content: "Why did checkout errors spike in the last hour?" },
  {
    id: "msg-assistant-1",
    role: "assistant",
    content:
      "Checkout errors rose to **2.4%** over the last hour, up 1.8 percentage points from the previous period. The increase started at **14:24** and correlates with `payments.charge` timing out at the upstream gateway.\n\n- **Primary contributor:** `POST /payments/charge` (74% of the error delta)\n- **Affected trace:** `4bf92f35…4736` — `payments.charge` took 612 ms and returned 504\n- **Blast radius:** checkout p95 is 412 ms, while payments p95 reached 624 ms\n\nI prepared a dashboard panel for the payment latency path so you can keep tracking it.",
  },
];

export const demoChatSteps = [
  { title: "Queried error rate by service", meta: "1h · 5 services · 1,400 spans", warn: false },
  { title: "Compared with the previous period", meta: "BubbleUp · payments.charge +56 pp", warn: false },
  { title: "Inspected slowest traces", meta: "Trace 4bf92f35…4736 · 3 error spans", warn: false },
  { title: "Searched correlated logs", meta: "74 matching logs · payment timeout", warn: false },
];

export const demoChatReceipt = {
  dashboardName: "Checkout errors",
  version: 5,
  changes: "added p95 panel and error-rate threshold",
  href: `/dashboards/${DEMO_DASHBOARD_ID}`,
};

export const demoChatSources = [
  { key: "trace", href: `/traces/${DEMO_TRACE_ID}` },
  { key: "logs", href: "/logs?q=service%3Acheckout%20severity%3E%3Dwarn" },
  { key: "dashboard", href: `/dashboards/${DEMO_DASHBOARD_ID}` },
  { key: "insight", href: "/explore?q=service%20%3D%20%22checkout%22%20and%20status%20%3D%20%22error%22" },
];

export const demoChatSession = {
  threadId: DEMO_THREAD_ID,
  threadTitle: "Checkout error spike",
  range: "1h",
  service: "checkout",
  permissions: "Read telemetry · write dashboards",
  linkedDashboard: "Checkout Overview",
  linkedHref: `/dashboards/${DEMO_DASHBOARD_ID}`,
  mcp: "streamable HTTP",
};

export const demoExploreNotice = "1 notice · status = error matches STATUS_CODE_ERROR";
