# Angular UI Migration — Feature-Parity Checklist

## Scope and safety rules

- [ ] Work only on `feat/angular-ui-migration`.
- [ ] Keep `main` and the current Python/FastAPI application unchanged.
- [ ] Treat the existing dashboard as the source of truth; do not redesign or simplify it.
- [ ] Preserve all current routes, API contracts, authentication/permission rules, state transitions, validation, streaming, loading, empty, error, cancellation, and confirmation behavior.
- [ ] Migrate one page at a time. Do not replace or redirect the existing UI until that page has verified parity.
- [ ] Record implementation evidence and verification evidence separately. A page rendering is not proof of feature parity.
- [ ] Do not mark an item complete without inspecting the old behavior and verifying the Angular equivalent.
- [ ] Do not run the application or tests without explicit authorization.

## Live implementation progress (2026-12-26)

The Angular workspace is now present under `frontend/`. All eight route paths have dedicated Angular page components, lazy-loaded from `AppShellComponent`; the unused migration-placeholder component has been removed. The route components below compile and pass page smoke tests, but **full behavior and visual parity are still in progress**. Do not tick individual behavior items until interaction, permission, visual, and error-state evidence exists.

| Route | Angular implementation | Current status |
|---|---|---|
| Overview | Metrics, time presets/custom range, request/spend/team charts, provider health, admin emergency controls | IMPLEMENTED — BUILD + PAGE SMOKE VERIFIED; PARITY UNVERIFIED |
| Traces | Search, sorting, page size, pagination, trace outcome/details, shared time range | IMPLEMENTED — UNVERIFIED |
| Prompts & evaluations | Prompt registry/versioning/promotion, comparison, datasets, preflight, run/poll/cancel | IMPLEMENTED — UNVERIFIED |
| Refund sandbox | Team-scoped key selection, order status/import, model selection, SSE chat, tool/trace inspector | IMPLEMENTED — UNVERIFIED |
| Teams & budgets | Directory/search/sort/pagination, creation modal, settings drawer, budget utilization, A/B metrics, team-scoped keys and one-time reveal/revoke | IMPLEMENTED — BUILD + PAGE SMOKE VERIFIED; PARITY UNVERIFIED |
| Providers & routing | Model catalogue, health probes, shadow report | IMPLEMENTED — UNVERIFIED |
| MCP | Multi-turn tool assistant, supported tool routing, JSON-RPC inspector, range parsing | IMPLEMENTED — UNVERIFIED |
| Audit | Search, action filter, paginated events, metadata-labeled event-detail modal | IMPLEMENTED — BUILD + PAGE SMOKE VERIFIED; PARITY UNVERIFIED |

The latest code head (`d82dd9d`) passed GitHub Actions run #142: `npm ci`, Angular production build, runtime-configuration rendering, and Vitest. The baseline source maps are documented in `MIGRATION_CONTROL_MAP.md` (234 element IDs and event registrations), `MIGRATION_FUNCTION_MAP.md` (all 133 named legacy function bindings assigned to Angular owners), and `MIGRATION_API_MAP.md` (34 API endpoint families and shared auth paths). Function ownership is mapped; behavioral parity is still pending. Vitest reports **11 test files and 30 passing tests**, including all-eight-workspace smoke renders, route registration, time-range behavior, team credential isolation, admin/team API authorization boundaries, SSE framing/final-chunk handling, structured MCP result tables, audit metadata labels, team budget thresholds/A/B rows, and shared unsaved-change tracking. These checks verify compilation and focused component/service behavior, not browser-level visual parity or full API-backed end-to-end behavior.

## Recent parity corrections (source-level; browser parity still unverified)

- Audit event details use the original modal interaction and metadata labels; Escape clears the selected event. Trace drawers keep their URL deep link synchronized and clear it when dismissed. Overlapping debounced/page requests cannot overwrite newer results.
- Team settings use the original right-side drawer; team provisioning uses a modal. A/B metrics render as a table and refresh with the shared time range. Directory usage bars preserve the 80% warning / 95% danger thresholds and 10-row page size.
- Team-key metadata listing uses the selected team credential; multiple keys per team remain distinct and deduplicated. The sandbox separates selected and active keys and requires an explicit Connect action. The one-time reveal can activate the exact created key; revoking one key preserves other credentials. Switching teams or opening provisioning while team edits are dirty is blocked.
- Team and prompt/dataset dirty state is shared with the shell so admin sign-out is blocked until pending edits are saved or discarded. The Team drawer also restores its sticky Save/Discard bar.
- Private deployments now initialize Overview, Teams, Providers, Sandbox, and Audit data after admin sign-in rather than only checking access during component construction.
- SSE parsing handles CRLF event boundaries and a final event without a trailing blank line.
- The command palette searches live teams, providers and recent traces in addition to workspaces; team/trace commands open the corresponding drawer and remain reopenable after closing.
- Angular build renders `TOMATO_ENVIRONMENT` and `TOMATO_PUBLIC_APP_ACCESS` (including the legacy public-demo fallback) into the built `browser/index.html`; static hosting must use the Angular SPA fallback and same-origin API proxy.
- MCP natural-language time parsing now matches the legacy parser's relative units and UTC date phrases, including seconds/secs/s, minutes/mins, hours/hrs/h, days/d, weeks/w, today, yesterday and this month. Regression tests cover abbreviated relative units and UTC month/day boundaries; CI verification is pending.
- Mobile navigation now uses the original 900px breakpoint.

These changes are covered by focused CI tests where applicable. Browser visual comparisons and real-backend permission/stream tests remain outstanding.

## Existing application baseline

- [x] Capture the initial dashboard template, stylesheet, JavaScript, route, and API baseline in [MIGRATION_SOURCE_INVENTORY.md](./MIGRATION_SOURCE_INVENTORY.md).
- [x] Generate baseline control/event/API/auth source maps: all 234 HTML IDs, 133 named function bindings (127 declarations and 6 arrow functions), inline/direct event registrations, 34 API endpoint families, and shared auth paths are catalogued in `MIGRATION_CONTROL_MAP.md`, `MIGRATION_FUNCTION_MAP.md`, and `MIGRATION_API_MAP.md`. Angular method-level mapping and behavior parity remain unverified.
- [ ] Maintain the current left alignment of headings and descriptions.
- [ ] Preserve theme-driven accent colors; do not hardcode bright tomato red in theme-aware UI.
- [ ] Preserve dark/light theme, density, responsive behavior, keyboard access, and accessibility semantics.
- [ ] Preserve the existing visual hierarchy, spacing, and interaction patterns unless a specific change is separately requested.

## Route and page parity

### Overview — `/`
- [ ] Provider availability and system status.
- [ ] Request activity and error metrics.
- [ ] Spend-over-time chart.
- [ ] Spend-by-team chart.
- [ ] Traffic safety indicators.
- [ ] Time-range presets: 1 hour, 24 hours, 7 days, 30 days.
- [ ] Custom time range and its filtering effects on related views.
- [ ] Admin-only emergency controls, authorization, confirmation, and result/error states.

### Traces — `/traces`
- [ ] Search, sorting, page-size selection, and pagination.
- [ ] Trace row selection and keyboard accessibility.
- [ ] Trace detail drawer and selected-row state.
- [ ] Token input/output display and all existing trace metadata.
- [ ] Loading, empty, error, and refresh behavior.

### Prompts and evaluations — `/prompts`
- [ ] Four-stage prompt/evaluation workflow.
- [ ] Prompt creation and validation.
- [ ] Saved prompt versions and version history.
- [ ] Compare any two distinct saved versions.
- [ ] Dataset creation and editing; no fabricated seed cases.
- [ ] Test-case editing and validation.
- [ ] Provider preflight and unavailable-provider handling.
- [ ] Evaluation submission, progress/polling, cancellation, results, and errors.
- [ ] Promotion workflow, active-version protection, confirmation, and timestamp.

### Refund sandbox — `/sandbox`
- [ ] Multi-turn chat and conversation state.
- [ ] Streaming assistant output and stream error/cancel behavior.
- [ ] Team-key connection and session-scoped key selection.
- [ ] Model selection, including `auto` and configured model IDs.
- [ ] Real order import flow, validation, limits, and empty-state prompt.
- [ ] Tool execution inspector, trace metadata, and request/result details.
- [ ] Preserve team isolation; never invent order records or order facts.

### Teams and budgets — `/teams`
- [ ] Team listing, search, creation, and validation.
- [ ] Budget and routing settings.
- [ ] A/B routing settings and metrics.
- [ ] Cache rules and blocked-topic settings.
- [ ] Team settings and access views.
- [ ] API-key creation, one-time reveal/copy, reconnect, and revocation.
- [ ] Team-scoped authorization and all failure states.

### Providers — `/providers`
- [ ] Model catalogue and configured model selection.
- [ ] Provider health checks and probe status.
- [ ] Shadow traffic report and time-range behavior.
- [ ] Partial/stale catalogue behavior and last-check timestamp.

### MCP workspace — `/mcp`
- [ ] Multi-turn platform conversation.
- [ ] Tool selection/routing for supported analytics questions.
- [ ] Tool execution results and structured tables.
- [ ] JSON-RPC request/response inspector, collapsed by default.
- [ ] Unsupported-question guidance and error states.
- [ ] Selected time-range behavior.

### Audit — `/audit`
- [ ] Audit event list and details.
- [ ] Search and action filtering.
- [ ] Page size and pagination (including next/previous boundaries).
- [ ] Read-only behavior where public access applies.
- [ ] Loading, empty, and error states.

## Global shell and cross-page behavior

- [ ] Sidebar navigation and active-route state.
- [ ] Sidebar collapse and mobile navigation.
- [ ] Direct route loads and browser back/forward history.
- [ ] Dark/light theme and persisted theme selection.
- [ ] Density setting and persisted preference.
- [ ] Admin sign-in/session behavior and protected controls.
- [ ] Command palette and Ctrl/Cmd+K shortcut.
- [ ] Usage guide and theme-aware accents.
- [ ] Diagnostics export.
- [ ] API-key reveal/copy and confirmation behavior.
- [ ] Unsaved-change warnings.
- [ ] Emergency-action typed confirmations.
- [ ] Toast notifications.
- [ ] Shared loading, empty, error, and retry states.
- [ ] Responsive layouts and accessible labels, focus, keyboard interaction, and semantics.

## API contract parity — backend remains unchanged

For every API call used by the existing UI, record and preserve the HTTP method, exact path, query parameters, request body, response parsing, auth headers, permission boundary, loading/error handling, and any streaming protocol.

### Control-plane endpoints
- [ ] GET `/api/system/status`
- [ ] POST `/api/system/gateway`
- [ ] POST `/api/system/keys/disable-all`
- [ ] POST `/api/system/keys/issuance`
- [ ] GET `/api/eval/providers`
- [ ] GET `/api/eval/preflight`
- [ ] GET `/api/models`
- [ ] GET `/api/providers/health`
- [ ] POST `/api/eval/team`
- [ ] GET `/api/metrics`
- [ ] GET `/api/audit`
- [ ] GET `/api/diagnostics/export`
- [ ] GET `/api/ab/metrics`
- [ ] GET `/api/shadow/metrics`
- [ ] GET `/api/traces`
- [ ] GET `/api/teams`
- [ ] PATCH `/api/teams/{team_id}`
- [ ] POST `/api/teams`
- [ ] GET `/api/teams/{team_id}/keys`
- [ ] GET `/api/teams/{team_id}/access`
- [ ] GET `/api/teams/{team_id}/orders/status`
- [ ] GET `/api/teams/{team_id}/orders`
- [ ] POST `/api/teams/{team_id}/orders/import`
- [ ] POST `/api/teams/{team_id}/keys`
- [ ] DELETE `/api/teams/{team_id}/keys/{key_id}`
- [ ] POST `/api/prompts/{name}`
- [ ] GET `/api/prompts`
- [ ] GET `/api/prompts/{name}`
- [ ] POST `/api/prompts/{name}/{version}/promote`
- [ ] PUT `/api/eval/datasets/{name}`
- [ ] GET `/api/eval/datasets/{name}`
- [ ] POST `/api/evals`
- [ ] GET `/api/evals/{ident}`
- [ ] DELETE `/api/evals/{ident}`

### Other application endpoints
- [ ] POST `/api/refund-agent`
- [ ] POST `/api/refund-agent/stream` — preserve streaming protocol and incremental rendering.
- [ ] POST `/mcp` — preserve Streamable HTTP JSON-RPC behavior.
- [ ] POST `/v1/chat/completions` — preserve existing gateway contract if used by the UI.
- [ ] GET `/healthz` — operational endpoint; no UI behavior change unless currently used.

## Authorization and security parity

- [ ] Admin-only emergency controls remain admin-only.
- [ ] Team operations remain scoped to the authenticated team key.
- [ ] Public-mode behavior remains consistent with `TOMATO_PUBLIC_APP_ACCESS`.
- [ ] Never expose admin tokens, provider credentials, or stored API-key hashes in browser code.
- [ ] Preserve one-time key reveal behavior and do not imply stored keys can be retrieved.
- [ ] Preserve confirmation requirements for destructive/global actions.
- [ ] Preserve audit logging expectations for sensitive operations.

## Evidence ledger — required for every migrated page

For each route, attach:
1. Existing UI control/interaction inventory.
2. Existing JavaScript handler and state-transition references.
3. API method/path/payload/auth mapping.
4. Angular component/service implementation references.
5. Old-vs-new visual comparison evidence.
6. Interaction and keyboard/accessibility verification evidence.
7. Permission, validation, loading, empty, error, cancellation, and confirmation verification.
8. Explicit list of unresolved differences.

Status values: `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED — UNVERIFIED`, `VERIFIED PARITY`, `BLOCKED`.

No route may be marked `VERIFIED PARITY` until every applicable checklist item has evidence. Unverified behavior remains incomplete.

## Migration order and release gates

- [ ] Complete the source inventory before creating replacement page components.
- [ ] Establish Angular workspace and tooling without modifying the existing Python app.
- [ ] Establish design tokens/theme mapping from the current UI before styling components.
- [ ] Migrate and verify the global shell.
- [ ] Migrate one route at a time, completing its evidence ledger before moving to the next route.
- [ ] Perform cross-route regression review after each page.
- [ ] Keep the original dashboard available throughout migration.
- [ ] Do not switch the production entry point or remove legacy assets until all routes and global behaviors have verified parity and the owner explicitly approves the cutover.

## Current setup status

- [x] Dedicated branch created: `feat/angular-ui-migration`.
- [x] Existing UI source of truth retained on the branch baseline.
- [x] Angular CLI MCP configuration committed.
- [x] Angular CLI MCP executed in CI; workspace inspection evidence is recorded in `frontend/angular-cli-mcp-audit.json` (local editor activation remains optional).
- [x] Angular Material Blocks MCP configuration committed.
- [x] Material Blocks MCP executed in CI and generated the selected free blocks; evidence is recorded in `frontend/material-blocks-mcp-audit.json`.
- [x] Angular workspace created under `frontend/`.
- [x] Existing Python/FastAPI UI source and backend remain unchanged; Angular work is isolated under `frontend/`.
- [x] Latest branch head passed `npm ci`, `npm run build`, and `npm test -- --watch=false` in GitHub Actions (7 files, 24 tests).
