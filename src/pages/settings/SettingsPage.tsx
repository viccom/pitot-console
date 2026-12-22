import { Check, Copy, Globe, Key, PlugsConnected, Trash } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "@/api/client";
import {
  collectorConfig,
  createIngestToken,
  getIngestSettings,
  listIngestTokens,
  listOAuthConnections,
  overTLS,
  revokeIngestToken,
  revokeOAuthConnection,
  type CreatedIngestToken,
  type IngestToken,
  type OAuthConnection,
} from "@/api/settings";
import { EmptyState, ErrorState, LoadingState } from "@/components/DataState";
import { Modal } from "@/components/Modal";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/ToastProvider";
import { setLanguage, type Language } from "@/i18n";
import { copyText } from "@/lib/clipboard";
import { formatRelativeDate } from "@/lib/format";
import { useSession } from "@/session/SessionProvider";
import { useSetShellMeta } from "@/shell/ShellMeta";
import { useTheme, type Accent, type Density, type ThemeMode } from "@/theme/ThemeProvider";

const accentSwatches: Array<{ accent: Accent; color: string }> = [
  { accent: "teal", color: "#0e6f7a" },
  { accent: "blue", color: "#215fbd" },
  { accent: "violet", color: "#654bd0" },
  { accent: "amber", color: "#9b5d08" },
];

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  return (
    <div className="settings-copy-row">
      <div style={{ minWidth: 0 }}>
        <div className="settings-copy-label">{label}</div>
        <code className="settings-copy-value">{value}</code>
      </div>
      <button
        className="btn sm"
        type="button"
        onClick={() =>
          void copyText(value).then((ok) => toast(ok ? t("settings.copied") : t("common.copyFailed")))
        }
      >
        <Copy size={13} aria-hidden="true" />
        {t("settings.copy")}
      </button>
    </div>
  );
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  return (
    <div>
      <div className="settings-copy-label">{label}</div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 6 }}>
        <button
          className="btn sm"
          type="button"
          onClick={() =>
            void copyText(value).then((ok) => toast(ok ? t("settings.copied") : t("common.copyFailed")))
          }
        >
          <Copy size={13} aria-hidden="true" />
          {t("settings.copy")}
        </button>
      </div>
      <pre className="detail-code settings-config">{value}</pre>
    </div>
  );
}

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const { isLive, status, viewer, agentAvailable } = useSession();

  useSetShellMeta({ section: "settings", title: t("settings.title") });

  const [endpointOverride, setEndpointOverride] = useState("");
  const [tokenName, setTokenName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [created, setCreated] = useState<CreatedIngestToken | null>(null);
  const [revoking, setRevoking] = useState<IngestToken | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [disconnecting, setDisconnecting] = useState<OAuthConnection | null>(null);
  const [disconnectError, setDisconnectError] = useState("");
  const [disconnectBusy, setDisconnectBusy] = useState(false);

  const language: Language = i18n.resolvedLanguage === "en" ? "en" : "zh";
  const canManageTokens = !status?.auth_enabled || viewer?.role === "admin";

  const ingestQuery = useQuery({
    queryKey: ["settings", "ingest"],
    queryFn: ({ signal }) => getIngestSettings(signal),
    enabled: isLive,
    retry: false,
  });
  const tokensQuery = useQuery({
    queryKey: ["settings", "ingest", "tokens"],
    queryFn: ({ signal }) => listIngestTokens(signal),
    enabled: isLive && canManageTokens,
    retry: false,
  });
  const agentsQuery = useQuery({
    queryKey: ["settings", "oauth", "connections"],
    queryFn: ({ signal }) => listOAuthConnections(signal),
    enabled: isLive,
    retry: false,
  });

  const ingest = ingestQuery.data;
  const endpoint = endpointOverride.trim() || ingest?.suggested_endpoint || "";
  const config = ingest ? collectorConfig(endpoint, ingest.header_name, ingest.tls_configured) : "";
  const tokens = tokensQuery.data?.tokens ?? [];
  const maxTokens = tokensQuery.data?.max_active ?? 0;
  const atLimit = Boolean(tokensQuery.data) && tokens.length >= maxTokens;

  const submitToken = async (event: FormEvent) => {
    event.preventDefault();
    const name = tokenName.trim();
    if (!name || creating || atLimit) return;
    setCreating(true);
    setCreateError("");
    setCreated(null);
    try {
      await queryClient.cancelQueries({ queryKey: ["settings", "ingest", "tokens"], exact: true });
      const result = await createIngestToken(name);
      setCreated(result);
      setTokenName("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["settings", "ingest", "tokens"], exact: true }),
        queryClient.invalidateQueries({ queryKey: ["settings", "ingest"], exact: true }),
      ]);
    } catch (error) {
      setCreateError(errorMessage(error, t("common.errorTitle")));
    } finally {
      setCreating(false);
    }
  };

  const confirmRevoke = async () => {
    if (!revoking) return;
    setRevokeBusy(true);
    setRevokeError("");
    try {
      await revokeIngestToken(revoking.id);
      setRevoking(null);
      await queryClient.invalidateQueries({ queryKey: ["settings", "ingest", "tokens"], exact: true });
      toast(t("settings.revoked"));
    } catch (error) {
      setRevokeError(errorMessage(error, t("common.errorTitle")));
    } finally {
      setRevokeBusy(false);
    }
  };

  const confirmDisconnect = async () => {
    if (!disconnecting) return;
    setDisconnectBusy(true);
    setDisconnectError("");
    try {
      await revokeOAuthConnection(disconnecting.client_id);
      setDisconnecting(null);
      await queryClient.invalidateQueries({ queryKey: ["settings", "oauth", "connections"] });
      toast(t("settings.disconnected"));
    } catch (error) {
      setDisconnectError(errorMessage(error, t("common.errorTitle")));
    } finally {
      setDisconnectBusy(false);
    }
  };

  return (
    <div className="settings-layout">
      <PageHeader
        eyebrow={
          <>
            <span>{t("page.settings")}</span>
          </>
        }
        title={t("settings.title")}
        description={t("settings.description")}
        actions={
          <a className="btn" href="/">
            <Globe size={14} aria-hidden="true" />
            {t("settings.officialConsole")}
          </a>
        }
      />

      <section className="card" aria-labelledby="settings-appearance-title">
        <div className="card-header">
          <div>
            <h2 className="card-title" id="settings-appearance-title">
              {t("settings.appearance")}
            </h2>
          </div>
        </div>
        <div className="card-body settings-grid-2">
          <div className="field">
            <span className="label">{t("settings.theme")}</span>
            <div className="settings-choice-grid">
              {(["light", "dark", "system", "high-contrast"] as ThemeMode[]).map((item) => (
                <label className="radio-row" key={item}>
                  <input
                    type="radio"
                    name="settings-theme"
                    checked={theme.mode === item}
                    onChange={() => theme.setMode(item)}
                  />
                  <span>{t(item === "high-contrast" ? "theme.highContrast" : `theme.${item}`)}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">{t("settings.accent")}</span>
            <div className="swatches" style={{ paddingLeft: 0 }}>
              {accentSwatches.map(({ accent, color }) => (
                <button
                  key={accent}
                  className={`swatch${theme.accent === accent ? " selected" : ""}`}
                  type="button"
                  style={{ "--swatch": color } as CSSProperties}
                  aria-label={t(`accent.${accent}`)}
                  aria-pressed={theme.accent === accent}
                  onClick={() => theme.setAccent(accent)}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">{t("settings.density")}</span>
            {(["comfortable", "compact"] as Density[]).map((item) => (
              <label className="radio-row" key={item}>
                <input
                  type="radio"
                  name="settings-density"
                  checked={theme.density === item}
                  onChange={() => theme.setDensity(item)}
                />
                <span>{t(`theme.${item}`)}</span>
              </label>
            ))}
          </div>
          <div className="field">
            <span className="label">{t("settings.language")}</span>
            <div className="segmented" role="group" aria-label={t("settings.language")}>
              <button
                className={language === "zh" ? "active" : ""}
                type="button"
                aria-pressed={language === "zh"}
                onClick={() => setLanguage("zh")}
              >
                中文
              </button>
              <button
                className={language === "en" ? "active" : ""}
                type="button"
                aria-pressed={language === "en"}
                onClick={() => setLanguage("en")}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="settings-session-title">
        <div className="card-header">
          <h2 className="card-title" id="settings-session-title">
            {t("settings.session")}
          </h2>
        </div>
        <div className="card-body">
          <dl className="settings-kv">
            <dt>{t("settings.account")}</dt>
            <dd>{viewer ? viewer.display_name || viewer.email : isLive ? "—" : t("shell.preview")}</dd>
            <dt>{t("settings.role")}</dt>
            <dd>{viewer?.role || (isLive && !status?.auth_enabled ? "local" : "—")}</dd>
            <dt>{t("settings.authMode")}</dt>
            <dd className="mono">{status?.auth_mode ?? "—"}</dd>
            <dt>{t("settings.accountOwnership")}</dt>
            <dd className="mono">{status?.account_ownership ?? "—"}</dd>
            <dt>{t("settings.agentStatus")}</dt>
            <dd>
              <span className={`badge ${agentAvailable ? "success" : ""}`}>
                <span className="badge-dot" />
                {agentAvailable ? t("settings.agentReady") : t("settings.agentDisabled")}
              </span>
            </dd>
          </dl>
          {!agentAvailable && (
            <Notice tone="info" className="section-card-gap">
              <strong>{t("settings.chatDisabled")}</strong>
              <span className="help" style={{ display: "block", marginTop: 4 }}>
                {t("settings.chatDisabledHint")}
              </span>
            </Notice>
          )}
          <p className="help section-card-gap">
            {t("settings.officialConsoleHint")}{" "}
            <a href="/" style={{ color: "var(--accent)" }}>
              {t("settings.officialConsole")}
            </a>
          </p>
        </div>
      </section>

      {!isLive ? (
        <Notice tone="info">{t("settings.previewNotice")}</Notice>
      ) : (
        <>
          <section className="card" aria-labelledby="settings-telemetry-title">
            <div className="card-header">
              <div>
                <h2 className="card-title" id="settings-telemetry-title">
                  {t("settings.telemetry")}
                </h2>
                <p className="card-subtitle">{t("settings.telemetryHint")}</p>
              </div>
            </div>
            <div className="card-body">
              {ingestQuery.isPending ? (
                <LoadingState label={t("common.loading")} />
              ) : ingestQuery.isError ? (
                <ErrorState
                  message={errorMessage(ingestQuery.error, t("settings.loadError"))}
                  onRetry={() => void ingestQuery.refetch()}
                />
              ) : ingest ? (
                <>
                  <Notice
                    tone={overTLS(endpoint, ingest.tls_configured) ? "success" : "warning"}
                    className="section-card-gap"
                  >
                    {overTLS(endpoint, ingest.tls_configured) ? t("settings.tlsOk") : t("settings.tlsWarn")}
                  </Notice>
                  <div className="section-card-gap">
                    <CopyRow label={t("settings.endpoint")} value={endpoint} />
                    <CopyRow
                      label={t("settings.authorization")}
                      value={`${ingest.header_name}: Bearer <your token>`}
                    />
                  </div>
                  <label className="field section-card-gap">
                    <span className="label">{t("settings.endpointOverride")}</span>
                    <input
                      className="input mono"
                      value={endpointOverride}
                      onChange={(event) => setEndpointOverride(event.target.value)}
                      placeholder={ingest.suggested_endpoint}
                    />
                    <span className="help">{t("settings.endpointOverrideHint")}</span>
                  </label>
                  <div className="section-card-gap">
                    <p className="help">{t("settings.collectorConfigHint")}</p>
                    <CopyBlock label={t("settings.collectorConfig")} value={config} />
                  </div>
                </>
              ) : null}
            </div>
          </section>

          <section className="card" aria-labelledby="settings-tokens-title">
            <div className="card-header">
              <div>
                <h2 className="card-title" id="settings-tokens-title">
                  {t("settings.tokens")}
                </h2>
                <p className="card-subtitle">{t("settings.tokensHint")}</p>
              </div>
              <span className="badge outline">
                <Key size={12} aria-hidden="true" />
                {tokens.length}
              </span>
            </div>
            <div className="card-body">
              {!canManageTokens ? (
                <Notice tone="info">{t("settings.adminOnly")}</Notice>
              ) : (
                <>
                  {created && (
                    <div className="card settings-created-token">
                      <div className="card-body">
                        <Notice tone="warning">
                          <strong>{t("settings.tokenCreated")}</strong>
                          <span className="help" style={{ display: "block", marginTop: 4 }}>
                            {t("settings.tokenCreatedHint")}
                          </span>
                        </Notice>
                        <div className="section-card-gap">
                          <CopyRow label={t("settings.tokenValue")} value={created.ingest_token} />
                          <CopyRow
                            label={t("settings.tokenEnv")}
                            value={`INGEST_TOKEN=${created.ingest_token}`}
                          />
                          <CopyBlock
                            label={t("settings.tokenConfig")}
                            value={collectorConfig(
                              endpointOverride.trim() || created.suggested_endpoint,
                              created.header_name,
                              created.tls_configured,
                            )}
                          />
                        </div>
                        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                          <button className="btn sm" type="button" onClick={() => setCreated(null)}>
                            <Check size={13} aria-hidden="true" />
                            {t("settings.done")}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <form onSubmit={submitToken} className="section-card-gap">
                    <div style={{ display: "flex", alignItems: "flex-end", flexWrap: "wrap", gap: 8 }}>
                      <label className="field" style={{ flex: "1 1 240px" }}>
                        <span className="label">{t("settings.tokenName")}</span>
                        <input
                          className="input"
                          value={tokenName}
                          maxLength={64}
                          placeholder={t("settings.tokenNamePlaceholder")}
                          onChange={(event) => {
                            setCreateError("");
                            setTokenName(event.target.value);
                          }}
                        />
                      </label>
                      <button
                        className="btn primary"
                        type="submit"
                        disabled={!tokenName.trim() || creating || atLimit}
                      >
                        <PlugsConnected size={14} aria-hidden="true" />
                        {creating ? t("settings.creatingToken") : t("settings.createToken")}
                      </button>
                    </div>
                    {createError && (
                      <Notice tone="danger" className="section-card-gap">
                        {createError}
                      </Notice>
                    )}
                    {atLimit && (
                      <p className="help section-card-gap">
                        {t("settings.limitReached", { max: maxTokens })}
                      </p>
                    )}
                  </form>

                  <div className="section-card-gap">
                    {tokensQuery.isPending ? (
                      <LoadingState label={t("common.loading")} />
                    ) : tokensQuery.isError ? (
                      <ErrorState
                        message={errorMessage(tokensQuery.error, t("settings.loadError"))}
                        onRetry={() => void tokensQuery.refetch()}
                      />
                    ) : tokens.length === 0 ? (
                      <EmptyState title={t("settings.noTokens")} />
                    ) : (
                      <div className="result-table-wrap">
                        <table className="data-table" aria-label={t("settings.tokens")}>
                          <thead>
                            <tr>
                              <th>{t("settings.tokenName")}</th>
                              <th>{t("settings.tokenHint")}</th>
                              <th>{t("settings.created")}</th>
                              <th>{t("settings.lastUsed")}</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {tokens.map((token) => (
                              <tr key={token.id}>
                                <td>
                                  <strong>{token.name}</strong>
                                </td>
                                <td className="mono">{token.hint ? `foi_…${token.hint}` : "—"}</td>
                                <td title={token.created_at}>{formatRelativeDate(token.created_at)}</td>
                                <td title={token.last_used_at ?? undefined}>
                                  {token.last_used_at
                                    ? formatRelativeDate(token.last_used_at)
                                    : t("settings.never")}
                                </td>
                                <td>
                                  <button
                                    className="btn sm danger"
                                    type="button"
                                    onClick={() => {
                                      setRevokeError("");
                                      setRevoking(token);
                                    }}
                                  >
                                    <Trash size={13} aria-hidden="true" />
                                    {t("settings.revoke")}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="settings-agents-title">
            <div className="card-header">
              <div>
                <h2 className="card-title" id="settings-agents-title">
                  {t("settings.connectedAgents")}
                </h2>
                <p className="card-subtitle">{t("settings.connectedAgentsHint")}</p>
              </div>
            </div>
            <div className="card-body">
              {agentsQuery.isPending ? (
                <LoadingState label={t("common.loading")} />
              ) : agentsQuery.isError ? (
                <ErrorState
                  message={errorMessage(agentsQuery.error, t("settings.loadError"))}
                  onRetry={() => void agentsQuery.refetch()}
                />
              ) : (agentsQuery.data ?? []).length === 0 ? (
                <EmptyState title={t("settings.noAgents")} />
              ) : (
                <div className="settings-token-list">
                  {(agentsQuery.data ?? []).map((agent) => (
                    <div className="settings-copy-row" key={agent.client_id}>
                      <div style={{ minWidth: 0 }}>
                        <strong>{agent.client_name}</strong>
                        <div className="help">
                          {t("settings.connected")} {formatRelativeDate(agent.connected_at)}
                          {agent.scope ? ` · ${agent.scope}` : ""}
                        </div>
                      </div>
                      <button
                        className="btn sm"
                        type="button"
                        onClick={() => {
                          setDisconnectError("");
                          setDisconnecting(agent);
                        }}
                      >
                        {t("settings.disconnect")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <Modal
        open={revoking !== null}
        onClose={() => !revokeBusy && setRevoking(null)}
        title={t("settings.revokeTitle")}
        footer={
          <>
            <button className="btn" type="button" onClick={() => setRevoking(null)} disabled={revokeBusy}>
              {t("common.cancel")}
            </button>
            <button
              className="btn danger"
              type="button"
              onClick={() => void confirmRevoke()}
              disabled={revokeBusy}
            >
              {revokeBusy ? t("common.loading") : t("settings.revoke")}
            </button>
          </>
        }
      >
        {tokens.length === 1 && <Notice tone="danger">{t("settings.revokeLastBody")}</Notice>}
        <p style={{ margin: tokens.length === 1 ? "10px 0 0" : 0 }}>
          {t("settings.revokeBody", { name: revoking?.name ?? "" })}
        </p>
        {revokeError && (
          <Notice tone="danger" className="section-card-gap">
            {revokeError}
          </Notice>
        )}
      </Modal>

      <Modal
        open={disconnecting !== null}
        onClose={() => !disconnectBusy && setDisconnecting(null)}
        title={t("settings.disconnectTitle", { name: disconnecting?.client_name ?? "" })}
        footer={
          <>
            <button
              className="btn"
              type="button"
              onClick={() => setDisconnecting(null)}
              disabled={disconnectBusy}
            >
              {t("common.cancel")}
            </button>
            <button
              className="btn danger"
              type="button"
              onClick={() => void confirmDisconnect()}
              disabled={disconnectBusy}
            >
              {disconnectBusy ? t("common.loading") : t("settings.disconnect")}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{t("settings.disconnectBody")}</p>
        {disconnectError && (
          <Notice tone="danger" className="section-card-gap">
            {disconnectError}
          </Notice>
        )}
      </Modal>
    </div>
  );
}
