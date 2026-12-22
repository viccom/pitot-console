import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, LoadingState } from "@/components/DataState";
import { PreviewBanner } from "@/components/PreviewBanner";
import { useSession } from "@/session/SessionProvider";
import { readUrlTimeRange, useTimeRange } from "@/session/TimeRangeProvider";
import { CommandPalette } from "./CommandPalette";
import { Rail } from "./Rail";
import { ShellMetaProvider } from "./ShellMeta";
import { TopBar } from "./TopBar";

function useUrlTimeRange() {
  const { range, setRange } = useTimeRange();
  const navigate = useNavigate();
  const location = useRouterState({
    select: (state) => state.location,
  });

  useEffect(() => {
    const urlRange = readUrlTimeRange(window.location.search);
    if (urlRange) {
      setRange(urlRange);
      return;
    }

    const url = new URL(window.location.href);
    url.searchParams.set("range", range);
    void navigate({ href: `${url.pathname}${url.search}${url.hash}`, replace: true });
  }, [location.href, location.pathname, location.searchStr, navigate, range, setRange]);
}

export function AppShell() {
  const { t } = useTranslation();
  const { mode, reload } = useSession();
  useUrlTimeRange();
  const [railOpen, setRailOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (mode === "loading") {
    return (
      <div className="boot-screen">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            π
          </span>
          <span className="brand-name">Pitot Console</span>
        </div>
        <LoadingState label={t("shell.loadingSession")} />
      </div>
    );
  }

  if (mode === "unavailable") {
    return (
      <div className="boot-screen">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            π
          </span>
          <span className="brand-name">Pitot Console</span>
        </div>
        <ErrorState
          title={t("shell.unavailableTitle")}
          message={t("shell.unavailableBody")}
          action={
            <button className="btn primary" type="button" onClick={reload}>
              {t("shell.retrySession")}
            </button>
          }
        />
      </div>
    );
  }

  return (
    <ShellMetaProvider>
      <a className="skip-link" href="#main">
        {t("a11y.skip")}
      </a>
      <div className="app">
        <Rail open={railOpen} onClose={() => setRailOpen(false)} />
        <div
          className={`rail-backdrop${railOpen ? " open" : ""}`}
          onClick={() => setRailOpen(false)}
          aria-hidden="true"
        />
        <div className="workspace">
          <TopBar onOpenRail={() => setRailOpen(true)} onOpenPalette={() => setPaletteOpen(true)} />
          <main className="main" id="main" tabIndex={-1}>
            <PreviewBanner />
            <Suspense fallback={<LoadingState label={t("common.loading")} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </ShellMetaProvider>
  );
}
