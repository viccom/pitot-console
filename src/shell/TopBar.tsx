import {
  Clock,
  Copy,
  GearSix,
  Globe,
  List,
  MagnifyingGlass,
  Moon,
  SignOut,
  Sun,
} from "@phosphor-icons/react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { logout } from "@/api/auth";
import { errorMessage } from "@/api/client";
import { Popover } from "@/components/Popover";
import { useToast } from "@/components/ToastProvider";
import { copyText } from "@/lib/clipboard";
import { cx } from "@/lib/cx";
import { setLanguage, type Language } from "@/i18n";
import { useSession } from "@/session/SessionProvider";
import { timeRanges, useTimeRange } from "@/session/TimeRangeProvider";
import { useTheme, type Accent, type Density, type ThemeMode } from "@/theme/ThemeProvider";
import { useShellMeta } from "./ShellMeta";

const accentSwatches: Array<{ accent: Accent; color: string }> = [
  { accent: "teal", color: "#0e6f7a" },
  { accent: "blue", color: "#215fbd" },
  { accent: "violet", color: "#654bd0" },
  { accent: "amber", color: "#9b5d08" },
];

function sectionForPath(pathname: string): { sectionKey: string; section: string } {
  if (pathname.startsWith("/dashboards")) return { sectionKey: "page.dashboards", section: "dashboards" };
  if (pathname.startsWith("/explore")) return { sectionKey: "page.explore", section: "explore" };
  if (pathname.startsWith("/logs")) return { sectionKey: "page.logs", section: "logs" };
  if (pathname.startsWith("/traces")) return { sectionKey: "page.traces", section: "traces" };
  if (pathname.startsWith("/alerts")) return { sectionKey: "page.alerts", section: "alerts" };
  if (pathname.startsWith("/chat")) return { sectionKey: "page.chat", section: "chat" };
  if (pathname.startsWith("/settings")) return { sectionKey: "page.settings", section: "settings" };
  return { sectionKey: "page.dashboards", section: "dashboards" };
}

export function TopBar({ onOpenRail, onOpenPalette }: { onOpenRail: () => void; onOpenPalette: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const theme = useTheme();
  const { range, setRange } = useTimeRange();
  const { mode, viewer, status, isLive, agentAvailable } = useSession();
  const meta = useShellMeta();
  const [openMenu, setOpenMenu] = useState<"time" | "theme" | "account" | null>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const section = sectionForPath(pathname);
  const sectionLabel = t(section.sectionKey);
  const showTitle = Boolean(meta.title && meta.title !== sectionLabel);
  const language: Language = i18n.resolvedLanguage === "en" ? "en" : "zh";
  const showTime =
    section.section !== "alerts" && section.section !== "chat" && section.section !== "settings";
  const showStatus = section.section !== "chat";
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform ?? "") ? "⌘K" : "Ctrl K";
  const accountLabel =
    viewer?.display_name?.trim() || viewer?.email?.trim() || (mode === "preview" ? "Preview" : "Account");
  const initial = accountLabel.charAt(0).toUpperCase();

  const copyLink = async () => {
    const copied = await copyText(window.location.href);
    toast(copied ? t("demo.copiedLink") : t("common.copyFailed"));
  };

  const selectRange = (next: (typeof timeRanges)[number]) => {
    setRange(next);
    const url = new URL(window.location.href);
    url.searchParams.set("range", next);
    void navigate({ href: `${url.pathname}${url.search}${url.hash}`, replace: true });
  };

  const signOut = async () => {
    try {
      await logout();
    } catch (error) {
      toast(errorMessage(error, t("common.errorTitle")));
    }
  };

  return (
    <header className="topbar" id="topbar">
      <button
        className="icon-btn mobile-menu"
        type="button"
        onClick={onOpenRail}
        aria-label={t("a11y.openNavigation")}
      >
        <List size={18} />
      </button>
      <div className="breadcrumbs">
        <span className={showTitle ? undefined : "breadcrumb-current"}>{sectionLabel}</span>
        {showTitle && (
          <>
            <span>/</span>
            <strong className="truncate">{meta.title}</strong>
          </>
        )}
      </div>
      <div className="topbar-spacer" />
      <button
        className="search-trigger"
        type="button"
        onClick={onOpenPalette}
        aria-label={t("topbar.search")}
      >
        <MagnifyingGlass size={15} aria-hidden="true" />
        <span className="search-label">{t("topbar.search")}</span>
        <span className="kbd">{shortcut}</span>
      </button>
      {showTime && (
        <Popover
          open={openMenu === "time"}
          onOpenChange={(open) => setOpenMenu(open ? "time" : null)}
          label={t("time.title")}
          trigger={(props) => (
            <button className="context-pill" type="button" {...props}>
              <Clock size={14} aria-hidden="true" />
              <span>{t(`range.${range}`)}</span>
            </button>
          )}
        >
          {(close) => (
            <>
              <p className="popover-title">{t("time.title")}</p>
              <p className="popover-title">{t("time.quick")}</p>
              <div className="time-quick">
                {timeRanges.map((item) => (
                  <button
                    key={item}
                    className={cx("menu-row", item === range && "selected")}
                    type="button"
                    onClick={() => {
                      selectRange(item);
                      close();
                    }}
                  >
                    {t(`range.${item}`)}
                  </button>
                ))}
              </div>
            </>
          )}
        </Popover>
      )}
      {showStatus && mode !== "loading" && (
        <span className={cx("live-indicator", mode === "preview" && "preview")}>
          <span className="live-dot" aria-hidden="true" />
          <span>{mode === "live" ? t("shell.live") : t("shell.preview")}</span>
        </span>
      )}
      <div className="topbar-right">
        <button
          className="topbar-btn"
          type="button"
          aria-label={t("a11y.switchLanguage")}
          onClick={() => setLanguage(language === "zh" ? "en" : "zh")}
        >
          {language === "zh" ? "EN" : "中文"}
        </button>
        <Popover
          open={openMenu === "theme"}
          onOpenChange={(open) => setOpenMenu(open ? "theme" : null)}
          label={t("theme.title")}
          trigger={(props) => (
            <button className="topbar-btn icon-only" type="button" {...props} aria-label={t("topbar.theme")}>
              {theme.resolved === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          )}
        >
          <p className="popover-title">{t("theme.mode")}</p>
          {(["light", "dark", "system", "high-contrast"] as ThemeMode[]).map((item) => (
            <label className="radio-row" key={item}>
              <input
                type="radio"
                name="theme-mode"
                value={item}
                checked={theme.mode === item}
                onChange={() => theme.setMode(item)}
              />
              <span>{t(item === "high-contrast" ? "theme.highContrast" : `theme.${item}`)}</span>
            </label>
          ))}
          <div className="popover-section">
            <p className="popover-title">{t("theme.accent")}</p>
            <div className="swatches">
              {accentSwatches.map(({ accent, color }) => (
                <button
                  key={accent}
                  className={cx("swatch", theme.accent === accent && "selected")}
                  type="button"
                  style={{ "--swatch": color } as CSSProperties}
                  aria-label={t(`accent.${accent}`)}
                  aria-pressed={theme.accent === accent}
                  onClick={() => theme.setAccent(accent)}
                />
              ))}
            </div>
          </div>
          <div className="popover-section">
            <p className="popover-title">{t("theme.density")}</p>
            {(["comfortable", "compact"] as Density[]).map((item) => (
              <label className="radio-row" key={item}>
                <input
                  type="radio"
                  name="density"
                  value={item}
                  checked={theme.density === item}
                  onChange={() => theme.setDensity(item)}
                />
                <span>{t(`theme.${item}`)}</span>
              </label>
            ))}
          </div>
        </Popover>
        <Popover
          open={openMenu === "account"}
          onOpenChange={(open) => setOpenMenu(open ? "account" : null)}
          label={t("topbar.account")}
          trigger={(props) => (
            <button
              className="topbar-btn icon-only"
              type="button"
              {...props}
              aria-label={t("topbar.account")}
            >
              <span className="avatar">{initial}</span>
            </button>
          )}
        >
          <p className="popover-title">{t("topbar.account")}</p>
          <div className="menu-row">
            <span className="avatar">{initial}</span>
            <span>
              <strong>{mode === "preview" ? t("shell.preview") : accountLabel}</strong>
              <span className="muted" style={{ display: "block", fontSize: 11 }}>
                {mode === "live"
                  ? viewer?.role || (agentAvailable ? t("chat.agentReady") : t("chat.agentUnavailable"))
                  : t("shell.previewBody")}
              </span>
            </span>
          </div>
          <div className="popover-section">
            <button
              className="menu-row menu-button"
              type="button"
              onClick={() => {
                setOpenMenu(null);
                void navigate({ to: "/settings" });
              }}
            >
              <GearSix size={15} aria-hidden="true" />
              <span>{t("topbar.settings")}</span>
            </button>
            <button className="menu-row menu-button" type="button" onClick={() => void copyLink()}>
              <Copy size={15} aria-hidden="true" />
              <span>{t("topbar.copyLink")}</span>
            </button>
            <a className="menu-row menu-button" href="/">
              <Globe size={15} aria-hidden="true" />
              <span>{t("shell.openOfficial")}</span>
            </a>
            {isLive ? (
              <button className="menu-row menu-button" type="button" onClick={() => void signOut()}>
                <SignOut size={15} aria-hidden="true" />
                <span>{t("topbar.signout")}</span>
              </button>
            ) : (
              <a className="menu-row menu-button" href="/">
                <SignOut size={15} aria-hidden="true" />
                <span>{t("shell.signIn")}</span>
              </a>
            )}
          </div>
          {status?.setup_required && (
            <p className="help" style={{ padding: "8px 6px 0" }}>
              {t("shell.openOfficial")}
            </p>
          )}
        </Popover>
      </div>
    </header>
  );
}
