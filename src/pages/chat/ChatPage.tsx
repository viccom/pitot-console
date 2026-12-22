import type { Message } from "@ag-ui/client";
import {
  ChatCircleDots,
  Check,
  ClockCounterClockwise,
  Copy,
  DotsThree,
  DownloadSimple,
  List,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Pulse,
  Stop,
  Trash,
  Warning,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { createAgent } from "@/api/agent";
import { deleteAgentThread, getAgentThread, listAgentThreads, renameAgentThread } from "@/api/agent-threads";
import { errorMessage } from "@/api/client";
import type { AgentThreadSummary } from "@/api/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { Modal } from "@/components/Modal";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { Popover } from "@/components/Popover";
import { ServiceMap } from "@/components/ServiceMap";
import { SidePanel } from "@/components/SidePanel";
import { useToast } from "@/components/ToastProvider";
import {
  DEMO_DASHBOARD_ID,
  DEMO_THREAD_ID,
  DEMO_TRACE_ID,
  demoAgentThreads,
  demoChatMessages,
  demoChatReceipt,
  demoChatSession,
  demoChatSteps,
  demoDashboardPanelBodies,
} from "@/data/demo";
import { copyText } from "@/lib/clipboard";
import { downloadText, formatRelativeDate, formatTime, shortId } from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { useTimeRange } from "@/session/TimeRangeProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (part && typeof part === "object" && "text" in part)
          return String((part as { text?: unknown }).text ?? "");
        return "";
      })
      .join("");
  }
  if (content && typeof content === "object") return JSON.stringify(content, null, 2);
  return content === null || content === undefined ? "" : String(content);
}

function truncate(text: string, length = 120): string {
  const single = text.replace(/\s+/g, " ").trim();
  return single.length > length ? `${single.slice(0, length - 1)}…` : single;
}

type ToolStep = { id: string; name: string; result: string; error: boolean };

function collectToolSteps(messages: Message[]): ToolStep[] {
  const calls = new Map<string, string>();
  const results = new Map<string, { result: string; error: boolean }>();
  for (const message of messages) {
    if (message.role === "assistant" && message.toolCalls) {
      for (const call of message.toolCalls) calls.set(call.id, call.function.name);
    }
    if (message.role === "tool") {
      const result = contentText(message.content);
      let error = Boolean(message.error);
      try {
        const parsed = JSON.parse(result) as { error?: unknown; isError?: unknown };
        if (parsed?.error || parsed?.isError === true) error = true;
      } catch {
        // Plain text tool results are fine.
      }
      results.set(message.toolCallId, { result, error });
    }
  }
  return [...calls.entries()].map(([id, name]) => ({
    id,
    name,
    result: results.get(id)?.result ?? "",
    error: results.get(id)?.error ?? false,
  }));
}

type LiveReceipt = { dashboardName: string; version?: number; href: string };

function findReceipt(messages: Message[]): LiveReceipt | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "tool" || message.error) continue;
    const raw = contentText(message.content);
    try {
      const payload = JSON.parse(raw) as Record<string, unknown>;
      if (payload.error) continue;
      const candidate = (
        payload.dashboard && typeof payload.dashboard === "object" ? payload.dashboard : payload
      ) as Record<string, unknown>;
      if (typeof candidate.id === "string" && typeof candidate.name === "string") {
        return {
          dashboardName: candidate.name,
          version: typeof candidate.version === "number" ? candidate.version : undefined,
          href: `/dashboards/${encodeURIComponent(candidate.id)}`,
        };
      }
    } catch {
      // Tool results may not be JSON.
    }
  }
  return null;
}

function ToolSteps({
  steps,
  title,
  openDefault = true,
}: {
  steps: ToolStep[];
  title: string;
  openDefault?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(openDefault);
  if (steps.length === 0) return null;
  const failed = steps.filter((step) => step.error).length;
  return (
    <div className={`timeline-card${open ? "" : " collapsed"}`}>
      <button
        className="timeline-head"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="timeline-head-left">
          {failed > 0 ? <Warning size={14} /> : <Check size={14} />}
          <span>{title}</span>
          <span className={`badge ${failed > 0 ? "warning" : "success"}`}>
            {steps.length} {t("chat.stepsDone")}
          </span>
        </span>
        <span className="muted" aria-hidden="true">
          {open ? "▾" : "▸"}
        </span>
      </button>
      {open && (
        <div className="timeline-body">
          {steps.map((step) => (
            <div className={`timeline-step${step.error ? " warn" : ""}`} key={step.id}>
              <span className="icon" aria-hidden="true">
                {step.error ? <Warning size={13} /> : <Check size={13} />}
              </span>
              <div style={{ minWidth: 0 }}>
                <div>{step.name}</div>
                <small title={step.result}>
                  {step.error ? truncate(step.result) : truncate(step.result, 140)}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ReceiptCard({
  receipt,
  onOpen,
  verified,
}: {
  receipt: { dashboardName: string; version?: number; changes?: string };
  onOpen: () => void;
  verified?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="receipt">
      <div className="receipt-head">
        <div>
          <div className="receipt-title">
            <Check size={14} aria-hidden="true" />
            <span>{t("chat.receipt")}</span>
            {receipt.version !== undefined && <span className="badge accent">v{receipt.version}</span>}
          </div>
          <div className="receipt-sub">
            <strong>{receipt.dashboardName}</strong>
            {receipt.changes ? ` · ${receipt.changes}` : ""}
          </div>
        </div>
        {verified && <span className="badge success">{t("chat.receiptCheck")}</span>}
      </div>
      <div className="receipt-actions">
        <button className="btn sm primary" type="button" onClick={onOpen}>
          <List size={13} aria-hidden="true" />
          {t("chat.openDashboard")}
        </button>
      </div>
    </div>
  );
}

function SessionCard({
  session,
}: {
  session: {
    threadId: string;
    agentLabel: string;
    rangeLabel: string;
    service: string;
    permissions: string;
    linkedDashboard?: string;
    linkedDashboardId?: string;
    mcp: string;
    statusLabel: string;
    preview?: boolean;
  };
}) {
  const { t } = useTranslation();
  return (
    <aside className="card session-card" aria-label={t("chat.session")}>
      <div className="session-section">
        <h2 className="session-title">{t("chat.session")}</h2>
        <div className="session-row">
          <span>{t("chat.threadId")}</span>
          <span className="mono">{shortId(session.threadId, 10, 4)}</span>
        </div>
        <div className="session-row">
          <span>{t("chat.agentStatus")}</span>
          <span>{session.agentLabel}</span>
        </div>
        <div className="session-row">
          <span>{t("chat.timeWindow")}</span>
          <span>{session.rangeLabel}</span>
        </div>
        <div className="session-row">
          <span>{t("chat.service")}</span>
          <span className="mono">{session.service}</span>
        </div>
      </div>
      <div className="session-section">
        <h2 className="session-title">{t("chat.contextTitle")}</h2>
        <div className="session-row">
          <span>{t("chat.permissions")}</span>
          <span>{session.permissions}</span>
        </div>
        <div className="session-row">
          <span>{t("chat.linkedDashboard")}</span>
          {session.linkedDashboardId && session.linkedDashboard ? (
            <Link
              to="/dashboards/$dashboardId"
              params={{ dashboardId: session.linkedDashboardId }}
              style={{ color: "var(--accent)" }}
            >
              {session.linkedDashboard}
            </Link>
          ) : (
            <span>—</span>
          )}
        </div>
        <div className="session-row">
          <span>{t("chat.mcp")}</span>
          <span>{session.mcp}</span>
        </div>
      </div>
      <div className="session-section">
        <h2 className="session-title">{t("chat.mcp")}</h2>
        <div className="notice" style={{ padding: "8px 9px" }}>
          <span className="icon" aria-hidden="true">
            <Check size={14} />
          </span>
          <span className="help">{t("chat.mcpPreviewNote")}</span>
        </div>
      </div>
      <div className="session-section">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span className={`badge ${session.preview ? "warning" : "success"}`}>
            <span className="badge-dot" />
            {session.statusLabel}
          </span>
          <span className="badge outline">{session.agentLabel}</span>
        </div>
      </div>
    </aside>
  );
}

function AssistantMessageBody({ content }: { content: string }) {
  return (
    <div className="msg-text chat-message-text">
      <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
    </div>
  );
}

function SampleSourceRow() {
  const { t } = useTranslation();
  return (
    <div className="source-row" aria-label={t("chat.sources")}>
      <span className="source-label">{t("chat.sources")}</span>
      <Link to="/traces/$traceId" params={{ traceId: DEMO_TRACE_ID }} className="source-chip">
        {t("chat.sourceTrace")}
      </Link>
      <Link to="/logs" search={{ q: "service:checkout severity>=warn" } as never} className="source-chip">
        {t("chat.sourceLogs")}
      </Link>
      <Link to="/dashboards/$dashboardId" params={{ dashboardId: DEMO_DASHBOARD_ID }} className="source-chip">
        {t("chat.sourceDashboard")}
      </Link>
      <Link to="/explore" className="source-chip">
        {t("chat.sourceInsight")}
      </Link>
    </div>
  );
}

function SampleServiceMap() {
  const { t } = useTranslation();
  const body = demoDashboardPanelBodies.service_map;
  if (!body || body.kind !== "service_map") return null;
  return <ServiceMap nodes={body.nodes} edges={body.edges} ariaLabel={t("a11y.serviceMapPreview")} />;
}

function SampleThreadDrawer({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect?: (thread: (typeof demoAgentThreads)[number]) => void;
}) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={t("chat.historyTitle")}
      subtitle={t("common.previewOnly")}
    >
      <div className="chat-thread-drawer-list">
        {demoAgentThreads.map((thread) => (
          <button
            className="chat-thread-drawer-item"
            key={thread.id}
            type="button"
            onClick={() => (onSelect ? onSelect(thread) : onClose())}
          >
            <span className="chat-thread-drawer-title">{thread.title}</span>
            <span className="chat-thread-drawer-time">{formatRelativeDate(thread.updated_at)}</span>
          </button>
        ))}
      </div>
    </SidePanel>
  );
}

function ChatThreadRow({
  thread,
  active,
  onOpen,
  onRename,
  onDelete,
}: {
  thread: AgentThreadSummary;
  active: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = thread.title || t("chat.newChat");
  return (
    <div className="chat-thread-drawer-row">
      <button type="button" className={`chat-thread-drawer-item${active ? " active" : ""}`} onClick={onOpen}>
        <span className="chat-thread-drawer-title">{title}</span>
        <span className="chat-thread-drawer-time">{formatRelativeDate(thread.updated_at)}</span>
      </button>
      <Popover
        open={menuOpen}
        onOpenChange={setMenuOpen}
        label={t("chat.actions")}
        trigger={(props) => (
          <button
            className="icon-btn"
            type="button"
            {...props}
            aria-label={`${title} — ${t("chat.actions")}`}
          >
            <DotsThree size={15} />
          </button>
        )}
      >
        {(close) => (
          <>
            <button
              className="menu-row menu-button"
              type="button"
              onClick={() => {
                close();
                onRename();
              }}
            >
              <PencilSimple size={14} aria-hidden="true" />
              <span>{t("chat.rename")}</span>
            </button>
            <button
              className="menu-row menu-button"
              type="button"
              onClick={() => {
                close();
                onDelete();
              }}
            >
              <Trash size={14} aria-hidden="true" />
              <span>{t("chat.delete")}</span>
            </button>
          </>
        )}
      </Popover>
    </div>
  );
}

function UnavailableChatPage({ initialThreadId }: { initialThreadId?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mode, status } = useSession();
  const [previewSample, setPreviewSample] = useState(initialThreadId === DEMO_THREAD_ID);
  const [historyOpen, setHistoryOpen] = useState(false);
  useSetShellMeta({ section: "chat", title: previewSample ? demoChatSession.threadTitle : t("page.chat") });

  const statusKnown = status !== null;
  const agentConfigured = status?.agent_available === true;
  const canSignIn = mode === "preview" && (!statusKnown || agentConfigured);

  if (previewSample) {
    return (
      <>
        <div className="chat-preview-banner" role="note">
          <span>{t("chat.previewBanner")}</span>
          <button className="btn sm" type="button" onClick={() => setPreviewSample(false)}>
            {t("chat.exitPreview")}
          </button>
        </div>
        <PageHeader
          eyebrow={
            <>
              <span>{t("page.chat")}</span>
              <span>/</span>
              <span>{t("chat.threadListTitle")}</span>
            </>
          }
          title={demoChatSession.threadTitle}
          badges={
            <>
              <span className="badge warning">
                <span className="badge-dot" />
                {t("common.previewOnly")}
              </span>
              <span className="badge outline">shop / checkout</span>
            </>
          }
          description={`Pitot Agent · ${t("chat.timeWindowValue")}`}
          actions={
            <>
              <button className="btn" type="button" onClick={() => setHistoryOpen(true)}>
                <ClockCounterClockwise size={14} aria-hidden="true" />
                {t("chat.history")}
              </button>
              <button className="btn primary" type="button" onClick={() => setPreviewSample(false)}>
                <Plus size={14} aria-hidden="true" />
                {t("chat.newChat")}
              </button>
            </>
          }
        />
        <div className="chat-layout">
          <section className="card chat-card" aria-label={t("a11y.chatThread")}>
            <div className="chat-card-header">
              <div className="chat-thread-title">
                <ChatCircleDots size={15} aria-hidden="true" />
                <span>{demoChatSession.threadTitle}</span>
                <span className="badge outline">{demoChatSession.threadId}</span>
              </div>
              <span className="badge warning">{t("common.previewOnly")}</span>
            </div>
            <div className="messages">
              {demoChatMessages.map((message) => {
                const content = contentText(message.content);
                if (message.role === "user") {
                  return (
                    <div className="message" key={message.id}>
                      <div className="msg-avatar">U</div>
                      <div className="msg-body">
                        <div className="msg-role">{t("chat.you")}</div>
                        <div className="msg-text">
                          <p>{content}</p>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="message" key={message.id}>
                    <div className="msg-avatar assistant">
                      <Pulse size={14} aria-hidden="true" />
                    </div>
                    <div className="msg-body">
                      <div className="msg-role">{t("chat.assistant")}</div>
                      <AssistantMessageBody content={content} />
                      <SampleSourceRow />
                      <ToolSteps
                        title={t("chat.steps")}
                        steps={demoChatSteps.map((step, index) => ({
                          id: `sample-step-${index}`,
                          name: step.title,
                          result: step.meta,
                          error: step.warn,
                        }))}
                      />
                      <div className="mcp-app">
                        <div className="mcp-app-head">
                          <div className="mcp-app-title">
                            <span>{t("chat.mcpTitle")}</span>
                            <span className="badge info">{t("chat.mcpSub")}</span>
                          </div>
                        </div>
                        <div className="mcp-app-body">
                          <SampleServiceMap />
                        </div>
                      </div>
                      <ReceiptCard
                        receipt={demoChatReceipt}
                        verified
                        onOpen={() =>
                          void navigate({
                            to: "/dashboards/$dashboardId",
                            params: { dashboardId: DEMO_DASHBOARD_ID },
                          })
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="composer">
              <div className="suggestion-row">
                {(["chat.suggestion1", "chat.suggestion2", "chat.suggestion3"] as const).map((key) => (
                  <button
                    className="suggestion-chip"
                    type="button"
                    key={key}
                    disabled
                    title={t("common.previewOnly")}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
              <div className="composer-box">
                <textarea
                  rows={2}
                  placeholder={t("chat.previewHint")}
                  aria-label={t("chat.placeholder")}
                  disabled
                />
                <div className="composer-actions">
                  <span className="composer-hint">{t("chat.previewBanner")}</span>
                  <button className="btn primary" type="button" disabled>
                    <PaperPlaneTilt size={14} aria-hidden="true" />
                    {t("chat.send")}
                  </button>
                </div>
              </div>
            </div>
          </section>
          <SessionCard
            session={{
              threadId: demoChatSession.threadId,
              agentLabel: t("chat.agent"),
              rangeLabel: t("chat.timeWindowValue"),
              service: demoChatSession.service,
              permissions: t("chat.permissionsValue"),
              linkedDashboard: demoChatSession.linkedDashboard,
              linkedDashboardId: DEMO_DASHBOARD_ID,
              mcp: demoChatSession.mcp,
              statusLabel: t("common.previewOnly"),
              preview: true,
            }}
          />
        </div>
        <SampleThreadDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.chat")}</span>
            <span>/</span>
            <span>Pitot Agent</span>
          </>
        }
        title={t("chat.title")}
        description={t("chat.agent")}
      />
      <section className="card chat-unavailable">
        <h2>{canSignIn ? t("shell.signIn") : t("chat.unavailableTitle")}</h2>
        <p>
          {!statusKnown
            ? t("chat.unavailableBody")
            : canSignIn
              ? t("shell.previewBody")
              : t("chat.unavailableBody")}
        </p>
        {mode === "preview" && statusKnown && !agentConfigured && (
          <Notice tone="info" className="section-card-gap">
            {t("shell.previewBody")}
          </Notice>
        )}
        {(!statusKnown || !agentConfigured) && (
          <div className="notice info section-card-gap" style={{ flexDirection: "column", gap: 4 }}>
            <strong>{t("chat.configureTitle")}</strong>
            <span>{t("chat.configureBody")}</span>
            <code>PITOT_AI_PROVIDER=anthropic</code>
            <code>ANTHROPIC_API_KEY=…</code>
          </div>
        )}
        <div className="chat-unavailable-actions">
          <button className="btn primary" type="button" onClick={() => setPreviewSample(true)}>
            <ChatCircleDots size={14} aria-hidden="true" />
            {t("chat.previewSample")}
          </button>
          <a className="btn" href="/">
            {canSignIn ? t("shell.signIn") : t("shell.openOfficial")}
          </a>
          <button className="btn subtle" type="button" onClick={() => setHistoryOpen(true)}>
            {t("chat.history")}
          </button>
        </div>
      </section>
      <SampleThreadDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={() => {
          setHistoryOpen(false);
          setPreviewSample(true);
        }}
      />
    </>
  );
}

function LiveChatPage({ routeThreadId, prompt }: { routeThreadId?: string; prompt?: string }) {
  const [draftId, setDraftId] = useState(createId);
  const threadId = routeThreadId ?? draftId;
  return (
    <LiveChatSession
      key={threadId}
      threadId={threadId}
      routeThreadId={routeThreadId}
      initialPrompt={prompt}
      onNewThread={() => setDraftId(createId())}
    />
  );
}

function LiveChatSession({
  threadId,
  routeThreadId,
  initialPrompt,
  onNewThread,
}: {
  threadId: string;
  routeThreadId?: string;
  initialPrompt?: string;
  onNewThread: () => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { viewer } = useSession();
  const { range } = useTimeRange();

  const [messages, setMessages] = useState<Message[]>([]);
  const [messageTimes, setMessageTimes] = useState<Record<string, number>>({});
  const [loadedTitle, setLoadedTitle] = useState("");
  const [loadedThreadId, setLoadedThreadId] = useState(routeThreadId ? "" : threadId);
  const [threadMissing, setThreadMissing] = useState(false);
  const [running, setRunning] = useState(false);
  const [activity, setActivity] = useState("");
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState("");
  const [input, setInput] = useState(initialPrompt ?? "");
  const [lastPrompt, setLastPrompt] = useState(initialPrompt ?? "");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  const [reloading, setReloading] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stoppingRef = useRef(false);
  const activeToolsRef = useRef(new Map<string, string>());
  const initialRouteThreadId = useRef(routeThreadId);
  const translateRef = useRef(t);
  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  const agent = useMemo(() => createAgent(threadId), [threadId]);
  const ready = loadedThreadId === threadId && !reloading;

  if ((initialPrompt ?? "") !== lastPrompt) {
    setLastPrompt(initialPrompt ?? "");
    if (initialPrompt) setInput(initialPrompt);
  }

  useEffect(() => {
    if (initialPrompt) inputRef.current?.focus();
  }, [initialPrompt]);

  useEffect(() => {
    let active = true;
    stoppingRef.current = false;
    activeToolsRef.current.clear();

    const finishLoading = (nextMessages: Message[]) => {
      if (!active) return;
      agent.setMessages(nextMessages);
      setMessages(nextMessages);
      setLoadedThreadId(threadId);
      setReloading(false);
    };

    const initialThread = initialRouteThreadId.current;
    if (initialThread) {
      getAgentThread(initialThread)
        .then((thread) => {
          if (!active) return;
          if (thread === null) {
            setThreadMissing(true);
            setLoadedThreadId(threadId);
            setReloading(false);
            return;
          }
          setLoadedTitle(thread.title ?? "");
          finishLoading(thread.messages ?? []);
        })
        .catch((cause) => {
          if (!active) return;
          setReloading(false);
          setError(errorMessage(cause, translateRef.current("chat.sendFailed")));
        });
    } else {
      agent.setMessages([]);
    }

    const subscription = agent.subscribe({
      onMessagesChanged: ({ messages: next }) => {
        if (active) setMessages([...next]);
      },
      onRunInitialized: () => {
        stoppingRef.current = false;
        setStopped(false);
        setRunning(true);
        setError("");
      },
      onTextMessageContentEvent: () => setActivity(""),
      onToolCallStartEvent: ({ event }) => {
        activeToolsRef.current.set(event.toolCallId, event.toolCallName);
        setActivity(event.toolCallName);
      },
      onToolCallResultEvent: ({ event }) => {
        activeToolsRef.current.delete(event.toolCallId);
        setActivity([...activeToolsRef.current.values()].at(-1) ?? "");
      },
      onRunErrorEvent: ({ event }) => {
        if (event.code === "abort" || stoppingRef.current) {
          setStopped(true);
          setRunning(false);
        } else {
          setError(`${translateRef.current("chat.sendFailed")} (${event.code || "run_error"})`);
          setRunning(false);
        }
        setActivity("");
      },
      onRunFinalized: ({ messages: next }) => {
        if (!active) return;
        setMessages([...next]);
        setMessageTimes((times) => {
          const stamped = { ...times };
          for (const message of next) {
            if (message.role === "assistant" && !stamped[message.id]) stamped[message.id] = Date.now();
          }
          return stamped;
        });
        setRunning(false);
        setActivity("");
        void queryClient.invalidateQueries({ queryKey: ["agent-threads"] });
      },
      onRunFailed: ({ error: cause }) => {
        if (!active) return;
        if (cause?.name === "AbortError" || stoppingRef.current) setStopped(true);
        else setError(errorMessage(cause, translateRef.current("chat.sendFailed")));
        setRunning(false);
        setActivity("");
        void queryClient.invalidateQueries({ queryKey: ["agent-threads"] });
      },
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      agent.abortRun();
    };
  }, [agent, queryClient, reloadCount, threadId]);

  const threadsQuery = useQuery({
    queryKey: ["agent-threads", "drawer"],
    queryFn: ({ signal }) => listAgentThreads({ pageSize: 30 }, signal),
    enabled: historyOpen,
    staleTime: 30_000,
    retry: false,
  });

  const steps = useMemo(() => collectToolSteps(messages), [messages]);
  const receipt = useMemo(() => findReceipt(messages), [messages]);
  const firstUser = messages.find((message) => message.role === "user");
  const threadTitle =
    loadedTitle || (firstUser ? truncate(contentText(firstUser.content), 64) : t("chat.newChat"));
  useSetShellMeta({ section: "chat", title: threadTitle });

  const visibleMessages = useMemo(
    () =>
      messages.filter((message) => {
        if (message.role === "user") return true;
        if (message.role === "assistant")
          return !message.toolCalls?.length && contentText(message.content).trim().length > 0;
        if (message.role === "tool") return Boolean(message.error);
        if (message.role === "activity")
          return message.activityType === "mcp-app" || message.activityType === "agent-outcome";
        return false;
      }),
    [messages],
  );

  const hasFinalText = useMemo(() => {
    let lastUser = -1;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === "user") {
        lastUser = index;
        break;
      }
    }
    return messages.slice(lastUser + 1).some((message) => {
      if (message.role !== "assistant" || message.toolCalls?.length) return false;
      return contentText(message.content).trim().length > 0;
    });
  }, [messages]);

  const runAgent = async () => {
    try {
      await agent.runAgent();
      if (!routeThreadId && !stoppingRef.current) {
        void navigate({ to: "/chat/$threadId", params: { threadId }, replace: true });
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") {
        setStopped(true);
      } else {
        setError(errorMessage(cause, t("chat.sendFailed")));
      }
      setRunning(false);
      setActivity("");
    }
  };

  const send = async (text = input) => {
    const content = text.trim();
    if (!content || running || !ready || threadMissing) return;
    const message: Message = { id: createId(), role: "user", content };
    agent.addMessage(message);
    setMessages([...agent.messages]);
    setMessageTimes((times) => ({ ...times, [message.id]: Date.now() }));
    setInput("");
    setRunning(true);
    setError("");
    setStopped(false);
    try {
      await agent.runAgent();
      if (!routeThreadId && !stoppingRef.current) {
        void navigate({ to: "/chat/$threadId", params: { threadId }, replace: true });
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") setStopped(true);
      else setError(errorMessage(cause, t("chat.sendFailed")));
      setRunning(false);
      setActivity("");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const stop = () => {
    stoppingRef.current = true;
    agent.abortRun();
    setRunning(false);
    setStopped(true);
    setActivity("");
  };

  const newThread = () => {
    setHistoryOpen(false);
    onNewThread();
    void navigate({ to: "/chat" });
  };

  const openRename = (target: { id: string; title: string }) => {
    setActionsOpen(false);
    setThreadError("");
    setRenameValue(target.title);
    setRenameTarget(target);
  };

  const openDelete = (target: { id: string; title: string }) => {
    setActionsOpen(false);
    setThreadError("");
    setDeleteTarget(target);
  };

  const closeThreadDialog = () => {
    if (threadBusy) return;
    setRenameTarget(null);
    setDeleteTarget(null);
    setThreadError("");
  };

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setThreadBusy(true);
    setThreadError("");
    try {
      const updated = await renameAgentThread(renameTarget.id, renameValue.trim());
      if (renameTarget.id === threadId) setLoadedTitle(updated.title || renameValue.trim());
      setRenameTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["agent-threads"] });
      toast(t("chat.renamed"));
    } catch (cause) {
      setThreadError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setThreadBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setThreadBusy(true);
    setThreadError("");
    try {
      await deleteAgentThread(deleteTarget.id);
      const deletingCurrent = deleteTarget.id === threadId;
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["agent-threads"] });
      toast(t("chat.deleted"));
      if (deletingCurrent) newThread();
    } catch (cause) {
      setThreadError(errorMessage(cause, t("common.errorTitle")));
    } finally {
      setThreadBusy(false);
    }
  };

  const copyChatLink = async () => {
    const link = `${window.location.origin}/console/chat/${encodeURIComponent(threadId)}`;
    const ok = await copyText(link);
    toast(ok ? t("demo.copiedLink") : t("common.copyFailed"));
  };

  const exportChat = () => {
    const lines = [`# ${threadTitle}`, ""];
    for (const message of messages) {
      if (message.role === "user") {
        lines.push("## User", "", contentText(message.content).trim(), "");
      } else if (message.role === "assistant" && !message.toolCalls?.length) {
        const text = contentText(message.content).trim();
        if (text) lines.push("## Assistant", "", text, "");
      }
    }
    downloadText(
      `pitot-chat-${shortId(threadId, 8, 0)}.md`,
      `${lines.join("\n").trim()}\n`,
      "text/markdown;charset=utf-8",
    );
    toast(t("chat.exported"));
  };

  if (threadMissing) {
    return (
      <>
        <PageHeader title={t("chat.title")} description={t("chat.threadMissing")} />
        <Notice tone="warning" role="alert">
          <div className="toolbar-inline">
            <span>{t("chat.threadMissing")}</span>
            <button
              className="btn sm primary"
              type="button"
              style={{ marginLeft: "auto" }}
              onClick={newThread}
            >
              {t("chat.newChat")}
            </button>
          </div>
        </Notice>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.chat")}</span>
            <span>/</span>
            <span>{t("chat.threadListTitle")}</span>
          </>
        }
        title={threadTitle}
        badges={
          <>
            <span className="badge accent">
              <span className="badge-dot" />
              {t("chat.statusReady")}
            </span>
            {routeThreadId && <span className="badge outline">{shortId(routeThreadId, 10, 4)}</span>}
          </>
        }
        description={`Pitot Agent · ${t(`range.${range}`)}`}
        actions={
          <>
            <button className="btn" type="button" onClick={() => setHistoryOpen(true)}>
              <ClockCounterClockwise size={14} aria-hidden="true" />
              {t("chat.history")}
            </button>
            <button className="btn primary" type="button" onClick={newThread}>
              <Plus size={14} aria-hidden="true" />
              {t("chat.newChat")}
            </button>
          </>
        }
      />

      <div className="chat-layout">
        <section className="card chat-card" aria-label={t("a11y.chatThread")}>
          <div className="chat-card-header">
            <div className="chat-thread-title">
              <ChatCircleDots size={15} aria-hidden="true" />
              <span className="truncate">{threadTitle}</span>
              <span className="badge outline">{shortId(threadId, 10, 4)}</span>
            </div>
            <div className="toolbar-inline">
              <span className="badge success">
                <span className="badge-dot" />
                {t("chat.agentReady")}
              </span>
              <Popover
                open={actionsOpen}
                onOpenChange={setActionsOpen}
                label={t("chat.actions")}
                trigger={(props) => (
                  <button className="icon-btn" type="button" {...props} aria-label={t("chat.actions")}>
                    <DotsThree size={16} />
                  </button>
                )}
              >
                {(close) => (
                  <>
                    {routeThreadId && (
                      <button
                        className="menu-row menu-button"
                        type="button"
                        onClick={() => {
                          close();
                          void copyChatLink();
                        }}
                      >
                        <Copy size={15} aria-hidden="true" />
                        <span>{t("chat.copyLink")}</span>
                      </button>
                    )}
                    <button
                      className="menu-row menu-button"
                      type="button"
                      disabled={messages.length === 0}
                      onClick={() => {
                        close();
                        exportChat();
                      }}
                    >
                      <DownloadSimple size={15} aria-hidden="true" />
                      <span>{t("chat.exportMarkdown")}</span>
                    </button>
                    {routeThreadId && (
                      <div className="popover-section">
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            openRename({ id: routeThreadId, title: threadTitle });
                          }}
                        >
                          <PencilSimple size={15} aria-hidden="true" />
                          <span>{t("chat.rename")}</span>
                        </button>
                        <button
                          className="menu-row menu-button"
                          type="button"
                          onClick={() => {
                            close();
                            openDelete({ id: routeThreadId, title: threadTitle });
                          }}
                        >
                          <Trash size={15} aria-hidden="true" />
                          <span>{t("chat.delete")}</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </Popover>
            </div>
          </div>

          <div className="messages" role="log" aria-live="polite" aria-label={t("a11y.conversation")}>
            {!ready ? (
              error ? (
                <ErrorState
                  message={error}
                  onRetry={() => {
                    setError("");
                    setReloading(true);
                    setReloadCount((count) => count + 1);
                  }}
                />
              ) : (
                <LoadingState label={t("common.loading")} />
              )
            ) : visibleMessages.length === 0 && !running ? (
              <div className="chat-empty">
                <div className="chat-empty-mark" aria-hidden="true">
                  <Pulse size={22} />
                </div>
                <h2>{t("chat.emptyTitle")}</h2>
                <p>{t("chat.emptyHint")}</p>
                <div className="suggestion-row" style={{ justifyContent: "center" }}>
                  {(["chat.suggestion1", "chat.suggestion2", "chat.suggestion3"] as const).map((key) => (
                    <button
                      className="suggestion-chip"
                      type="button"
                      key={key}
                      onClick={() => void send(t(key))}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {visibleMessages.map((message) => {
                  const content = contentText(message.content);
                  if (message.role === "user") {
                    return (
                      <div className="message" key={message.id}>
                        <div className="msg-avatar">U</div>
                        <div className="msg-body">
                          <div className="msg-role">{t("chat.you")}</div>
                          <div className="msg-text">
                            <p style={{ whiteSpace: "pre-wrap" }}>{content}</p>
                          </div>
                          {messageTimes[message.id] && (
                            <span className="help">{formatTime(messageTimes[message.id])}</span>
                          )}
                        </div>
                      </div>
                    );
                  }
                  if (message.role === "assistant") {
                    return (
                      <div className="message" key={message.id}>
                        <div className="msg-avatar assistant">
                          <Pulse size={14} aria-hidden="true" />
                        </div>
                        <div className="msg-body">
                          <div className="msg-role">{t("chat.assistant")}</div>
                          <AssistantMessageBody content={content} />
                          {messageTimes[message.id] && (
                            <span className="help">{formatTime(messageTimes[message.id])}</span>
                          )}
                        </div>
                      </div>
                    );
                  }
                  if (message.role === "activity") {
                    if (message.activityType === "agent-outcome") {
                      const outcome = message.content as { message?: unknown; status?: unknown };
                      if (typeof outcome.message === "string") {
                        return outcome.status === "stopped" ? (
                          <p className="help" key={message.id}>
                            {outcome.message}
                          </p>
                        ) : (
                          <Notice tone="danger" key={message.id}>
                            {outcome.message}
                          </Notice>
                        );
                      }
                    }
                    if (message.activityType === "mcp-app") {
                      const content = message.content as { tool_name?: unknown; resource_uri?: unknown };
                      return (
                        <div className="mcp-app" key={message.id}>
                          <div className="mcp-app-head">
                            <div className="mcp-app-title">
                              <span>
                                {typeof content.tool_name === "string" ? content.tool_name : t("chat.mcp")}
                              </span>
                              <span className="badge info">{t("chat.mcpSub")}</span>
                            </div>
                          </div>
                          <div className="mcp-app-body">
                            <pre className="detail-code">
                              {truncate(JSON.stringify(message.content), 800)}
                            </pre>
                          </div>
                        </div>
                      );
                    }
                  }
                  if (message.role === "tool" && message.error) {
                    return (
                      <Notice tone="warning" key={message.id}>
                        {message.error}
                      </Notice>
                    );
                  }
                  return null;
                })}
                {steps.length > 0 && <ToolSteps title={t("chat.steps")} steps={steps} />}
                {running && !hasFinalText && (
                  <div className="timeline-step">
                    <span className="icon spin" aria-hidden="true">
                      <Pulse size={14} />
                    </span>
                    <div>{activity || t("chat.thinking")}</div>
                  </div>
                )}
                {stopped && <p className="help">{t("chat.stop")}</p>}
                {error && (
                  <Notice tone="danger" role="alert">
                    <div className="toolbar-inline">
                      <span>{error}</span>
                      <button
                        className="btn sm"
                        type="button"
                        style={{ marginLeft: "auto" }}
                        onClick={() => void runAgent()}
                      >
                        {t("common.retry")}
                      </button>
                    </div>
                  </Notice>
                )}
                {receipt && (
                  <ReceiptCard
                    receipt={receipt}
                    onOpen={() =>
                      void navigate({
                        to: "/dashboards/$dashboardId",
                        params: { dashboardId: receipt.href.split("/").pop() ?? DEMO_DASHBOARD_ID },
                      })
                    }
                  />
                )}
              </>
            )}
          </div>

          <form className="composer" onSubmit={submit}>
            <div className="suggestion-row">
              {(["chat.suggestion1", "chat.suggestion2", "chat.suggestion3"] as const).map((key) => (
                <button
                  className="suggestion-chip"
                  type="button"
                  key={key}
                  disabled={running || !ready}
                  onClick={() => void send(t(key))}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            <div className="composer-box">
              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={running ? t("chat.running") : t("chat.placeholder")}
                aria-label={t("chat.placeholder")}
                disabled={!ready || running}
              />
              <div className="composer-actions">
                <span className="composer-hint">{t("chat.composerHint")}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {running ? (
                    <button
                      className="icon-btn bordered"
                      type="button"
                      onClick={stop}
                      aria-label={t("chat.stop")}
                    >
                      <Stop size={14} />
                    </button>
                  ) : null}
                  <button className="btn primary" type="submit" disabled={!input.trim() || !ready || running}>
                    <PaperPlaneTilt size={14} aria-hidden="true" />
                    {t("chat.send")}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </section>

        <SessionCard
          session={{
            threadId,
            agentLabel: t("chat.agent"),
            rangeLabel: t(`range.${range}`),
            service:
              /checkout|payments|cart|gateway|search/i.exec(
                messages.map((message) => contentText(message.content)).join(" "),
              )?.[0] ?? "—",
            permissions: viewer?.role ? `${viewer.role}` : t("chat.readTelemetry"),
            linkedDashboard: receipt?.dashboardName,
            linkedDashboardId: receipt ? receipt.href.split("/").pop() : undefined,
            mcp: "streamable HTTP",
            statusLabel: t("chat.statusReady"),
          }}
        />
      </div>

      <SidePanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={t("chat.historyTitle")}
        footer={
          <button className="btn" type="button" onClick={() => setHistoryOpen(false)}>
            {t("common.close")}
          </button>
        }
      >
        {threadsQuery.isPending ? (
          <LoadingState label={t("common.loading")} />
        ) : threadsQuery.isError ? (
          <ErrorState
            message={errorMessage(threadsQuery.error, t("common.errorTitle"))}
            onRetry={() => void threadsQuery.refetch()}
          />
        ) : (threadsQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState title={t("chat.noThreads")} />
        ) : (
          <div className="chat-thread-drawer-list">
            {threadsQuery.data?.items.map((thread) => (
              <ChatThreadRow
                key={thread.id}
                thread={thread}
                active={thread.id === threadId}
                onOpen={() => {
                  setHistoryOpen(false);
                  void navigate({ to: "/chat/$threadId", params: { threadId: thread.id } });
                }}
                onRename={() => {
                  setHistoryOpen(false);
                  openRename({ id: thread.id, title: thread.title || t("chat.newChat") });
                }}
                onDelete={() => {
                  setHistoryOpen(false);
                  openDelete({ id: thread.id, title: thread.title || t("chat.newChat") });
                }}
              />
            ))}
          </div>
        )}
      </SidePanel>

      <Modal
        open={renameTarget !== null}
        onClose={closeThreadDialog}
        title={t("chat.renameTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={closeThreadDialog} disabled={threadBusy}>
              {t("common.cancel")}
            </button>
            <button
              className="btn primary"
              type="submit"
              form="chat-rename-form"
              disabled={threadBusy || !renameValue.trim()}
            >
              {threadBusy ? t("common.loading") : t("common.save")}
            </button>
          </>
        }
      >
        <form id="chat-rename-form" onSubmit={submitRename}>
          <label className="field">
            <span className="label">{t("chat.renameLabel")}</span>
            <input
              className="input"
              value={renameValue}
              maxLength={120}
              autoFocus
              onChange={(event) => setRenameValue(event.target.value)}
            />
          </label>
        </form>
        {threadError && (
          <Notice tone="danger" className="section-card-gap">
            {threadError}
          </Notice>
        )}
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={closeThreadDialog}
        title={t("chat.deleteTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={closeThreadDialog} disabled={threadBusy}>
              {t("common.cancel")}
            </button>
            <button
              className="btn danger"
              type="button"
              onClick={() => void confirmDelete()}
              disabled={threadBusy}
            >
              {threadBusy ? t("common.loading") : t("common.delete")}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{t("chat.deleteBody", { name: deleteTarget?.title ?? "" })}</p>
        {threadError && (
          <Notice tone="danger" className="section-card-gap">
            {threadError}
          </Notice>
        )}
      </Modal>
    </>
  );
}

export function ChatPage({ threadId, prompt }: { threadId?: string; prompt?: string }) {
  const { isLive, agentAvailable } = useSession();
  if (isLive && agentAvailable) return <LiveChatPage routeThreadId={threadId} prompt={prompt} />;
  return <UnavailableChatPage initialThreadId={threadId} />;
}
