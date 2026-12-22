import {
  Bell,
  ChatCircleDots,
  Compass,
  GearSix,
  ListMagnifyingGlass,
  Path,
  Plus,
  Pulse,
  PushPin,
  SquaresFour,
  X,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { getAlertSummary } from "@/api/alerts";
import { listAgentThreads } from "@/api/agent-threads";
import { listDashboards } from "@/api/dashboards";
import { previewAgentThreads, previewDashboardSummaries } from "@/data/preview-shell";
import { pinnedInvestigationHref, usePinnedInvestigation } from "@/lib/investigation";
import { useSession } from "@/session/SessionProvider";

const navItems = [
  { to: "/explore", labelKey: "nav.explore", Icon: Compass },
  { to: "/logs", labelKey: "nav.logs", Icon: ListMagnifyingGlass },
  { to: "/traces", labelKey: "nav.traces", Icon: Path },
  { to: "/dashboards", labelKey: "nav.dashboards", Icon: SquaresFour },
  { to: "/alerts", labelKey: "nav.alerts", Icon: Bell },
  { to: "/chat", labelKey: "nav.chat", Icon: ChatCircleDots },
] as const;

export function Rail({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { isLive, agentAvailable } = useSession();
  const pinned = usePinnedInvestigation();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const dashboardsQuery = useQuery({
    queryKey: ["dashboards"],
    queryFn: ({ signal }) => listDashboards(signal),
    enabled: isLive,
    staleTime: 30_000,
    retry: false,
  });
  const threadsQuery = useQuery({
    queryKey: ["agent-threads", "rail"],
    queryFn: ({ signal }) => listAgentThreads({ pageSize: 8 }, signal),
    enabled: isLive && agentAvailable,
    staleTime: 30_000,
    retry: false,
  });
  const alertSummaryQuery = useQuery({
    queryKey: ["alerting", "summary"],
    queryFn: ({ signal }) => getAlertSummary(signal),
    enabled: isLive,
    staleTime: 30_000,
    retry: false,
  });

  const dashboards = isLive ? (dashboardsQuery.data ?? []) : previewDashboardSummaries;
  const threads = isLive ? (threadsQuery.data?.items ?? []) : previewAgentThreads;
  const alertCount = isLive ? (alertSummaryQuery.data?.firing ?? 0) : 1;

  const isActive = (to: string) =>
    pathname === to || pathname.startsWith(`${to}/`) || (to === "/dashboards" && pathname === "/");

  return (
    <aside
      className={`rail${open ? " open" : ""}`}
      id="primary-navigation"
      aria-label={t("a11y.primaryNavigation")}
    >
      <div className="rail-top">
        <Link to="/dashboards" className="brand" onClick={onClose}>
          <span className="brand-mark" aria-hidden="true">
            <Pulse size={17} weight="bold" />
          </span>
          <span className="brand-name">Pitot</span>
          <span className="brand-tag">{t("brand.console")}</span>
        </Link>
        <button
          className="icon-btn rail-close"
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
        >
          <X size={16} />
        </button>
      </div>

      <nav className="nav-section" aria-label={t("a11y.primaryNav")}>
        {isLive && agentAvailable && (
          <Link to="/chat" className="nav-item" onClick={onClose}>
            <Plus size={16} aria-hidden="true" />
            <span>{t("chat.newChat")}</span>
          </Link>
        )}
        {navItems.map(({ to, labelKey, Icon }) => (
          <Link
            key={to}
            to={to}
            className={`nav-item${isActive(to) ? " active" : ""}`}
            aria-current={isActive(to) ? "page" : undefined}
            onClick={onClose}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{t(labelKey)}</span>
            {to === "/alerts" && alertCount > 0 && <span className="nav-badge">{alertCount}</span>}
          </Link>
        ))}
      </nav>

      <div className="rail-divider" />

      {pinned && (
        <div className="rail-recent">
          <div className="nav-section-label">{t("trail.pinned")}</div>
          <a href={pinnedInvestigationHref(pinned)} className="rail-recent-item" onClick={onClose}>
            <PushPin size={12} aria-hidden="true" />
            <span className="truncate">{pinned.title}</span>
          </a>
        </div>
      )}

      {(threads.length > 0 || dashboards.length > 0) && (
        <>
          {threads.length > 0 && (
            <div className="rail-recent">
              <div className="nav-section-label">{t("rail.recent")}</div>
              {threads.slice(0, 4).map((thread) => (
                <Link
                  key={thread.id}
                  to="/chat/$threadId"
                  params={{ threadId: thread.id }}
                  className={`rail-recent-item${pathname.includes(thread.id) ? " active" : ""}`}
                  onClick={onClose}
                >
                  <span className="rail-recent-dot" aria-hidden="true" />
                  <span className="truncate">{thread.title || t("chat.untitledThread")}</span>
                </Link>
              ))}
            </div>
          )}
          {dashboards.length > 0 && (
            <div className="rail-recent">
              <div className="nav-section-label">{t("rail.saved")}</div>
              {dashboards.slice(0, 4).map((board) => (
                <Link
                  key={board.id}
                  to="/dashboards/$dashboardId"
                  params={{ dashboardId: board.id }}
                  className={`rail-recent-item${pathname.includes(board.id) ? " active" : ""}`}
                  onClick={onClose}
                >
                  <span className="rail-recent-dot" aria-hidden="true" />
                  <span className="truncate">{board.name}</span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      <div className="rail-spacer" />
      <div className="rail-footer">
        <Link
          to="/settings"
          className={`nav-item${isActive("/settings") ? " active" : ""}`}
          aria-current={isActive("/settings") ? "page" : undefined}
          onClick={onClose}
        >
          <GearSix size={16} aria-hidden="true" />
          <span>{t("nav.settings")}</span>
        </Link>
      </div>
    </aside>
  );
}
