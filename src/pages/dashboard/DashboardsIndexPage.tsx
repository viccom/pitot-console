import { Plus, Star } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { errorMessage } from "@/api/client";
import { listDashboards } from "@/api/dashboards";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { PageHeader } from "@/components/PageHeader";
import { DEMO_DASHBOARD_ID, demoDashboardSummaries } from "@/data/demo";
import { formatRelativeDate } from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

export function DashboardsIndexPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLive } = useSession();

  useSetShellMeta({ section: "dashboards", title: t("dashboards.indexTitle") });

  const boardsQuery = useQuery({
    queryKey: ["dashboards"],
    queryFn: ({ signal }) => listDashboards(signal),
    enabled: isLive,
    staleTime: 30_000,
    retry: false,
  });

  const boards = isLive
    ? (boardsQuery.data ?? [])
    : demoDashboardSummaries.filter((board) => board.id === DEMO_DASHBOARD_ID);
  const sorted = [...boards].sort(
    (a, b) =>
      Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)) ||
      (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0),
  );

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.dashboards")}</span>
          </>
        }
        title={t("dashboards.indexTitle")}
        description={t("dashboards.indexDescription")}
        actions={
          <button
            className="btn primary"
            type="button"
            onClick={() => void navigate({ to: "/dashboards/new" })}
          >
            <Plus size={14} aria-hidden="true" />
            {t("dashboards.new")}
          </button>
        }
      />

      {isLive && boardsQuery.isPending ? (
        <LoadingState label={t("dashboards.loading")} />
      ) : isLive && boardsQuery.isError ? (
        <ErrorState
          message={errorMessage(boardsQuery.error, t("common.errorTitle"))}
          onRetry={() => void boardsQuery.refetch()}
        />
      ) : sorted.length === 0 ? (
        <EmptyState
          title={t("dashboards.emptyTitle")}
          message={t("dashboards.emptyBody")}
          action={
            <button
              className="btn primary"
              type="button"
              onClick={() => void navigate({ to: "/dashboards/new" })}
            >
              <Plus size={14} aria-hidden="true" />
              {t("dashboards.new")}
            </button>
          }
        />
      ) : (
        <section className="card" aria-label={t("dashboards.indexTitle")}>
          <div className="result-table-wrap">
            <table className="data-table" aria-label={t("dashboards.indexTitle")}>
              <thead>
                <tr>
                  <th>{t("dashboards.name")}</th>
                  <th>{t("dashboards.description")}</th>
                  <th style={{ width: 92 }}>{t("dashboards.panels")}</th>
                  <th style={{ width: 130 }}>{t("dashboards.updated")}</th>
                  <th style={{ width: 110 }} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((board) => (
                  <tr key={board.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <Link
                          to="/dashboards/$dashboardId"
                          params={{ dashboardId: board.id }}
                          style={{ color: "var(--text)", fontWeight: 600 }}
                        >
                          {board.name}
                        </Link>
                        {board.is_default && (
                          <Star
                            size={13}
                            weight="fill"
                            aria-label={t("dashboard.default")}
                            style={{ color: "var(--warning)" }}
                          />
                        )}
                      </div>
                      <div className="help mono">v{board.version}</div>
                    </td>
                    <td>
                      {board.description || <span className="muted">{t("dashboards.noDescription")}</span>}
                    </td>
                    <td className="mono">{board.panel_count}</td>
                    <td title={board.updated_at}>{formatRelativeDate(board.updated_at)}</td>
                    <td>
                      <Link
                        className="btn sm"
                        to="/dashboards/$dashboardId"
                        params={{ dashboardId: board.id }}
                      >
                        {t("dashboards.open")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
