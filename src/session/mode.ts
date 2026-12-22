export type SessionMode = "loading" | "live" | "preview" | "unavailable";

export type SessionModeInput = {
  statusPending: boolean;
  statusSuccess: boolean;
  statusError: boolean;
  authEnabled: boolean;
  viewerPending: boolean;
  viewerError: boolean;
  viewerPresent: boolean;
};

export function resolveSessionMode(input: SessionModeInput): SessionMode {
  if (input.statusPending) return "loading";
  if (input.statusError || input.viewerError) return "unavailable";
  if (input.statusSuccess && !input.authEnabled) return "live";
  if (input.statusSuccess && input.viewerPending) return "loading";
  if (input.viewerPresent) return "live";
  return "preview";
}
