# Tomato AI UI — Source Inventory for Angular Migration

## Purpose and source-of-truth rule

This document records the existing implementation before any Angular replacement is built. The Python/FastAPI dashboard remains authoritative. The migration branch must preserve it until every corresponding Angular feature has implementation and verification evidence.

Inspected baseline: `ae118a0914953dc0e7331181cf3129fbd5c86758538ddbad6ba35f534836b159`.

Primary UI files:
- `tomato_ai/templates/dashboard.html` — existing dashboard structure and controls (234 element IDs in the baseline inventory).
- `tomato_ai/static/dashboard.js` — SPA routing, state, API calls, event handlers, rendering, and workflows (1,964 lines; 127 named functions in the baseline inventory).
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
- `dashboard.js`: 144,262 characters; 127 named functions.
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
