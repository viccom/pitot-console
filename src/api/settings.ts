import { request } from "./client";

export type IngestSettings = {
  token_required: boolean;
  suggested_endpoint: string;
  tls_configured: boolean;
  header_name: string;
};

export type IngestToken = {
  id: string;
  name: string;
  hint: string;
  created_at: string;
  last_used_at: string | null;
};

export type IngestTokenList = {
  tokens: IngestToken[];
  max_active: number;
};

export type CreatedIngestToken = IngestSettings & {
  token: IngestToken;
  ingest_token: string;
};

export type OAuthConnection = {
  client_id: string;
  client_name: string;
  connected_at: string;
  refreshed_at: string;
  scope: string;
};

export function getIngestSettings(signal?: AbortSignal): Promise<IngestSettings> {
  return request<IngestSettings>("/api/settings/ingest", { signal });
}

export async function listIngestTokens(signal?: AbortSignal): Promise<IngestTokenList> {
  return request<IngestTokenList>("/api/settings/ingest/tokens", { signal });
}

export function createIngestToken(name: string): Promise<CreatedIngestToken> {
  return request<CreatedIngestToken>("/api/settings/ingest/tokens", {
    method: "POST",
    json: { name },
  });
}

export function revokeIngestToken(id: string): Promise<unknown> {
  return request<unknown>(`/api/settings/ingest/tokens/${encodeURIComponent(id)}/revoke`, {
    method: "POST",
  });
}

export async function listOAuthConnections(signal?: AbortSignal): Promise<OAuthConnection[]> {
  const response = await request<{ connections: OAuthConnection[] }>("/api/auth/oauth/connections", {
    signal,
  });
  return response.connections;
}

export function revokeOAuthConnection(clientId: string): Promise<unknown> {
  return request<unknown>(`/api/auth/oauth/connections/${encodeURIComponent(clientId)}/revoke`, {
    method: "POST",
  });
}

export function overTLS(endpoint: string, tlsConfigured: boolean): boolean {
  const value = endpoint.trim();
  return tlsConfigured || /^https:\/\//i.test(value) || /:443$/.test(value);
}

export function collectorConfig(endpoint: string, header: string, tlsConfigured: boolean): string {
  let normalized = endpoint.trim();
  if (/^https?:\/\//i.test(normalized)) {
    try {
      const url = new URL(normalized);
      normalized = `${url.protocol}//${url.hostname}:${url.port || (url.protocol === "https:" ? "443" : "80")}`;
    } catch {
      // Keep the advertised text visible so operator input is not silently rewritten.
    }
  }
  const insecure = overTLS(normalized, tlsConfigured) ? "" : "\n    tls:\n      insecure: true";
  return `exporters:
  otlp/pitot:
    endpoint: "${normalized}"
    headers:
      ${header}: "Bearer \${env:INGEST_TOKEN}"${insecure}

service:
  pipelines:
    traces:
      exporters: [otlp/pitot]
    logs:
      exporters: [otlp/pitot]
    metrics:
      exporters: [otlp/pitot]`;
}
