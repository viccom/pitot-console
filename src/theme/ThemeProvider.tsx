import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { readStorage, writeStorage } from "@/lib/storage";

export type ThemeMode = "light" | "dark" | "system" | "high-contrast";
export type ResolvedTheme = "light" | "dark" | "high-contrast";
export type Accent = "teal" | "blue" | "violet" | "amber";
export type Density = "comfortable" | "compact";

type ThemeContextValue = {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  accent: Accent;
  density: Density;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: Accent) => void;
  setDensity: (density: Density) => void;
  cycleMode: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
const themeModes: ThemeMode[] = ["light", "dark", "system", "high-contrast"];
const accents: Accent[] = ["teal", "blue", "violet", "amber"];

function storedMode(): ThemeMode {
  const value = readStorage("pitot.console.theme");
  return themeModes.includes(value as ThemeMode) ? (value as ThemeMode) : "light";
}

function storedAccent(): Accent {
  const value = readStorage("pitot.console.accent");
  return accents.includes(value as Accent) ? (value as Accent) : "teal";
}

function storedDensity(): Density {
  return readStorage("pitot.console.density") === "compact" ? "compact" : "comfortable";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(storedMode);
  const [accent, setAccentState] = useState<Accent>(storedAccent);
  const [density, setDensityState] = useState<Density>(storedDensity);
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = mode === "system" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themeMode = mode;
    root.dataset.accent = accent;
    root.dataset.density = density;
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColor) themeColor.content = resolved === "light" ? "#f2f5f8" : "#0a0f14";
  }, [resolved, mode, accent, density]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    writeStorage("pitot.console.theme", next);
  }, []);
  const setAccent = useCallback((next: Accent) => {
    setAccentState(next);
    writeStorage("pitot.console.accent", next);
  }, []);
  const setDensity = useCallback((next: Density) => {
    setDensityState(next);
    writeStorage("pitot.console.density", next);
  }, []);
  const cycleMode = useCallback(() => {
    setMode(themeModes[(themeModes.indexOf(mode) + 1) % themeModes.length]);
  }, [mode, setMode]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolved, accent, density, setMode, setAccent, setDensity, cycleMode }),
    [mode, resolved, accent, density, setMode, setAccent, setDensity, cycleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
