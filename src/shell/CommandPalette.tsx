import {
  Bell,
  ChatCircleDots,
  Compass,
  Copy,
  Database,
  GearSix,
  Moon,
  Path,
  Plus,
  SquaresFour,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { listAgentThreads } from "@/api/agent-threads";
import { getTelemetrySchema, listDashboards } from "@/api/dashboards";
import type { TelemetrySchema } from "@/api/types";
import { useToast } from "@/components/ToastProvider";
import {
  PREVIEW_DASHBOARD_ID,
  PREVIEW_TRACE_ID,
  previewDashboardSummaries,
  previewSchema,
} from "@/data/preview-shell";
import { setLanguage, type Language } from "@/i18n";
import { copyText } from "@/lib/clipboard";
import { formatRelativeDate, shortId } from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { useTheme } from "@/theme/ThemeProvider";

type Command = {
  id: string;
  group: "navigate" | "actions" | "results";
  label: string;
  hint?: string;
  keywords: string;
  icon: ReactNode;
  run: () => void;
};

function schemaServices(schema: TelemetrySchema | undefined): string[] {
  const values = new Set<string>();
  for (const item of schema?.services ?? []) {
    if (item.value) values.add(item.value);
  }
  for (const signal of Object.values(schema?.signals ?? {})) {
    for (const column of signal.columns ?? []) {
      if (column.name !== "service") continue;
      for (const item of column.values ?? []) {
        if (item.value) values.add(item.value);
      }
    }
  }
  return [...values].sort((left, right) => left.localeCompare(right));
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <CommandPaletteDialog onClose={onClose} />;
}

function CommandPaletteDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const theme = useTheme();
  const { isLive, agentAvailable } = useSession();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const language: Language = i18n.resolvedLanguage === "en" ? "en" : "zh";

  const boardsQuery = useQuery({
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
  const schemaQuery = useQuery({
    queryKey: ["telemetry-schema", "1h"],
    queryFn: ({ signal }) => getTelemetrySchema({ window: "1h" }, signal),
    enabled: isLive,
    staleTime: 60_000,
    retry: false,
  });

  const commands = useMemo<Command[]>(() => {
    const term = query.trim().toLowerCase();
    const traceId = /^[0-9a-f]{32}$/i.test(term) ? term : null;
    const dashboards = isLive ? (boardsQuery.data ?? []) : previewDashboardSummaries;
    const services = schemaServices(isLive ? schemaQuery.data : previewSchema);
    const threads = isLive && agentAvailable ? (threadsQuery.data?.items ?? []) : [];

    return [
      {
        id: "nav-dashboards",
        group: "navigate",
        label: t("nav.dashboards"),
        hint: "/dashboards",
        keywords: "dashboard dashboards overview grid",
        icon: <SquaresFour size={16} />,
        run: () => navigate({ to: "/dashboards" }),
      },
      {
        id: "nav-explore",
        group: "navigate",
        label: t("nav.explore"),
        hint: "/explore",
        keywords: "explore query pitotql sql builder",
        icon: <Compass size={16} />,
        run: () => navigate({ to: "/explore" }),
      },
      {
        id: "nav-logs",
        group: "navigate",
        label: t("nav.logs"),
        hint: "/logs",
        keywords: "logs log search severity",
        icon: <Database size={16} />,
        run: () => navigate({ to: "/logs" }),
      },
      {
        id: "nav-traces",
        group: "navigate",
        label: t("nav.traces"),
        hint: "/traces",
        keywords: "traces trace waterfall flame critical path",
        icon: <Path size={16} />,
        run: () => navigate({ to: "/traces" }),
      },
      {
        id: "nav-alerts",
        group: "navigate",
        label: t("nav.alerts"),
        hint: "/alerts",
        keywords: "alerts rules firing cel notifications",
        icon: <Bell size={16} />,
        run: () => navigate({ to: "/alerts" }),
      },
      {
        id: "nav-chat",
        group: "navigate",
        label: t("nav.chat"),
        hint: "/chat",
        keywords: "chat agent ai assistant mcp",
        icon: <ChatCircleDots size={16} />,
        run: () => navigate({ to: "/chat" }),
      },
      {
        id: "nav-settings",
        group: "navigate",
        label: t("nav.settings"),
        hint: "/settings",
        keywords: "settings preferences appearance ingest tokens agents account",
        icon: <GearSix size={16} />,
        run: () => navigate({ to: "/settings" }),
      },
      {
        id: "action-new-dashboard",
        group: "actions",
        label: t("palette.newDashboard"),
        hint: "/dashboards/new",
        keywords: "new create dashboard",
        icon: <Plus size={16} />,
        run: () => navigate({ to: "/dashboards/new" }),
      },
      ...(isLive && agentAvailable
        ? [
            {
              id: "action-new-chat",
              group: "actions" as const,
              label: t("palette.newChat"),
              hint: "/chat",
              keywords: "new chat agent thread conversation",
              icon: <Plus size={16} />,
              run: () => navigate({ to: "/chat" }),
            },
            {
              id: "action-ai-dashboard",
              group: "actions" as const,
              label: t("palette.aiDashboard"),
              hint: "/chat",
              keywords: "ai agent create dashboard",
              icon: <Compass size={16} />,
              run: () =>
                navigate({
                  to: "/chat",
                  search: {
                    prompt:
                      "Create a dashboard for the most important service health signals in this workspace.",
                  } as never,
                }),
            },
          ]
        : []),
      {
        id: "action-copy-link",
        group: "actions",
        label: t("palette.copyLink"),
        hint: "⌘C",
        keywords: "copy share link url",
        icon: <Copy size={16} />,
        run: () =>
          void copyText(window.location.href).then((ok) =>
            toast(ok ? t("demo.copiedLink") : t("common.copyFailed")),
          ),
      },
      {
        id: "action-language",
        group: "actions",
        label: t("palette.toggleLanguage"),
        hint: "中 / EN",
        keywords: "language locale english chinese",
        icon: <span aria-hidden="true">文</span>,
        run: () => setLanguage(language === "zh" ? "en" : "zh"),
      },
      {
        id: "action-theme",
        group: "actions",
        label: t("palette.toggleTheme"),
        hint: "Light / Dark",
        keywords: "theme dark light contrast appearance",
        icon: <Moon size={16} />,
        run: () => theme.cycleMode(),
      },
      ...(traceId
        ? [
            {
              id: `trace-${traceId}`,
              group: "results" as const,
              label: t("palette.traceResult", { id: shortId(traceId, 8, 4) }),
              hint: traceId,
              keywords: `trace ${traceId}`,
              icon: <Path size={16} />,
              run: () => navigate({ to: "/traces/$traceId", params: { traceId } }),
            },
          ]
        : []),
      ...dashboards.map((board) => ({
        id: `dashboard-${board.id}`,
        group: "results" as const,
        label: t("palette.dashboardResult", { name: board.name }),
        hint: `${board.panel_count} ${t("dashboards.panels")}`,
        keywords: `dashboard ${board.name} ${board.description ?? ""}`,
        icon: <SquaresFour size={16} />,
        run: () => navigate({ to: "/dashboards/$dashboardId", params: { dashboardId: board.id } }),
      })),
      ...services.map((service) => ({
        id: `service-${service}`,
        group: "results" as const,
        label: t("palette.serviceResult", { name: service }),
        hint: t("nav.explore"),
        keywords: `service ${service} spans metrics logs`,
        icon: <Database size={16} />,
        run: () =>
          navigate({
            to: "/explore",
            search: { q: `spans where service = "${service.replaceAll('"', '""')}"` } as never,
          }),
      })),
      ...threads.map((thread) => ({
        id: `thread-${thread.id}`,
        group: "results" as const,
        label: t("palette.chatResult", { title: thread.title || t("chat.newChat") }),
        hint: formatRelativeDate(thread.updated_at),
        keywords: `chat thread ${thread.title}`,
        icon: <ChatCircleDots size={16} />,
        run: () => navigate({ to: "/chat/$threadId", params: { threadId: thread.id } }),
      })),
      ...(!isLive
        ? [
            {
              id: "result-dashboard",
              group: "results" as const,
              label: t("palette.dashboardResult", { name: "Checkout Overview" }),
              hint: t("common.previewOnly"),
              keywords: "dashboard checkout overview",
              icon: <SquaresFour size={16} />,
              run: () =>
                navigate({
                  to: "/dashboards/$dashboardId",
                  params: { dashboardId: PREVIEW_DASHBOARD_ID },
                }),
            },
            {
              id: "result-trace",
              group: "results" as const,
              label: t("palette.traceResult", { id: shortId(PREVIEW_TRACE_ID, 8, 4) }),
              hint: PREVIEW_TRACE_ID,
              keywords: `trace id ${PREVIEW_TRACE_ID} checkout`,
              icon: <Path size={16} />,
              run: () => navigate({ to: "/traces/$traceId", params: { traceId: PREVIEW_TRACE_ID } }),
            },
          ]
        : []),
    ];
  }, [
    agentAvailable,
    boardsQuery.data,
    isLive,
    language,
    navigate,
    query,
    schemaQuery.data,
    t,
    theme,
    threadsQuery.data,
    toast,
  ]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = term
      ? commands.filter((command) =>
          `${command.label} ${command.keywords} ${command.hint ?? ""}`.toLowerCase().includes(term),
        )
      : commands;
    if (term) return matches;
    const seen: Record<Command["group"], number> = { navigate: 0, actions: 0, results: 0 };
    return matches.filter((command) => {
      seen[command.group] += 1;
      return seen[command.group] <= 8;
    });
  }, [commands, query]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const item = listRef.current?.querySelector<HTMLElement>(`[data-command-index="${activeIndex}"]`);
    item?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const execute = (command: Command | undefined) => {
    if (!command) return;
    command.run();
    onClose();
  };

  const groupLabel = (group: Command["group"]) =>
    group === "navigate"
      ? t("palette.navigate")
      : group === "actions"
        ? t("palette.actions")
        : t("palette.results");

  const grouped = (["navigate", "actions", "results"] as const).map((group) => ({
    group,
    items: filtered.filter((command) => command.group === group),
  }));

  return (
    <div
      className="command-overlay open"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="command-panel" role="dialog" aria-modal="true" aria-label={t("topbar.search")}>
        <input
          ref={inputRef}
          className="command-input"
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          placeholder={t("palette.placeholder")}
          aria-label={t("topbar.search")}
          aria-controls="command-list"
          aria-activedescendant={filtered[activeIndex] ? `command-${filtered[activeIndex].id}` : undefined}
          autoComplete="off"
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => Math.min(index + 1, Math.max(0, filtered.length - 1)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              execute(filtered[activeIndex]);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
        />
        <div className="command-list" id="command-list" ref={listRef} role="listbox">
          {filtered.length === 0 && <div className="command-empty">{t("palette.empty")}</div>}
          {grouped.map(({ group, items }) =>
            items.length > 0 ? (
              <div key={group} role="group" aria-label={groupLabel(group)}>
                <div className="command-group">{groupLabel(group)}</div>
                {items.map((command) => {
                  const index = filtered.indexOf(command);
                  return (
                    <button
                      key={command.id}
                      id={`command-${command.id}`}
                      data-command-index={index}
                      className={`command-item${index === activeIndex ? " active" : ""}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => execute(command)}
                    >
                      <span className="command-label">
                        {command.icon}
                        <span>{command.label}</span>
                      </span>
                      {command.hint && <span className="command-hint">{command.hint}</span>}
                    </button>
                  );
                })}
              </div>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
