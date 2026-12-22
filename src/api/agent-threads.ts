import type { Message } from "@ag-ui/client";
import { ApiError, request } from "./client";
import type { AgentThreadPage, AgentThreadSummary } from "./types";

export type AgentThread = {
  id?: string;
  title?: string;
  messages?: Message[];
  updated_at?: string;
};

export async function listAgentThreads(
  options: { query?: string; cursor?: string; pageSize?: number } = {},
  signal?: AbortSignal,
): Promise<AgentThreadPage> {
  const params = new URLSearchParams({ page_size: String(options.pageSize ?? 30) });
  if (options.query) params.set("q", options.query);
  if (options.cursor) params.set("cursor", options.cursor);
  return request<AgentThreadPage>(`/api/agent/threads?${params.toString()}`, { signal });
}

export async function getAgentThread(id: string, signal?: AbortSignal): Promise<AgentThread | null> {
  try {
    return await request<AgentThread>(`/api/agent/threads/${encodeURIComponent(id)}`, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function renameAgentThread(id: string, title: string): Promise<AgentThreadSummary> {
  return request<AgentThreadSummary>(`/api/agent/threads/${encodeURIComponent(id)}`, {
    method: "PATCH",
    json: { title },
  });
}

export function deleteAgentThread(id: string): Promise<void> {
  return request<void>(`/api/agent/threads/${encodeURIComponent(id)}`, { method: "DELETE" });
}
