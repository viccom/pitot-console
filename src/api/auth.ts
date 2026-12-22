import { ApiError, pitotFetch, request } from "./client";
import type { AuthStatus, Viewer } from "./types";

export function getAuthStatus(signal?: AbortSignal): Promise<AuthStatus> {
  return request<AuthStatus>("/api/auth/status", { signal });
}

export async function getViewer(signal?: AbortSignal): Promise<Viewer | null> {
  try {
    const payload = await request<Partial<Viewer> | null>("/api/auth/me", { signal });
    if (!payload || typeof payload.id !== "string" || payload.id === "") {
      throw new ApiError("The viewer response is missing an id.", 200, "invalid_response");
    }
    return {
      id: payload.id,
      email: typeof payload.email === "string" ? payload.email : "",
      display_name: typeof payload.display_name === "string" ? payload.display_name : "",
      status: payload.status === "suspended" ? "suspended" : "active",
      role: typeof payload.role === "string" ? payload.role : "",
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function logout(): Promise<void> {
  const response = await pitotFetch("/api/auth/logout", { method: "POST" });
  if (!response.ok && response.status !== 401) {
    throw new ApiError("Sign-out failed — your session is still active.", response.status);
  }
  window.location.assign("/");
}
