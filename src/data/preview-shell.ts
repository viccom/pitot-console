import type { AgentThreadSummary, DashboardSummary, TelemetrySchema } from "@/api/types";

export const PREVIEW_DASHBOARD_ID = "checkout-overview";
export const PREVIEW_TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

export const previewDashboardSummaries: DashboardSummary[] = [
  {
    id: PREVIEW_DASHBOARD_ID,
    name: "Checkout Overview",
    description: "Checkout SLOs, payment health, and the latest error trail.",
    is_default: true,
    version: 12,
    panel_count: 6,
    updated_at: "2026-12-22T14:31:00+08:00",
  },
];

export const previewAgentThreads: AgentThreadSummary[] = [
  {
    id: "th_01J9F2K8X4Z6",
    title: "Checkout error spike",
    updated_at: "2026-12-22T14:31:00+08:00",
  },
];

export const previewSchema: TelemetrySchema = {
  signals: {
    spans: {
      columns: [
        {
          name: "service",
          type: "string",
          values: ["checkout", "cart", "payments", "search", "gateway"].map((value) => ({ value })),
        },
      ],
    },
  },
  services: [
    { value: "checkout" },
    { value: "cart" },
    { value: "payments" },
    { value: "search" },
    { value: "gateway" },
  ],
};
