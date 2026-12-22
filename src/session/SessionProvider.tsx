import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { getAuthStatus, getViewer } from "@/api/auth";
import type { AuthStatus, Viewer } from "@/api/types";
import { resolveSessionMode, type SessionMode } from "./mode";

export type { SessionMode } from "./mode";

type SessionContextValue = {
  mode: SessionMode;
  isLive: boolean;
  status: AuthStatus | null;
  viewer: Viewer | null;
  agentAvailable: boolean;
  statusUnavailable: boolean;
  reload: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: ["auth-status"],
    queryFn: ({ signal }) => getAuthStatus(signal),
    retry: false,
    staleTime: 60_000,
  });
  const authEnabled = statusQuery.data?.auth_enabled ?? true;
  const viewerQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: ({ signal }) => getViewer(signal),
    enabled: statusQuery.isSuccess && authEnabled,
    retry: false,
    staleTime: 30_000,
  });

  const status = statusQuery.data ?? null;
  const viewer = viewerQuery.data ?? null;
  const statusUnavailable = statusQuery.isError || viewerQuery.isError;
  const mode = resolveSessionMode({
    statusPending: statusQuery.isPending,
    statusSuccess: statusQuery.isSuccess,
    statusError: statusQuery.isError,
    authEnabled,
    viewerPending: viewerQuery.isPending,
    viewerError: viewerQuery.isError,
    viewerPresent: Boolean(viewer),
  });

  const reload = useCallback(() => {
    void statusQuery.refetch();
    void viewerQuery.refetch();
  }, [statusQuery, viewerQuery]);

  const viewerRef = useRef(viewer);
  useEffect(() => {
    viewerRef.current = viewer;
  }, [viewer]);
  useEffect(() => {
    const onUnauthorized = () => {
      if (!viewerRef.current) return;
      queryClient.clear();
      void statusQuery.refetch();
      void viewerQuery.refetch();
    };
    window.addEventListener("pitot:unauthorized", onUnauthorized);
    return () => window.removeEventListener("pitot:unauthorized", onUnauthorized);
  }, [queryClient, statusQuery, viewerQuery]);

  const value = useMemo<SessionContextValue>(
    () => ({
      mode,
      isLive: mode === "live",
      status,
      viewer,
      agentAvailable: status?.agent_available ?? false,
      statusUnavailable,
      reload,
    }),
    [mode, status, viewer, statusUnavailable, reload],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
