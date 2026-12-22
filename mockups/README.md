# Pitot Console — static UI/UX mockups

Open [`index.html`](index.html) in a browser. The pages have no build step and no external dependencies.

## Screens

| Screen | File | Focus |
|---|---|---|
| Review index | `index.html` | Six core screens, screenshots, review notes |
| Dashboard | `dashboard.html` | Panel density, variables, compare, annotations, panel inspector, edit mode |
| Explore | `explore.html` | PitotQL / Builder / SQL, schema browser, result tabs, save-to-dashboard |
| Logs | `logs.html` | Distribution, quick filters, expandable log details, trace links |
| Trace detail | `trace.html` | Waterfall / Flame / Critical path, span selection, correlated logs |
| Alerts editor | `alerts.html` | Rule list, CEL expression, timing/notifications, per-service dry run |
| Chat / Agent | `chat.html` | Investigation timeline, MCP App preview, dashboard receipt, session context |

## Interactions to review

- Top bar: language toggle (`中文` / `EN`), appearance popover (theme, accent, density), time range, account menu.
- `Cmd/Ctrl+K`: command palette with page jump, service results, trace shortcut, and actions.
- Dashboard: **Edit layout** enters edit mode; panel inspect buttons open the right-hand inspector.
- Explore: switch `Query / Builder / SQL`; switch result tabs `Chart / Table / SQL / Problems`.
- Logs: click any log row to expand or collapse its detail.
- Trace: click a waterfall row to update the right-hand Span details; switch `Waterfall / Flame graph / Critical path`.
- Alerts: click a rule row to update the editor fields and dry-run rows.
- Chat: collapse or expand the investigation timeline; prompt chips fill the composer.

## Notes

- All data is static and illustrative. No request is sent to Pitot.
- UI chrome and key labels are bilingual; sample telemetry, service names, queries, and rule expressions stay technical English by design.
- Theme and language preferences are stored under `pitot.console.mock.*` in `localStorage` (with safe fallback if storage is unavailable).
- Mobile layout is included; tables and trace timelines scroll horizontally inside their own containers.
- Screenshots for the index are in `screenshots/` and are generated from the same pages with headless Chrome.

## Research-backed improvements

Round two was informed by product patterns and practitioner pain points from Grafana, SigNoz, Kibana, Honeycomb, Jaeger, and observability communities:

- **Investigation context bar** on Explore, Logs, and Trace keeps namespace/service/severity/trace/time context visible, with Pin and Clear actions. This addresses the common expectation that panel filters and time ranges survive a jump into Explore or logs.
- **Trace Find / Keep** separates search highlighting from filtering, shows a visible/hidden span count, and keeps the tree context intact. The interaction mirrors Jaeger UI's Find / Keep / Hide model and its large-trace filtering work.
- **Outlier dimensions + recent queries** in Explore add a BubbleUp-like comparison against a baseline and keep recent query history close to the schema.
- **Alert rule health and notification estimate** make schema drift and notification burden visible before saving, complementing dry-run `Would fire / Quiet / No data` results.
- **Evidence sources** in Chat link the answer back to the trace, logs, dashboard, and insight that support it.

Implementation note: the investigation context bar, Trace Find/Keep filtering, and recent-query list are frontend-only interactions. Outlier dimensions, alert schema health, and Chat evidence sources are shown as UI concepts and need to be validated against the current Pitot APIs (or backed by new structured fields) before production implementation.

### Sources consulted

- Grafana: Explore Content Outline, Correlations, split view, trace-to-logs and span filters; issue #108900 on AdHoc filters being lost when moving from a panel to Explore.
- SigNoz: unified signals, trace/log correlation, chart-to-traces drill-down, query builders, and Logs Explorer design.
- Kibana Discover: documents, field statistics, pattern analysis, unified histogram, ES|QL mode switch.
- Honeycomb: Query Builder and BubbleUp outlier comparison against a baseline.
- Jaeger UI: RFC 0009 (Find / Keep / Hide span filtering) and RFC 0004 (large 50k+ span traces, virtualization).
- Practitioner feedback: Datadog false alerts during pod restarts; monitoring alerts going quiet after SDK/Collector schema changes; alert fatigue caused by noisy thresholds and missing feedback loops.
