import type { RouterHistory } from "@tanstack/react-router";
import { createRootRoute, createRoute, createRouter, Link, redirect } from "@tanstack/react-router";
import { lazy, useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { Viz } from "@/api/types";
import { EmptyState, LoadingState } from "@/components/DataState";
import { PageHeader } from "@/components/PageHeader";
import type { ExploreSearch, ExploreTab } from "@/pages/explore/ExplorePage";
import type { LogsSearch } from "@/pages/logs/LogsPage";
import type { TracesSearch } from "@/pages/trace/TracePage";
import { parseTimeRange, useTimeRange, type TimeRange } from "@/session/TimeRangeProvider";
import { AppShell } from "@/shell/AppShell";

const loadDashboardsIndex = () =>
  import("@/pages/dashboard/DashboardsIndexPage").then((module) => ({
    default: module.DashboardsIndexPage,
  }));
const loadNewDashboard = () =>
  import("@/pages/dashboard/NewDashboardPage").then((module) => ({
    default: module.NewDashboardPage,
  }));
const loadDashboardPage = () =>
  import("@/pages/dashboard/DashboardPage").then((module) => ({ default: module.DashboardPage }));
const loadExplorePage = () =>
  import("@/pages/explore/ExplorePage").then((module) => ({ default: module.ExplorePage }));
const loadLogsPage = () => import("@/pages/logs/LogsPage").then((module) => ({ default: module.LogsPage }));
const loadTracePage = () => import("@/pages/trace/TracePage");
const loadTracesIndex = () => loadTracePage().then((module) => ({ default: module.TracesIndexPage }));
const loadTraceDetail = () => loadTracePage().then((module) => ({ default: module.TraceDetailPage }));
const loadAlertsPage = () =>
  import("@/pages/alerts/AlertsPage").then((module) => ({ default: module.AlertsPage }));
const loadChatPage = () => import("@/pages/chat/ChatPage").then((module) => ({ default: module.ChatPage }));
const loadSettingsPage = () =>
  import("@/pages/settings/SettingsPage").then((module) => ({ default: module.SettingsPage }));

const DashboardsIndexPage = lazy(loadDashboardsIndex);
const NewDashboardPage = lazy(loadNewDashboard);
const DashboardPage = lazy(loadDashboardPage);
const ExplorePage = lazy(loadExplorePage);
const LogsPage = lazy(loadLogsPage);
const TracesIndexPage = lazy(loadTracesIndex);
const TraceDetailPage = lazy(loadTraceDetail);
const AlertsPage = lazy(loadAlertsPage);
const ChatPage = lazy(loadChatPage);
const SettingsPage = lazy(loadSettingsPage);

const exploreTabs: ExploreTab[] = ["query", "builder", "sql"];
const validViz: Viz[] = [
  "stat",
  "gauge",
  "timeseries",
  "bar",
  "table",
  "text",
  "heatmap",
  "histogram",
  "scatter",
  "state_timeline",
  "logs",
  "log_patterns",
  "traces",
  "service_map",
  "health",
];

function parseExploreSearch(raw: Record<string, unknown>): ExploreSearch {
  const search: ExploreSearch = {};
  if (typeof raw.q === "string" && raw.q) search.q = raw.q;
  if (typeof raw.sql === "string" && raw.sql) search.sql = raw.sql;
  if (typeof raw.tab === "string" && exploreTabs.includes(raw.tab as ExploreTab))
    search.tab = raw.tab as ExploreTab;
  if (typeof raw.viz === "string" && validViz.includes(raw.viz as Viz)) search.viz = raw.viz as Viz;
  search.range = parseTimeRange(raw.range);
  return search;
}

function parseLogsSearch(raw: Record<string, unknown>): LogsSearch {
  const search: LogsSearch = {};
  if (typeof raw.q === "string" && raw.q) search.q = raw.q;
  if (raw.sort === "newest" || raw.sort === "oldest") search.sort = raw.sort;
  search.range = parseTimeRange(raw.range);
  return search;
}

function parseTracesSearch(raw: Record<string, unknown>): TracesSearch {
  return {
    ...(typeof raw.q === "string" && raw.q ? { q: raw.q } : {}),
    range: parseTimeRange(raw.range),
  };
}

type ChatSearch = { prompt?: string; range?: TimeRange };

function parseChatSearch(raw: Record<string, unknown>): ChatSearch {
  return {
    ...(typeof raw.prompt === "string" && raw.prompt ? { prompt: raw.prompt } : {}),
    range: parseTimeRange(raw.range),
  };
}

function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title="404" description={t("notFound.description")} />
      <EmptyState
        title={t("notFound.title")}
        action={
          <Link className="btn primary" to="/dashboards">
            {t("notFound.action")}
          </Link>
        }
      />
    </>
  );
}

function RoutePending() {
  const { t } = useTranslation();
  return <LoadingState label={t("common.loading")} />;
}

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: NotFoundPage,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/dashboards" });
  },
});

const dashboardsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboards",
  loader: async () => {
    await loadDashboardsIndex();
  },
  component: () => <DashboardsIndexPage />,
});

const newDashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboards/new",
  loader: async () => {
    await loadNewDashboard();
  },
  component: () => <NewDashboardPage />,
});

const dashboardDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboards/$dashboardId",
  loader: async () => {
    await loadDashboardPage();
  },
  component: DashboardDetailRoute,
});

function DashboardDetailRoute() {
  const { dashboardId } = dashboardDetailRoute.useParams();
  return <DashboardPage dashboardId={dashboardId} />;
}

const exploreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/explore",
  validateSearch: parseExploreSearch,
  loader: async () => {
    await loadExplorePage();
  },
  component: ExploreRoute,
});

function ExploreRoute() {
  const search = exploreRoute.useSearch();
  const navigate = exploreRoute.useNavigate();
  const { range } = useTimeRange();
  const onSearch = useCallback(
    (next: ExploreSearch, replace?: boolean) => {
      void navigate({
        to: "/explore",
        search: { ...next, range: next.range ?? search.range ?? range },
        replace,
      });
    },
    [navigate, range, search.range],
  );
  return <ExplorePage search={search} onSearch={onSearch} />;
}

const logsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/logs",
  validateSearch: parseLogsSearch,
  loader: async () => {
    await loadLogsPage();
  },
  component: LogsRoute,
});

function LogsRoute() {
  const search = logsRoute.useSearch();
  const navigate = logsRoute.useNavigate();
  const { range } = useTimeRange();
  const onSearch = useCallback(
    (next: LogsSearch, replace?: boolean) => {
      void navigate({
        to: "/logs",
        search: { ...next, range: next.range ?? search.range ?? range },
        replace,
      });
    },
    [navigate, range, search.range],
  );
  return <LogsPage search={search} onSearch={onSearch} />;
}

const tracesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/traces",
  validateSearch: parseTracesSearch,
  loader: async () => {
    await loadTracesIndex();
  },
  component: TracesRoute,
});

function TracesRoute() {
  const search = tracesRoute.useSearch();
  return <TracesIndexPage search={search} />;
}

const traceDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/traces/$traceId",
  loader: async () => {
    await loadTraceDetail();
  },
  component: TraceDetailRoute,
});

function TraceDetailRoute() {
  const { traceId } = traceDetailRoute.useParams();
  return <TraceDetailPage key={traceId} traceId={traceId} />;
}

const alertsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/alerts",
  loader: async () => {
    await loadAlertsPage();
  },
  component: () => <AlertsPage />,
});

const chatIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/chat",
  validateSearch: parseChatSearch,
  loader: async () => {
    await loadChatPage();
  },
  component: ChatIndexRoute,
});

function ChatIndexRoute() {
  const search = chatIndexRoute.useSearch();
  return <ChatPage prompt={search.prompt} />;
}

const chatThreadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/chat/$threadId",
  validateSearch: parseChatSearch,
  loader: async () => {
    await loadChatPage();
  },
  component: ChatThreadRoute,
});

function ChatThreadRoute() {
  const { threadId } = chatThreadRoute.useParams();
  const search = chatThreadRoute.useSearch();
  return <ChatPage threadId={threadId} prompt={search.prompt} />;
}

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  loader: async () => {
    await loadSettingsPage();
  },
  component: () => <SettingsPage />,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  dashboardsRoute,
  newDashboardRoute,
  dashboardDetailRoute,
  exploreRoute,
  logsRoute,
  tracesRoute,
  traceDetailRoute,
  alertsRoute,
  chatIndexRoute,
  chatThreadRoute,
  settingsRoute,
]);

export function createAppRouter(options: { history?: RouterHistory; basepath?: string } = {}) {
  return createRouter({
    routeTree,
    basepath: options.basepath ?? "/console",
    history: options.history,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingMs: 0,
    defaultPendingMinMs: 120,
    defaultPendingComponent: RoutePending,
  });
}

export const router = createAppRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
