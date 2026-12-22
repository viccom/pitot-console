(function () {
  "use strict";

  const I18N = window.PITOT_I18N || { zh: {}, en: {} };
  const PAGE_META = {
    dashboard: { title: "page.dashboard", breadcrumb: "page.dashboards", nav: "dashboards" },
    explore: { title: "page.explore", breadcrumb: null, nav: "explore" },
    logs: { title: "page.logs", breadcrumb: null, nav: "logs" },
    trace: { title: "page.trace", breadcrumb: "page.traces", nav: "traces" },
    alerts: { title: "page.alerts", breadcrumb: null, nav: "alerts" },
    chat: { title: "page.chat", breadcrumb: null, nav: "chat" }
  };

  const RANGE_KEYS = ["15m", "1h", "6h", "24h", "7d"];
  const NAV_ITEMS = [
    { id: "explore", href: "explore.html", icon: "compass", label: "nav.explore" },
    { id: "logs", href: "logs.html", icon: "list", label: "nav.logs" },
    { id: "traces", href: "trace.html", icon: "route", label: "nav.traces" },
    { id: "dashboards", href: "dashboard.html", icon: "grid", label: "nav.dashboards" },
    { id: "alerts", href: "alerts.html", icon: "bell", label: "nav.alerts", badge: "1" },
    { id: "chat", href: "chat.html", icon: "message", label: "nav.chat" }
  ];

  const RULE_DATA = [
    {
      name: "Checkout errors",
      description: "Error rate > 5% and throughput > 10/s",
      namespace: "shop",
      service: "checkout",
      expression: "error_rate > 0.05 && throughput > 10",
      enabled: true,
      rows: [
        { service: "checkout", state: "alerts.wouldFire", detail: "error_rate 9.3% · throughput 1,284/s" },
        { service: "cart", state: "alerts.quietResult", detail: "error_rate 1.1% · throughput 842/s" },
        { service: "payments", state: "alerts.noData", detail: "alerts.noDataReason" }
      ]
    },
    {
      name: "Payment p95 latency",
      description: "p95 > 700ms for 2 minutes",
      namespace: "shop",
      service: "payments",
      expression: "p95_latency > 700",
      enabled: true,
      rows: [
        { service: "payments", state: "alerts.quietResult", detail: "p95 412ms · throughput 842/s" },
        { service: "checkout", state: "alerts.quietResult", detail: "p95 380ms · throughput 1,284/s" },
        { service: "search", state: "alerts.noData", detail: "alerts.noDataReason" }
      ]
    },
    {
      name: "Traffic drop",
      description: "Traffic down 40% from baseline",
      namespace: "",
      service: "",
      expression: "throughput < baseline * 0.6",
      enabled: false,
      rows: [
        { service: "checkout", state: "alerts.quietResult", detail: "throughput -8% vs baseline" },
        { service: "cart", state: "alerts.quietResult", detail: "throughput +2% vs baseline" },
        { service: "payments", state: "alerts.noData", detail: "alerts.noDataReason" }
      ]
    }
  ];

  const state = {
    lang: "zh",
    themeMode: "light",
    theme: "light",
    accent: "teal",
    density: "comfortable",
    range: "1h",
    commands: [],
    commandIndex: 0,
    toastTimer: 0
  };

  const ICON_PATHS = {
    pulse: '<path d="M3 12h4l2.5-7 4 14 2.5-7H21"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 5-4.8 2 2.2-5z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/>',
    route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h5a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8 4 4 0 0 1 0 4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    message: '<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 11h8M8 15h5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/>',
    moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 7 7 0 1 0 20 15.5Z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.9-4L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.9 4L20 15"/><path d="M20 20v-5h-5"/>',
    copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/>',
    more: '<circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    dots: '<circle cx="12" cy="5" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.3" fill="currentColor" stroke="none"/>',
    edit: '<path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/><path d="m14.5 6.5 3 3"/>',
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    save: '<path d="M5 3h11l3 3v15H5V3Z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v5l3 2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    warning: '<path d="M12 3 22 20H2L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    alertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    filter: '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h7M15 18h5"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="13" cy="18" r="2"/>',
    sparkles: '<path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1L6.5 8.5l4.1-1.4L12 3Z"/><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18l3 3 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-2.5 2.5-2.5Z"/>',
    database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v6c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 11v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    shield: '<path d="M12 3 20 6v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6l8-3Z"/>',
    panelLeft: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'
  };

  function iconSVG(name) {
    const body = ICON_PATHS[name] || ICON_PATHS.info;
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function icon(name) {
    return `<span class="icon" data-icon="${name}"></span>`;
  }

  function hydrateIcons(root) {
    (root || document).querySelectorAll("[data-icon]").forEach(function (el) {
      if (el.dataset.iconReady === "1") return;
      const name = el.getAttribute("data-icon");
      el.innerHTML = iconSVG(name);
      el.dataset.iconReady = "1";
    });
  }

  function t(key, lang) {
    const selected = lang || state.lang;
    return (I18N[selected] && I18N[selected][key]) || (I18N.en && I18N.en[key]) || key;
  }

  function getStored(key, fallback) {
    try {
      return window.localStorage.getItem(key) || fallback;
    } catch (error) {
      return fallback;
    }
  }

  function setStored(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* Storage may be unavailable on file:// or private mode. */
    }
  }

  function loadPreferences() {
    state.lang = getStored("pitot.console.mock.lang", "zh") === "en" ? "en" : "zh";
    state.themeMode = getStored("pitot.console.mock.theme", "light");
    if (!["light", "dark", "system", "high-contrast"].includes(state.themeMode)) state.themeMode = "light";
    state.accent = getStored("pitot.console.mock.accent", "teal");
    if (!["teal", "blue", "violet", "amber"].includes(state.accent)) state.accent = "teal";
    state.density = getStored("pitot.console.mock.density", "comfortable") === "compact" ? "compact" : "comfortable";
    state.range = getStored("pitot.console.mock.range", "1h");
    if (!RANGE_KEYS.includes(state.range)) state.range = "1h";
  }

  function resolvedTheme() {
    if (state.themeMode === "system") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return state.themeMode;
  }

  function applyTheme(mode, persist) {
    state.themeMode = mode;
    state.theme = resolvedTheme();
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.themeMode = state.themeMode;
    if (persist !== false) setStored("pitot.console.mock.theme", state.themeMode);
    document.querySelectorAll('input[name="theme-mode"]').forEach(function (radio) {
      radio.checked = radio.value === state.themeMode;
    });
    document.querySelectorAll("[data-theme-icon]").forEach(function (el) {
      el.innerHTML = iconSVG(state.theme === "dark" || state.theme === "high-contrast" ? "sun" : "moon");
    });
  }

  function applyAccent(accent, persist) {
    state.accent = accent;
    document.documentElement.dataset.accent = accent;
    if (persist !== false) setStored("pitot.console.mock.accent", accent);
    document.querySelectorAll("[data-accent]").forEach(function (el) {
      el.classList.toggle("selected", el.getAttribute("data-accent") === accent);
    });
  }

  function applyDensity(density, persist) {
    state.density = density;
    document.documentElement.dataset.density = density;
    if (persist !== false) setStored("pitot.console.mock.density", density);
    document.querySelectorAll('input[name="density"]').forEach(function (radio) {
      radio.checked = radio.value === density;
    });
  }

  function updateRangeLabel() {
    const key = state.range === "custom" ? "range.custom" : "range." + state.range;
    document.querySelectorAll("[data-range-label]").forEach(function (el) {
      el.textContent = t(key);
    });
  }

  function renderI18n(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach(function (el) {
      const value = t(el.getAttribute("data-i18n"));
      if (value !== undefined) el.textContent = value;
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
    });
    scope.querySelectorAll("[data-i18n-aria-label]").forEach(function (el) {
      el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria-label")));
    });
    scope.querySelectorAll("[data-i18n-title]").forEach(function (el) {
      el.setAttribute("title", t(el.getAttribute("data-i18n-title")));
    });
  }

  function applyLanguage(lang, persist) {
    state.lang = lang === "en" ? "en" : "zh";
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
    document.body.dataset.lang = state.lang;
    if (persist !== false) setStored("pitot.console.mock.lang", state.lang);
    renderI18n();
    document.querySelectorAll("[data-lang-label]").forEach(function (el) {
      el.textContent = state.lang === "zh" ? "EN" : "中文";
    });
    updateRangeLabel();
    buildCommands();
    const selectedSpan = document.querySelector(".wf-row.selected");
    if (selectedSpan) selectSpan(selectedSpan);
    applyTraceFilters();
    const selectedRule = document.querySelector(".rule-row.selected");
    if (selectedRule) selectRule(Number(selectedRule.getAttribute("data-rule-index")), true);
  }

  function showToast(message) {
    let toast = document.getElementById("toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast";
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      toast.classList.remove("show");
    }, 2400);
  }

  function copyText(value, successKey) {
    const done = function () {
      showToast(t(successKey || "common.copied"));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done, done);
    } else {
      done();
    }
  }

  function renderRail() {
    const mount = document.getElementById("rail");
    if (!mount) return;
    const page = document.body.dataset.page || "";
    const activeNav = PAGE_META[page] ? PAGE_META[page].nav : "";
    const navHTML = NAV_ITEMS.map(function (item) {
      const active = item.id === activeNav ? " active" : "";
      const badge = item.badge ? `<span class="nav-badge">${item.badge}</span>` : "";
      return `<a class="nav-item${active}" href="${item.href}">${icon(item.icon)}<span data-i18n="${item.label}"></span>${badge}</a>`;
    }).join("");
    const railHTML = `
      <div class="rail-top">
        <a class="brand" href="index.html" aria-label="Pitot Console review index">
          <span class="brand-mark">${iconSVG("pulse")}</span>
          <span class="brand-name">Pitot</span>
          <span class="brand-tag" data-i18n="brand.console">Console</span>
        </a>
        <button class="icon-btn rail-close" type="button" data-action="close-rail" aria-label="Close navigation" data-i18n-aria-label="common.close">${iconSVG("x")}</button>
      </div>
      <nav class="nav-section" aria-label="Primary navigation">${navHTML}</nav>
      <div class="rail-divider"></div>
      <section class="nav-section" aria-label="Recent chats">
        <div class="nav-section-label" data-i18n="rail.recent"></div>
        <a class="rail-recent-item${page === "chat" ? " active" : ""}" href="chat.html"><span class="rail-recent-dot"></span><span class="truncate" data-i18n="rail.chat1"></span></a>
        <a class="rail-recent-item" href="chat.html"><span class="rail-recent-dot"></span><span class="truncate" data-i18n="rail.chat2"></span></a>
      </section>
      <section class="nav-section" aria-label="Saved dashboards">
        <div class="nav-section-label" data-i18n="rail.saved"></div>
        <a class="rail-recent-item${page === "dashboard" ? " active" : ""}" href="dashboard.html"><span class="rail-recent-dot"></span><span class="truncate" data-i18n="rail.board1"></span></a>
        <a class="rail-recent-item" href="dashboard.html"><span class="rail-recent-dot"></span><span class="truncate" data-i18n="rail.board2"></span></a>
      </section>
      <div class="rail-spacer"></div>
      <div class="rail-footer">
        <button class="nav-item" type="button" style="width:100%" data-toast-key="common.settingsDeferred">${icon("settings")}<span data-i18n="nav.settings"></span></button>
      </div>`;
    mount.innerHTML = railHTML;
  }

  function timePopoverHTML() {
    const quick = RANGE_KEYS.map(function (key) {
      return `<button class="menu-row" type="button" data-range="${key}"><span data-i18n="range.${key}"></span></button>`;
    }).join("");
    return `
      <div class="popover" id="time-popover" role="dialog" aria-label="Time range">
        <p class="popover-title" data-i18n="time.title"></p>
        <p class="popover-title" data-i18n="time.quick"></p>
        <div class="time-quick">${quick}</div>
        <div class="popover-section">
          <div class="time-grid">
            <label class="field"><span class="label" data-i18n="time.from"></span><input class="input" type="datetime-local" value="2026-12-22T13:31"></label>
            <label class="field"><span class="label" data-i18n="time.to"></span><input class="input" type="datetime-local" value="2026-12-22T14:31"></label>
          </div>
          <button class="btn primary sm" type="button" style="margin-top:8px;width:100%" data-action="apply-custom-time" data-i18n="time.apply"></button>
        </div>
      </div>`;
  }

  function themePopoverHTML() {
    return `
      <div class="popover" id="theme-popover" role="dialog" aria-label="Appearance">
        <p class="popover-title" data-i18n="theme.mode"></p>
        <label class="radio-row"><input type="radio" name="theme-mode" value="light"><span data-i18n="theme.light"></span></label>
        <label class="radio-row"><input type="radio" name="theme-mode" value="dark"><span data-i18n="theme.dark"></span></label>
        <label class="radio-row"><input type="radio" name="theme-mode" value="system"><span data-i18n="theme.system"></span></label>
        <label class="radio-row"><input type="radio" name="theme-mode" value="high-contrast"><span data-i18n="theme.highContrast"></span></label>
        <div class="popover-section">
          <p class="popover-title" data-i18n="theme.accent"></p>
          <div class="swatches">
            <button class="swatch" type="button" data-accent="teal" style="--swatch:#0e6f7a" aria-label="Teal" data-i18n-aria-label="accent.teal"></button>
            <button class="swatch" type="button" data-accent="blue" style="--swatch:#215fbd" aria-label="Blue" data-i18n-aria-label="accent.blue"></button>
            <button class="swatch" type="button" data-accent="violet" style="--swatch:#654bd0" aria-label="Violet" data-i18n-aria-label="accent.violet"></button>
            <button class="swatch" type="button" data-accent="amber" style="--swatch:#9b5d08" aria-label="Amber" data-i18n-aria-label="accent.amber"></button>
          </div>
        </div>
        <div class="popover-section">
          <p class="popover-title" data-i18n="theme.density"></p>
          <label class="radio-row"><input type="radio" name="density" value="comfortable"><span data-i18n="theme.comfortable"></span></label>
          <label class="radio-row"><input type="radio" name="density" value="compact"><span data-i18n="theme.compact"></span></label>
        </div>
      </div>`;
  }

  function accountPopoverHTML() {
    return `
      <div class="popover" id="account-popover" role="dialog" aria-label="Account">
        <p class="popover-title" data-i18n="topbar.account"></p>
        <div class="menu-row">
          <span class="avatar">OP</span>
          <span><strong>ops@acme.dev</strong><span class="muted" style="display:block;font-size:11px" data-i18n="topbar.role"></span></span>
        </div>
        <div class="popover-section">
          <button class="menu-row" type="button" style="width:100%;border:0;background:transparent;text-align:left" data-toast-key="common.settingsDeferred">${icon("settings")}<span data-i18n="topbar.settings"></span></button>
          <button class="menu-row" type="button" style="width:100%;border:0;background:transparent;text-align:left" data-action="copy-link">${icon("copy")}<span data-i18n="topbar.copyLink"></span></button>
          <button class="menu-row" type="button" style="width:100%;border:0;background:transparent;text-align:left" data-toast-key="common.signoutDeferred">${icon("x")}<span data-i18n="topbar.signout"></span></button>
        </div>
      </div>`;
  }

  function renderTopbar() {
    const mount = document.getElementById("topbar");
    if (!mount) return;
    const page = document.body.dataset.page || "";
    const meta = PAGE_META[page] || { title: "page.dashboard", breadcrumb: null };
    const crumb = document.body.dataset.breadcrumb || "";
    const showTime = !["alerts", "chat"].includes(page);
    const showLive = page !== "chat";
    const breadcrumbHTML = crumb
      ? `<span data-i18n="${meta.breadcrumb || meta.title}"></span><span>/</span><strong>${crumb}</strong>`
      : `<strong data-i18n="${meta.title}"></strong>`;
    mount.innerHTML = `
      <button class="icon-btn mobile-menu" type="button" data-action="open-rail" aria-label="Open navigation">${iconSVG("menu")}</button>
      <div class="breadcrumbs">${breadcrumbHTML}</div>
      <div class="topbar-spacer"></div>
      <button class="search-trigger" type="button" data-action="open-command" aria-label="Search" data-i18n-aria-label="topbar.search">
        ${iconSVG("search")}<span class="search-label" data-i18n="topbar.search"></span><span class="kbd">⌘K</span>
      </button>
      ${showTime ? `<div class="popover-wrap"><button class="context-pill" type="button" data-action="toggle-time" aria-label="Time range" data-i18n-aria-label="time.title">${iconSVG("clock")}<span data-range-label></span>${iconSVG("chevronDown")}</button>${timePopoverHTML()}</div>` : ""}
      ${showLive ? `<span class="live-indicator"><span class="live-dot"></span><span data-i18n="topbar.live"></span></span>` : ""}
      <div class="topbar-right">
        <button class="topbar-btn" type="button" data-action="toggle-lang" data-lang-label></button>
        <div class="popover-wrap">
          <button class="topbar-btn icon-only" type="button" data-action="toggle-theme" aria-label="Appearance" data-i18n-aria-label="topbar.theme"><span data-theme-icon></span></button>
          ${themePopoverHTML()}
        </div>
        <div class="popover-wrap">
          <button class="topbar-btn icon-only" type="button" data-action="toggle-account" aria-label="Account" data-i18n-aria-label="topbar.account"><span class="avatar">OP</span></button>
          ${accountPopoverHTML()}
        </div>
      </div>`;
  }

  function getCommands() {
    return [
      { group: "palette.navigate", label: t("nav.dashboards"), hint: "dashboard.html", href: "dashboard.html", icon: "grid", keywords: "dashboard dashboards overview" },
      { group: "palette.navigate", label: t("nav.explore"), hint: "explore.html", href: "explore.html", icon: "compass", keywords: "explore query search sql pitotql" },
      { group: "palette.navigate", label: t("nav.logs"), hint: "logs.html", href: "logs.html", icon: "list", keywords: "logs log search" },
      { group: "palette.navigate", label: t("nav.traces"), hint: "trace.html", href: "trace.html", icon: "route", keywords: "traces trace waterfall flame" },
      { group: "palette.navigate", label: t("nav.alerts"), hint: "alerts.html", href: "alerts.html", icon: "bell", keywords: "alerts rules firing" },
      { group: "palette.navigate", label: t("nav.chat"), hint: "chat.html", href: "chat.html", icon: "message", keywords: "chat agent ai assistant" },
      { group: "palette.actions", label: t("palette.newDashboard"), hint: t("palette.open"), action: "toast", toastKey: "common.staticNote", icon: "plus", keywords: "new create dashboard" },
      { group: "palette.actions", label: t("palette.copyLink"), hint: "⌘C", action: "copy-link", icon: "copy", keywords: "copy share link url" },
      { group: "palette.actions", label: t("palette.aiDashboard"), hint: "chat.html", href: "chat.html", icon: "sparkles", keywords: "ai agent create dashboard" },
      { group: "palette.actions", label: t("palette.toggleLanguage"), hint: "中 / EN", action: "toggle-lang", icon: "globe", keywords: "language locale english chinese" },
      { group: "palette.actions", label: t("palette.toggleTheme"), hint: "Light / Dark", action: "cycle-theme", icon: "sun", keywords: "theme dark light contrast" },
      { group: "palette.results", label: t("palette.serviceCheckout"), hint: "shop", href: "explore.html", icon: "database", keywords: "service checkout metrics logs traces" },
      { group: "palette.results", label: t("palette.servicePayments"), hint: "shop", href: "explore.html", icon: "database", keywords: "service payments metrics logs traces" },
      { group: "palette.results", label: t("palette.trace"), hint: "4bf92f3577b34da6a3ce929d0e0e4736", href: "trace.html", icon: "route", keywords: "trace id 4bf92f35" }
    ];
  }

  function renderCommands(filter) {
    const list = document.getElementById("command-list");
    if (!list) return;
    const query = (filter || "").trim().toLowerCase();
    const commands = getCommands().filter(function (command) {
      if (!query) return true;
      return (command.label + " " + command.hint + " " + command.keywords).toLowerCase().includes(query);
    });
    state.commands = commands;
    state.commandIndex = 0;
    if (!commands.length) {
      list.innerHTML = `<div class="command-empty">${t("palette.empty")}</div>`;
      return;
    }
    let html = "";
    let currentGroup = "";
    commands.forEach(function (command, index) {
      if (command.group !== currentGroup) {
        currentGroup = command.group;
        html += `<div class="command-group">${t(currentGroup)}</div>`;
      }
      html += `<button class="command-item${index === 0 ? " active" : ""}" type="button" data-command-index="${index}">${icon(command.icon)}<span style="flex:1 1 auto;min-width:0" class="truncate">${command.label}</span><span class="command-hint">${command.hint}</span></button>`;
    });
    list.innerHTML = html;
    hydrateIcons(list);
    renderI18n(list);
  }

  function buildCommands() {
    const input = document.getElementById("command-input");
    renderCommands(input ? input.value : "");
  }

  function ensureGlobalOverlays() {
    if (!document.getElementById("command-overlay")) {
      const overlay = document.createElement("div");
      overlay.className = "command-overlay";
      overlay.id = "command-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-label", "Command palette");
      overlay.innerHTML = `
        <div class="command-panel">
          <input class="command-input" id="command-input" type="search" autocomplete="off" placeholder="Search or jump to…" data-i18n-placeholder="palette.placeholder">
          <div class="command-list" id="command-list"></div>
        </div>`;
      document.body.appendChild(overlay);
    }
    if (!document.getElementById("toast")) {
      const toast = document.createElement("div");
      toast.id = "toast";
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
  }

  function openCommand() {
    ensureGlobalOverlays();
    closePopovers();
    const overlay = document.getElementById("command-overlay");
    const input = document.getElementById("command-input");
    if (!overlay) return;
    overlay.classList.add("open");
    renderCommands("");
    if (input) {
      input.value = "";
      window.setTimeout(function () { input.focus(); }, 20);
    }
  }

  function closeCommand() {
    const overlay = document.getElementById("command-overlay");
    if (overlay) overlay.classList.remove("open");
  }

  function executeCommand(command) {
    if (!command) return;
    closeCommand();
    if (command.href) {
      window.location.href = command.href;
      return;
    }
    if (command.action === "toggle-lang") {
      applyLanguage(state.lang === "zh" ? "en" : "zh");
      return;
    }
    if (command.action === "cycle-theme") {
      cycleTheme();
      return;
    }
    if (command.action === "copy-link") {
      copyText(window.location.href, "common.copyLinkDone");
      return;
    }
    if (command.action === "toast") {
      showToast(t(command.toastKey || "common.staticNote"));
    }
  }

  function moveCommand(delta) {
    const items = document.querySelectorAll("#command-list .command-item");
    if (!items.length) return;
    state.commandIndex = (state.commandIndex + delta + state.commands.length) % state.commands.length;
    items.forEach(function (item, index) {
      item.classList.toggle("active", index === state.commandIndex);
    });
    const active = items[state.commandIndex];
    if (active && active.scrollIntoView) active.scrollIntoView({ block: "nearest" });
  }

  function closePopovers() {
    document.querySelectorAll(".popover.open").forEach(function (popover) {
      popover.classList.remove("open");
    });
  }

  function togglePopover(id, trigger) {
    const target = document.getElementById(id);
    if (!target) return;
    const wasOpen = target.classList.contains("open");
    closePopovers();
    if (!wasOpen) target.classList.add("open");
    if (trigger) trigger.setAttribute("aria-expanded", String(!wasOpen));
  }

  function openDrawer(id, title) {
    const drawer = document.getElementById(id);
    const backdrop = document.getElementById("drawer-backdrop");
    if (!drawer) return;
    if (title) {
      const titleEl = drawer.querySelector("[data-drawer-title]");
      if (titleEl) titleEl.textContent = title;
    }
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    if (backdrop) backdrop.classList.add("open");
  }

  function closeDrawers() {
    document.querySelectorAll(".drawer.open").forEach(function (drawer) {
      drawer.classList.remove("open");
      drawer.setAttribute("aria-hidden", "true");
    });
    const backdrop = document.getElementById("drawer-backdrop");
    if (backdrop) backdrop.classList.remove("open");
  }

  function openRail() {
    const rail = document.getElementById("rail");
    const backdrop = document.getElementById("rail-backdrop");
    if (rail) rail.classList.add("open");
    if (backdrop) backdrop.classList.add("open");
  }

  function closeRail() {
    const rail = document.getElementById("rail");
    const backdrop = document.getElementById("rail-backdrop");
    if (rail) rail.classList.remove("open");
    if (backdrop) backdrop.classList.remove("open");
  }

  function cycleTheme() {
    const modes = ["light", "dark", "high-contrast"];
    const next = modes[(modes.indexOf(state.themeMode) + 1) % modes.length];
    applyTheme(next);
    showToast(t(next === "high-contrast" ? "theme.highContrast" : "theme." + next));
  }

  function toggleEditMode() {
    const editing = document.body.classList.toggle("is-editing");
    document.querySelectorAll("[data-edit-label]").forEach(function (el) {
      el.setAttribute("data-i18n", editing ? "dashboard.saveLayout" : "dashboard.edit");
    });
    renderI18n();
    if (!editing) showToast(t("dashboard.editSaved"));
  }

  function cancelEditMode() {
    document.body.classList.remove("is-editing");
    document.querySelectorAll("[data-edit-label]").forEach(function (el) {
      el.setAttribute("data-i18n", "dashboard.edit");
    });
    renderI18n();
  }

  function selectRule(index, skipScroll) {
    const rule = RULE_DATA[index];
    if (!rule) return;
    document.querySelectorAll("[data-rule-index]").forEach(function (row) {
      row.classList.toggle("selected", Number(row.getAttribute("data-rule-index")) === index);
    });
    const name = document.getElementById("rule-name");
    const desc = document.getElementById("rule-description");
    const ns = document.getElementById("rule-namespace");
    const service = document.getElementById("rule-service");
    const expression = document.getElementById("rule-expression");
    if (name) name.value = rule.name;
    if (desc) desc.value = rule.description;
    if (ns) ns.value = rule.namespace;
    if (service) service.value = rule.service;
    if (expression) expression.value = rule.expression;
    const dryTitle = document.getElementById("dry-run-title");
    if (dryTitle) dryTitle.textContent = t("alerts.dryRun") + " · " + rule.name;
    const rows = document.getElementById("dry-run-rows");
    if (rows) {
      rows.innerHTML = rule.rows.map(function (row) {
        const stateClass = row.state === "alerts.wouldFire" ? "danger" : row.state === "alerts.quietResult" ? "success" : "";
        const detail = row.detail.startsWith("alerts.") ? t(row.detail) : row.detail;
        return `<div class="dry-run-row"><div><div class="dry-run-service">${row.service}</div><div class="dry-run-detail">${detail}</div></div><span class="badge ${stateClass}">${t(row.state)}</span></div>`;
      }).join("");
    }
    const editor = document.getElementById("rule-editor");
    if (!skipScroll && editor && editor.getBoundingClientRect().top > window.innerHeight * 0.82) {
      editor.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderDistribution() {
    const el = document.getElementById("log-distribution");
    if (!el || el.dataset.ready === "1") return;
    const heights = [22,30,26,38,34,42,29,48,36,44,52,40,58,50,62,46,55,68,60,72,56,64,78,70,84,66,74,88,80,92,76,85,96,82,90,98,86,94,100,88,76,82,64,70,54,62,48,56,44,50,40,46,36,42,30,34,26,30,22,26,20,24,18,20,16,18,14,16];
    el.innerHTML = heights.map(function (height) {
      const info = Math.max(4, Math.round(height * 0.55));
      const warn = Math.max(2, Math.round(height * 0.24));
      const error = Math.max(1, height - info - warn);
      return `<div class="dist-col"><span class="dist-seg info" style="height:${info}%"></span><span class="dist-seg warn" style="height:${warn}%"></span><span class="dist-seg error" style="height:${error}%"></span></div>`;
    }).join("");
    el.dataset.ready = "1";
  }

  function selectSpan(row) {
    if (!row) return;
    document.querySelectorAll(".wf-row").forEach(function (item) {
      item.classList.toggle("selected", item === row);
    });
    const data = row.dataset;
    const name = document.getElementById("span-detail-name");
    const service = document.getElementById("span-detail-service");
    const duration = document.getElementById("span-detail-duration");
    const status = document.getElementById("span-detail-status");
    const spanId = document.getElementById("span-detail-id");
    if (name) name.textContent = data.spanName || "span";
    if (service) service.textContent = data.spanService || "service";
    if (duration) duration.textContent = data.spanDuration || "0ms";
    if (spanId) spanId.textContent = data.spanId || "—";
    if (status) {
      const isError = data.spanStatus === "error";
      status.textContent = isError ? t("trace.statusError") : t("trace.statusOk");
      status.className = "badge " + (isError ? "danger" : "success");
    }
  }

  function applyTraceFilters() {
    const rows = Array.from(document.querySelectorAll(".wf-row"));
    if (!rows.length) return;
    const input = document.getElementById("trace-find");
    const query = (input ? input.value : "").trim().toLowerCase();
    const activeFilters = Array.from(document.querySelectorAll('[data-trace-filter][aria-pressed="true"]')).map(function (el) {
      return el.getAttribute("data-trace-filter");
    });
    let visible = 0;
    let matches = 0;
    let hidden = 0;
    rows.forEach(function (row) {
      const data = row.dataset;
      const haystack = [data.spanName, data.spanService, data.spanId].filter(Boolean).join(" ").toLowerCase();
      const isMatch = !query || haystack.includes(query);
      const keep = activeFilters.every(function (filter) {
        if (filter === "error") return data.spanStatus === "error";
        if (filter === "payments") return data.spanService === "payments";
        if (filter === "slow") return Number(data.spanDurationMs || 0) > 300;
        return true;
      });
      row.hidden = !keep;
      row.classList.toggle("find-match", Boolean(query) && isMatch && keep);
      if (keep) {
        visible += 1;
        if (isMatch) matches += 1;
      } else {
        hidden += 1;
      }
    });
    const status = document.getElementById("trace-find-status");
    if (status) {
      if (query) status.textContent = t("trace.matches").replace("{count}", String(matches));
      else status.textContent = t("trace.visibleCount").replace("{visible}", String(visible)).replace("{total}", String(rows.length));
    }
    const note = document.getElementById("trace-hidden-note");
    const count = document.getElementById("trace-hidden-count");
    if (note && count) {
      note.hidden = hidden === 0;
      if (hidden > 0) count.textContent = t("trace.hiddenSpans").replace("{count}", String(hidden));
    }
  }

  function toggleLogRow(row) {
    const detail = row.nextElementSibling;
    if (!detail || !detail.classList.contains("log-detail-row")) return;
    const expanded = row.getAttribute("aria-expanded") === "true";
    row.setAttribute("aria-expanded", String(!expanded));
    detail.hidden = expanded;
  }

  function handleClick(event) {
    const actionEl = event.target.closest("[data-action]");
    if (actionEl) {
      const action = actionEl.getAttribute("data-action");
      if (action === "open-command") {
        event.preventDefault();
        openCommand();
        return;
      }
      if (action === "close-command") {
        closeCommand();
        return;
      }
      if (action === "open-rail") {
        openRail();
        return;
      }
      if (action === "close-rail") {
        closeRail();
        return;
      }
      if (action === "toggle-time") {
        togglePopover("time-popover", actionEl);
        return;
      }
      if (action === "toggle-theme") {
        togglePopover("theme-popover", actionEl);
        return;
      }
      if (action === "toggle-account") {
        togglePopover("account-popover", actionEl);
        return;
      }
      if (action === "toggle-lang") {
        applyLanguage(state.lang === "zh" ? "en" : "zh");
        closePopovers();
        return;
      }
      if (action === "cycle-theme") {
        cycleTheme();
        return;
      }
      if (action === "copy-link") {
        copyText(window.location.href, "common.copyLinkDone");
        closePopovers();
        return;
      }
      if (action === "apply-custom-time") {
        state.range = "custom";
        setStored("pitot.console.mock.range", state.range);
        updateRangeLabel();
        closePopovers();
        return;
      }
      if (action === "toggle-edit") {
        toggleEditMode();
        return;
      }
      if (action === "cancel-edit") {
        cancelEditMode();
        return;
      }
      if (action === "run-query") {
        showToast(t("common.runStatic"));
        return;
      }
      if (action === "save-query") {
        showToast(t("explore.savedToast"));
        return;
      }
      if (action === "save-log-search") {
        showToast(t("logs.savedToast"));
        return;
      }
      if (action === "save-rule") {
        showToast(t("alerts.saveToast"));
        return;
      }
      if (action === "test-rule") {
        showToast(t("alerts.testToast"));
        return;
      }
      if (action === "send-chat") {
        showToast(t("common.staticNote"));
        return;
      }
      if (action === "copy-query") {
        const code = document.getElementById("query-code");
        copyText(code ? code.textContent : "", "explore.copyQueryDone");
        return;
      }
      if (action === "copy-trace-id") {
        copyText(document.body.dataset.traceId || "4bf92f3577b34da6a3ce929d0e0e4736", "trace.copyDone");
        return;
      }
      if (action === "open-explore") {
        showToast(t("trace.openExploreToast"));
        return;
      }
      if (action === "back-traces") {
        showToast(t("common.staticNote"));
        return;
      }
    }

    const toastEl = event.target.closest("[data-toast-key]");
    if (toastEl) {
      showToast(t(toastEl.getAttribute("data-toast-key")));
      return;
    }

    const copyEl = event.target.closest("[data-copy]");
    if (copyEl) {
      copyText(copyEl.getAttribute("data-copy"), "common.copied");
      return;
    }

    const rangeEl = event.target.closest("[data-range]");
    if (rangeEl) {
      state.range = rangeEl.getAttribute("data-range");
      setStored("pitot.console.mock.range", state.range);
      updateRangeLabel();
      closePopovers();
      return;
    }

    const popoverWrap = event.target.closest(".popover-wrap");
    if (!popoverWrap) closePopovers();

    if (event.target.closest("a[href]")) return;

    const drawerOpen = event.target.closest("[data-drawer-open]");
    if (drawerOpen) {
      event.preventDefault();
      const target = drawerOpen.getAttribute("data-drawer-open");
      const title = drawerOpen.getAttribute("data-panel-title");
      openDrawer(target, title);
      return;
    }
    if (event.target.closest("[data-drawer-close]")) {
      closeDrawers();
      return;
    }
    if (event.target.id === "drawer-backdrop") {
      closeDrawers();
      return;
    }
    if (event.target.id === "rail-backdrop") {
      closeRail();
      return;
    }

    const tab = event.target.closest("[data-tab]");
    if (tab) {
      const group = tab.closest("[data-tab-group]");
      if (!group) return;
      const groupName = group.getAttribute("data-tab-group");
      const tabName = tab.getAttribute("data-tab");
      group.querySelectorAll("[data-tab]").forEach(function (button) {
        const active = button === tab;
        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll('[data-tab-panel^="' + groupName + ':"]').forEach(function (panel) {
        panel.hidden = panel.getAttribute("data-tab-panel") !== groupName + ":" + tabName;
      });
      return;
    }

    const logRow = event.target.closest("[data-log-toggle]");
    if (logRow) {
      toggleLogRow(logRow);
      return;
    }

    const traceFilter = event.target.closest("[data-trace-filter]");
    if (traceFilter) {
      const pressed = traceFilter.getAttribute("aria-pressed") === "true";
      traceFilter.setAttribute("aria-pressed", String(!pressed));
      applyTraceFilters();
      return;
    }

    const spanRow = event.target.closest(".wf-row");
    if (spanRow) {
      selectSpan(spanRow);
      return;
    }

    const ruleRow = event.target.closest("[data-rule-index]");
    if (ruleRow) {
      selectRule(Number(ruleRow.getAttribute("data-rule-index")));
      return;
    }

    const accordion = event.target.closest("[data-accordion-trigger]");
    if (accordion) {
      const card = accordion.closest(".timeline-card");
      if (!card) return;
      const collapsed = card.classList.toggle("collapsed");
      accordion.setAttribute("aria-expanded", String(!collapsed));
      return;
    }

    const prompt = event.target.closest("[data-prompt-key]");
    if (prompt) {
      const input = document.getElementById("chat-input");
      if (input) {
        input.value = t(prompt.getAttribute("data-prompt-key"));
        input.focus();
      }
      return;
    }

    const commandItem = event.target.closest("[data-command-index]");
    if (commandItem) {
      executeCommand(state.commands[Number(commandItem.getAttribute("data-command-index"))]);
      return;
    }

    if (event.target.id === "command-overlay") {
      closeCommand();
      return;
    }

    const accent = event.target.closest("[data-accent]");
    if (accent) {
      applyAccent(accent.getAttribute("data-accent"));
      return;
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (target.name === "theme-mode") {
      applyTheme(target.value);
      return;
    }
    if (target.name === "density") {
      applyDensity(target.value);
      return;
    }
  }

  function handleInput(event) {
    if (event.target.id === "command-input") {
      state.commandIndex = 0;
      renderCommands(event.target.value);
      return;
    }
    if (event.target.id === "trace-find") {
      applyTraceFilters();
    }
  }

  function handleKeydown(event) {
    const commandOverlay = document.getElementById("command-overlay");
    const commandOpen = commandOverlay && commandOverlay.classList.contains("open");
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (commandOpen) closeCommand();
      else openCommand();
      return;
    }
    if (event.key === "Escape") {
      if (commandOpen) closeCommand();
      closePopovers();
      closeDrawers();
      closeRail();
      return;
    }
    if (commandOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveCommand(1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        moveCommand(-1);
      } else if (event.key === "Enter") {
        event.preventDefault();
        executeCommand(state.commands[state.commandIndex]);
      }
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches && event.target.matches(".wf-row")) {
      event.preventDefault();
      selectSpan(event.target);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches && event.target.matches(".rule-row")) {
      event.preventDefault();
      selectRule(Number(event.target.getAttribute("data-rule-index")));
    }
  }

  function init() {
    loadPreferences();
    document.documentElement.dataset.accent = state.accent;
    document.documentElement.dataset.density = state.density;
    document.body.dataset.lang = state.lang;
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
    applyTheme(state.themeMode, false);
    applyAccent(state.accent, false);
    applyDensity(state.density, false);

    renderRail();
    renderTopbar();
    ensureGlobalOverlays();
    applyTheme(state.themeMode, false);
    applyAccent(state.accent, false);
    applyDensity(state.density, false);
    hydrateIcons();
    renderI18n();
    renderDistribution();
    applyTraceFilters();
    document.querySelectorAll("[data-lang-label]").forEach(function (el) {
      el.textContent = state.lang === "zh" ? "EN" : "中文";
    });
    updateRangeLabel();
    buildCommands();

    if (window.matchMedia) {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      const listener = function () {
        if (state.themeMode === "system") applyTheme("system", false);
      };
      if (media.addEventListener) media.addEventListener("change", listener);
      else if (media.addListener) media.addListener(listener);
    }

    document.addEventListener("click", handleClick);
    document.addEventListener("change", handleChange);
    document.addEventListener("input", handleInput);
    document.addEventListener("keydown", handleKeydown);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
