# Tomato AI UI — Source Inventory for Angular Migration

## Purpose and source-of-truth rule

This document records the existing implementation before any Angular replacement is built. The Python/FastAPI dashboard remains authoritative. The migration branch must preserve it until every corresponding Angular feature has implementation and verification evidence.

Inspected baseline: `ae118a0914953dc0e7331181cf3129fbd5c86758538ddbad6ba35f534836b159`.

Primary UI files:
- `tomato_ai/templates/dashboard.html` — existing dashboard structure and controls (234 element IDs in the baseline inventory).
- `tomato_ai/static/dashboard.js` — SPA routing, state, API calls, event handlers, rendering, and workflows (1,964 lines; 133 named function bindings (127 declarations and 6 named arrow functions) in the baseline inventory).
- `tomato_ai/static/dashboard.css` — existing visual system and responsive styling (1,642 lines; 43 media queries in the baseline inventory).
- `tomato_ai/dashboard.py` — template loader.
- `app.py` — FastAPI composition, dashboard/static serving, and API router registration.

Backend files to treat as contract references, not migration targets:
- `tomato_ai/control_plane.py` — control-plane endpoints and authorization.
- `tomato_ai/reference_agent.py` — refund agent and SSE stream.
- `tomato_ai/mcp_server.py` / `tomato_ai/mcp_tools.py` — MCP JSON-RPC endpoint and tool behavior.
- `tomato_ai/security.py` — authentication and access rules.
- `tomato_ai/storage.py` — persisted data and audit behavior.
- `tomato_ai/gateway.py` — OpenAI-compatible gateway and streaming behavior.

## Control-level source map

The complete baseline element/event inventory is maintained in [`MIGRATION_CONTROL_MAP.md`](./MIGRATION_CONTROL_MAP.md). All 133 named legacy function bindings (127 declarations and 6 named arrow functions) are assigned to Angular page/shell/shared-service owners in [`MIGRATION_FUNCTION_MAP.md`](./MIGRATION_FUNCTION_MAP.md). The endpoint and shared auth mapping is maintained in [`MIGRATION_API_MAP.md`](./MIGRATION_API_MAP.md). It records all 234 static HTML IDs, their enclosing route section (or global shell), inline handler attributes, direct listener event names/source lines, and the owning Angular component target. It also lists all 133 named JavaScript function bindings and 96 source lines containing event registration. This is a source mapping aid only; every row remains `MAPPED — UNVERIFIED` until its Angular method, API/auth contract, visual behavior, and interaction states are verified.

## Existing route inventory

The JavaScript route map contains eight views. The README's route summary omits `/audit`; the actual dashboard route map and implementation take precedence.

| Route | View key | Existing responsibility |
|---|---|---|
| `/` | `overview-view` | Platform overview and operational metrics |
| `/traces` | `traces-section` | Trace search, sorting, pagination, details |
| `/prompts` | `prompts-section` | Prompt versions, datasets, evaluations, promotion |
| `/sandbox` | `agent-section` | Refund assistant, team key, orders, streaming/tool inspector |
| `/teams` | `teams-section` | Team settings, budgets, routing, keys, access |
| `/providers` | `providers-section` | Model catalogue, health, shadow comparison |
| `/mcp` | `mcp-section` | Platform analytics chat and JSON-RPC inspector |
| `/audit` | `audit-section` | Audit event search, filtering, pagination, details |

Existing JavaScript route titles and descriptions are stored in `routeTitles` and `routeDescriptions`; `routeViews` maps each path to its view. Preserve direct navigation and browser-history behavior as well as in-app navigation.

## Existing page behavior inventory

### Overview
- Provider availability/system status.
- Request and error activity.
- Spend-over-time and spend-by-team visualizations.
- Traffic safety state.
- Time range presets (1 hour, 24 hours, 7 days, 30 days) and custom range validation.
- Selected time range propagates to traces, A/B and shadow reports, and MCP summaries where applicable.
- Admin-only gateway/key emergency controls with confirmation and result/error feedback.

### Traces
- Search and server-backed trace loading.
- Sort field/direction and page-size state.
- Pagination and page boundaries.
- Trace selection, active-row state, keyboard semantics, and details drawer.
- Provider/route, usage, token, cost, latency, fallback, cache, and sanitized error metadata.
- Preserve empty/loading/error and refresh behavior.

### Prompts and evaluations
- Four-stage prompt/evaluation workflow.
- Prompt creation, saved versions, version history, and comparison of distinct versions.
- User-managed datasets and test cases; do not seed fictional order data.
- Provider availability/preflight.
- Evaluation submission, asynchronous status retrieval, cancellation, result display, and errors.
- Promotion of a saved version with active-version safeguards and timestamp.

### Refund sandbox
- Multi-turn assistant conversation.
- Server-sent event stream with metadata, text deltas, tool events, completion, and error handling.
- Team selection and team-scoped API key connection.
- Session-only key selection/reconnection; server stores hashes, not retrievable key values.
- Configured model selection including `auto`.
- Import real order records, validate and respect the API import limit; empty teams receive an import prompt.
- Tool execution inspector and trace metadata.
- Preserve team isolation and the explicit boundary that the assistant cannot approve or submit refunds.

### Teams and budgets
- Team listing, search, sorting, pagination, and creation.
- Budget, rate limit, routing, A/B, cache, and blocked-topic settings.
- Team settings and access views.
- Team-scoped key creation, one-time reveal/copy, reconnection, and revocation.
- Mutating controls depend on admin access or a connected key for the selected team.

### Providers
- Configured model catalogue and model choices.
- Provider health probes and circuit state reporting.
- Shadow traffic configuration/reporting and selected time range.
- Partial/stale catalogue and last-check information.

### MCP workspace
- Multi-turn analytics conversation.
- Tool selection and execution for supported spend, cache, provider, request, and error questions.
- Readable metrics/tables.
- JSON-RPC request/response inspector collapsed by default.
- Unsupported-question guidance and error handling.
- Selected time range is passed to tools unless the user specifies a relative range.

### Audit
- Event list, search, action filtering, pagination, and event details.
- Public mode is read-only.
- Preserve loading, empty, error, and page-boundary states.

## Global behavior to preserve

- Sidebar navigation, collapse, active-route state, and mobile navigation.
- Direct URL loads, browser back/forward, and route changes.
- Light/dark theme and persisted theme preference.
- Density preference.
- Admin authentication/session state and conditional protected controls.
- Command palette and Ctrl/Cmd+K shortcut.
- Usage guide.
- Diagnostics export.
- API-key reveal/copy and confirmation.
- Unsaved-change tracking and navigation warnings.
- Destructive/emergency-action typed confirmation.
- Toast notifications.
- Shared loading, empty, error, and retry behavior.
- Responsive layout, focus behavior, labels, keyboard semantics, and accessible controls.

Visual constraints carried forward from explicit owner feedback:
- Keep headings and descriptions left-aligned.
- Use the active application theme's accent color in the Usage Guide and theme-aware UI; do not hardcode bright tomato red.
- Preserve the existing design and alignment; no broad redesign or simplification.

## API contract inventory

The UI must preserve exact HTTP method, path, query parameters, request body, response interpretation, auth headers, permissions, error handling, and streaming semantics.

### Control-plane API
- `GET /api/system/status`
- `POST /api/system/gateway`
- `POST /api/system/keys/disable-all`
- `POST /api/system/keys/issuance`
- `GET /api/eval/providers`
- `GET /api/eval/preflight`
- `GET /api/models`
- `GET /api/providers/health`
- `POST /api/eval/team`
- `GET /api/metrics`
- `GET /api/audit`
- `GET /api/diagnostics/export`
- `GET /api/ab/metrics`
- `GET /api/shadow/metrics`
- `GET /api/traces`
- `GET /api/teams`
- `PATCH /api/teams/{team_id}`
- `POST /api/teams`
- `GET /api/teams/{team_id}/keys`
- `GET /api/teams/{team_id}/access`
- `GET /api/teams/{team_id}/orders/status`
- `GET /api/teams/{team_id}/orders`
- `POST /api/teams/{team_id}/orders/import`
- `POST /api/teams/{team_id}/keys`
- `DELETE /api/teams/{team_id}/keys/{key_id}`
- `POST /api/prompts/{name}`
- `GET /api/prompts`
- `GET /api/prompts/{name}`
- `POST /api/prompts/{name}/{version}/promote`
- `PUT /api/eval/datasets/{name}`
- `GET /api/eval/datasets/{name}`
- `POST /api/evals`
- `GET /api/evals/{ident}`
- `DELETE /api/evals/{ident}`

### Other endpoints and protocols
- `POST /api/refund-agent`
- `POST /api/refund-agent/stream` — SSE events include `meta`, `delta`, `tool`, `done`, and `error`.
- `POST /mcp` — Streamable HTTP JSON-RPC methods include `initialize`, `notifications/initialized`, `tools/list`, and `tools/call`.
- `POST /v1/chat/completions` — OpenAI-compatible gateway used by the refund-agent flow.
- `GET /healthz` — health check.

## Security and data constraints

- Platform-wide emergency controls remain admin-only.
- Team mutations remain scoped to a valid key for that team or admin authorization.
- Preserve `TOMATO_PUBLIC_APP_ACCESS` behavior.
- Never ship admin tokens, provider credentials, stored API-key hashes, or server secrets to the browser.
- Preserve one-time API-key reveal; do not imply stored keys can be recovered.
- Preserve audit logging for sensitive actions and MCP tool execution.
- Order lookups remain team-isolated; no fabricated/demo order records.
- Preserve sanitized diagnostics and MCP outputs; do not expose request/response content or raw secrets.

## Detailed implementation mapping still required

This is the initial source-level baseline, not a claim of verified feature parity. Before migrating each route, extend its evidence ledger with:
1. Every relevant HTML control/ID and its initial/disabled/hidden state.
2. Every JavaScript event binding and handler, including inline handlers.
3. State read/write paths and all transitions.
4. API call sites, exact query/body/header contracts, and response fields.
5. Authentication/authorization gates and public-mode branches.
6. Validation, loading, empty, error, retry, cancellation, confirmation, and unsaved-change paths.
7. Angular implementation references and old/new verification evidence.

No route may be marked `VERIFIED PARITY` on the basis of a visual render or successful compilation alone.


## Static source scan — confirmed counts and event coverage

A direct source scan of the branch baseline confirmed:
- `dashboard.js`: 144,262 characters; 133 named function bindings (127 declarations and 6 named arrow functions).
- `dashboard.html`: 48,900 characters; 234 unique element IDs and 26 inline event-handler attributes.
- `dashboard.css`: 148,712 characters; contains the existing theme token system, Material 3 color roles, spacing, shape, elevation, control, and motion variables.
- `dashboard.js`: 98 `addEventListener` registrations spanning `change`, `click`, `keydown`, `input`, `mouseenter`, `submit`, `cancel`, `close`, `beforeunload`, and `popstate`.

Key state and orchestration functions include:
- API/access: `api`, `teamApi`, `hasTeamManagementAccess`, `updateTeamManagementControls`.
- Time range: `setTimeRange`, `applyPresetTimeRange`, `applyCustomTimeRange`, `timeRangeUrl`.
- Theme/shell: `setTheme`, `toggleDensity`, `setSidebarCollapsed`, `toggleNavigation`, `navigateTo`, `renderRoute`.
- Unsaved forms: `setFormSnapshot`, `updateFormDirtyState`, `restoreFormSnapshot`, `discardDirtyChanges`, `saveDirtyChanges`.
- Providers/overview: `renderProviders`, `renderModels`, `renderSystemStatus`, `checkProviderHealth`, `loadOverviewMetrics`, `renderAbMetrics`, `renderShadowReport`.
- Traces: `renderTraces`, `openTraceDetails`, `loadTraces`, `parseRouteAttempts`, `traceOutcome`.
- Teams/keys: `renderTeams`, `loadTeamsDashboard`, `openTeamManager`, `saveTeamSettings`, `loadTeamKeys`, `createTeamKey`, `requestRevoke`, `revokeTeamKey`, `showKeyReveal`, `copyRevealKey`.
- Prompts/evals: `loadPrompts`, `createPrompt`, `renderPromptComparison`, `saveEvalDataset`, `addEvalCase`, `runEval`, `cancelEval`, `pollEval`, `renderEvalResults`, `refreshPromptWorkflow`.
- Refund assistant: `askAgent`, `renderAgentConversation`, `renderAgentInspector`, `refreshOrderDataStatus`, `importTeamOrders`.
- MCP/audit/diagnostics: `callMcpTool`, `parseMcpQuestion`, `submitMcpQuestion`, `renderMcpResult`, `loadAudit`, `exportDiagnostics`.
- Admin/commands: `requestSystemAction`, `confirmSystemAction`, `signInAdmin`, `signOutAdmin`, `openCommandPalette`, `executeCommand`.

The scan also confirmed that the CSS already defines a Material 3-inspired token layer. Angular Material adoption must map to the existing theme values and actual theme switching; it must not introduce a second competing brand palette or hardcode the tomato brand color in places that are meant to use the active accent.

## What is not yet complete

The scan is a structural inventory, not the complete per-control behavior matrix. Still required before any route migration:
- Map each of the 234 HTML IDs to its page, initial state, controlling function, and event binding.
- Inspect each of the 26 inline handlers and all 98 registered listeners.
- Map every API call site to exact method, parameters, payload, headers, response fields, and error handling.
- Record permission checks and public/admin/team-key state transitions for each mutation.
- Record detailed visual measurements and responsive breakpoints from the current CSS.


## API call-site and inline-handler inventory

The static call-site scan located the following UI integrations in `dashboard.js` (line numbers refer to the inspected branch baseline; re-check after any source change):

| Approx. line | UI behavior | Contract |
|---:|---|---|
| 130–135, 883–884 | Evaluation provider choices and model catalogue | `GET /api/eval/providers`, `GET /api/models` |
| 432 | Emergency system action | Action-specific `POST /api/system/*` endpoint |
| 469 | Provider health | `GET /api/providers/health` |
| 544 | Shadow report | `GET /api/shadow/metrics` with selected time range |
| 667 | MCP tool request | `POST /mcp` JSON-RPC |
| 852 | Overview metrics | `GET /api/metrics` with selected time range |
| 870–871 | Teams and A/B metrics | `GET /api/teams`, `GET /api/ab/metrics` |
| 902 | Admin system status | `GET /api/system/status`, admin token |
| 947, 962 | Team creation | `POST /api/teams` |
| 999 | Team settings | `PATCH /api/teams/{team_id}`, team/admin authorization |
| 1005 | Team key listing | `GET /api/teams/{team_id}/keys` |
| 1014 | Team key creation | `POST /api/teams/{team_id}/keys` |
| 1032 | Team key revocation | `DELETE /api/teams/{team_id}/keys/{key_id}` |
| 1052 | Prompt version creation | `POST /api/prompts/{name}` |
| 1126, 1141 | Prompt registry and versions | `GET /api/prompts`, `GET /api/prompts/{name}` |
| 1176 | Prompt promotion | `POST /api/prompts/{name}/{version}/promote` |
| 1189 | Evaluation dataset save | `PUT /api/eval/datasets/{name}` |
| 1239 | Provider preflight | `GET /api/eval/preflight?providers=...` |
| 1247 | Existing dataset validation | `GET /api/eval/datasets/{name}` |
| 1255 | Evaluation start | `POST /api/evals` |
| 1277 | Evaluation cancellation | `DELETE /api/evals/{ident}` |
| 1286 | Evaluation polling | `GET /api/evals/{ident}` |
| 1458 | Audit search/filter/page | `GET /api/audit` with query parameters |
| 1501 | Diagnostics export | `GET /api/diagnostics/export` |
| 1512 | Trace loading | `GET /api/traces?limit=500` with selected time range |
| 1527, 1546 | Team order status/import | `GET /api/teams/{team_id}/orders/status`, `POST /api/teams/{team_id}/orders/import` |
| 1567 | Refund assistant streaming | `POST /api/refund-agent/stream`, SSE |
| 1681 | Admin sign-in | `GET /api/system/status` with candidate bearer token |
| 1891 | Team key connection validation | `GET /api/teams/{team_id}/access` with supplied team key |

The common `api()` helper adds JSON content type, same-origin credentials, and the admin bearer token when present. `teamApi()` adds a connected team key for the selected team when no admin token is present. The refund stream and sign-in paths use direct `fetch()` and must be preserved separately; do not force them through the generic helper without proving identical headers and behavior.

The HTML contains inline handlers for navigation, team provision/manager dialogs, team creation/settings/key creation, prompt creation, prompt-step controls, dataset editing, evaluation run/cancel, trace refresh, and shadow refresh. The exact expressions were inspected; all 26 inline attributes and all 98 registered listeners must be accounted for in the Angular event inventory, including dynamically attached key-revocation listeners.

## Event/state behavior that requires explicit migration coverage

- `beforeunload`: unsaved form protection.
- `popstate`: browser history and route state.
- `keydown`: command palette and keyboard navigation.
- `cancel` / `close`: native dialog lifecycle and cancellation.
- `input` / `change`: live form dirty state, filters, range controls, and dependent fields.
- `submit`: forms and chat submission.
- `click`: navigation, actions, table rows, pagination, dialogs, and mutations.
- `mouseenter`: contextual hover information.

The exact old/new state transitions must be recorded before replacing these handlers with Angular bindings, router navigation, forms, or dialog components.


## Angular implementation inventory (feature branch)

The Angular frontend now lives in `frontend/`; the Python/FastAPI API implementation and legacy dashboard files under `tomato_ai/` remain unchanged. The feature branch updates `app.py` to serve the Angular browser bundle and inject the backend-compatible `TOMATO_ENVIRONMENT` and `TOMATO_PUBLIC_APP_ACCESS` flags into `index.html`; deployment requires the Angular build step and same-origin API routing. All eight routes are lazy-loaded from `frontend/src/app/app.routes.ts` and use dedicated page components:

| Route | Angular page | Implemented behavior |
|---|---|---|
| `/` | `pages/overview` | KPI metrics, shared time presets/custom range, request/spend/team charts, provider health, admin emergency controls with typed confirmations |
| `/traces` | `pages/traces` | Shared time range, search/sort/page size/pagination, keyboard row selection, trace detail drawer and metadata |
| `/prompts` | `pages/prompts` | Four-stage prompt workflow, version creation/history/comparison/promotion, datasets, provider preflight, evaluation polling/cancellation/results, unsaved-change guard |
| `/sandbox` | `pages/sandbox` | Session-scoped team keys, order status/import, model selection, SSE chat, tool and trace inspector, team-switch conversation isolation |
| `/teams` | `pages/teams` | Search/sort/pagination, creation/settings, A/B policy and metrics, cache/blocked topics, team access verification, API key reveal/copy/revoke, unsaved-change guard |
| `/providers` | `pages/providers` | Model catalogue, provider health probes, structured shadow-comparison report |
| `/mcp` | `pages/mcp` | Multi-turn analytics assistant, supported tool routing, structured result tables, JSON-RPC inspector |
| `/audit` | `pages/audit` | Search/action filters, paginated event list and structured event details |

Shared services:
- `core/services/api.service.ts`: authenticated same-origin API calls, admin-token precedence, team-scoped bearer keys, and SSE request streaming.
- `core/services/auth.service.ts`: admin session and public-access state.
- `core/services/team-credential-store.service.ts`: in-memory per-team keys; no browser persistence.
- `core/services/time-range.service.ts`: shared UTC time-range state and query serialization.
- `core/services/theme.service.ts`: theme and density state.
- `core/services/toast.service.ts`: application notifications.
- `core/dashboard-api.service.ts`: overview metrics, provider health and system status.

## Current implementation and verification state

- The baseline was compared against the current `main` source: 234 legacy HTML IDs, 133 named JavaScript function bindings (127 declarations and 6 arrow functions), 26 inline handlers, 98 registered listeners, and 34 API endpoint families are inventoried in the source maps.
- All eight original routes have dedicated Angular components and are registered as lazy-loaded routes.
- The feature branch now serves the Angular browser bundle from FastAPI at `/` and falls back to Angular for client-side routes. Existing API routers and the Python/FastAPI backend remain in place.
- The Dockerfile builds Angular in a Node 22 stage. `render-build.sh` builds Angular for the existing native-Python Render runtime when that service's build command is configured to use it.
- No automated test files, test target, npm test script, or migration GitHub Actions workflow are maintained, per the owner's direction. No tests have been run.
- The most recent successful Angular production build predates the latest implementation edits. No build or browser/runtime session has been run after those edits. Full visual, API-backed, responsive and interaction parity is therefore not yet verified.
- The live Render service remains configured to deploy `main` with its native-Python build command. Its settings have not been changed. When the owner chooses to deploy this branch, the service must point to this branch and use `bash render-build.sh` as its build command (or switch to the repository Dockerfile).

## Remaining manual parity work

- Finish the detailed per-control/event/API/auth mapping above and attach implementation references for every old control.
- Manually review every read and mutation path against the actual backend response shape, permission boundary, validation and failure states.
- Manually review prompt evaluation progress, cancellation and result behavior with configured providers.
- Manually review refund SSE framing, team isolation, order import and actual tool execution using a real team credential and real imported order records.
- Manually review destructive controls and team-key revocation/one-time reveal behavior.
- Compare the old and Angular UI at desktop and mobile breakpoints; review keyboard/focus/accessibility, browser history and unsaved-change behavior.
- Do not change the live Render service or `main` without the owner's explicit approval.

## Additional implementation corrections (2026-12-26)

- Audit detail presentation was aligned with the original modal; metadata uses the original display labels and stale asynchronous search responses are discarded.
- Team provisioning and management were restored to a modal and right-side drawer respectively. The team directory includes the original budget utilization thresholds, progress indicators, and 10-row pagination. A/B analytics use the backend's `arms` response shape and the shared selected time range. The refund assistant credential store preserves multiple distinct keys per team, deduplicates repeated registrations, and supports explicit selected-versus-active key connection; one-time key reveal can activate the exact key.
- Team key listing now uses the selected team's bearer credential, matching the backend `require_team_access` contract.
- Team switching/provisioning respects dirty team settings. A shared unsaved-change tracker blocks admin sign-out when prompt, dataset, or team edits remain pending.
- Workspaces that depend on admin/public access now initialize when access becomes available after sign-in.
- SSE parsing now handles CRLF-delimited frames, multi-line `data:` payloads, decoder flush, and a final event without a trailing blank line.

The command palette also restores live team-key/quota, configured-provider, recent-trace, dataset and diagnostics commands; team and trace query deep links open their respective drawers and are cleared on close. Audit/trace detail dialogs now synchronize Escape dismissal with their selected state. The Team drawer includes the original sticky unsaved-change bar, and the responsive navigation breakpoint matches the legacy 900px behavior.

No automated tests or test workflows are maintained. The latest known successful Angular build predates the most recent implementation edits; no post-edit build, browser session, real FastAPI-backed interaction session, or old-vs-new screenshot comparison has been performed. The feature-parity/release gates remain open.
