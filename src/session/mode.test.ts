import { describe, expect, it } from "vitest";
import { resolveSessionMode, type SessionModeInput } from "./mode";

function input(overrides: Partial<SessionModeInput> = {}): SessionModeInput {
  return {
    statusPending: false,
    statusSuccess: true,
    statusError: false,
    authEnabled: true,
    viewerPending: false,
    viewerError: false,
    viewerPresent: false,
    ...overrides,
  };
}

describe("session mode", () => {
  it("marks an auth status failure as unavailable instead of preview", () => {
    expect(resolveSessionMode(input({ statusSuccess: false, statusError: true }))).toBe("unavailable");
  });

  it("marks a viewer failure as unavailable instead of preview", () => {
    expect(resolveSessionMode(input({ viewerError: true }))).toBe("unavailable");
  });

  it("distinguishes no-session preview from a live session", () => {
    expect(resolveSessionMode(input())).toBe("preview");
    expect(resolveSessionMode(input({ viewerPresent: true }))).toBe("live");
    expect(resolveSessionMode(input({ authEnabled: false }))).toBe("live");
  });

  it("keeps the boot screen while auth is still resolving", () => {
    expect(resolveSessionMode(input({ statusPending: true, statusSuccess: false }))).toBe("loading");
    expect(resolveSessionMode(input({ viewerPending: true }))).toBe("loading");
  });
});
