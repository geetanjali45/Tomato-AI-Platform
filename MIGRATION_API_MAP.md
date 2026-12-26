# Angular API contract map

Baseline legacy UI: `ae118a0914953dc0e7331181cf3129fbd5c86758538ddbad6ba35f534836b159`. Current Angular target: `feat/angular-ui-migration`.

This map connects the original dashboard's API families to the Angular implementation and shared authorization path. It is a **source-level mapping**, not proof that every response shape, permission, mutation, or error case has been verified against a running FastAPI instance.

## Shared request/authentication rules

- `ApiService.get/post/put/patch/delete` use same-origin credentials and the shared header builder. An in-memory admin bearer token takes precedence; otherwise a supplied team ID selects that team's in-memory credential; without either, the request follows the backend's public-access policy.
- `teamGet/teamPost/teamPatch/teamDelete` always identify the team scope and use the same admin-first/team-key fallback.
- `getWithBearer` intentionally overrides admin auth for explicit team-key verification, so an admin session cannot make an invalid pasted key appear valid.
- `postEventStream` sends the active selected team key explicitly with same-origin credentials and `Accept: text/event-stream`; it incrementally parses SSE frames and final chunks.
- `AuthService.signIn` validates an admin token with an explicit bearer request to `/api/system/status`. Admin tokens and team keys remain in memory only.
- The FastAPI backend remains unchanged; backend authorization is still the authority.

## Endpoint mapping

| Method | Legacy/API path family | Angular owner | Angular request path | Auth/permission path | Contract to preserve | Status |
|---|---|---|---|---|---|---|
| GET | `/api/eval/providers` | Prompts, Providers, command palette | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Configured provider IDs for evaluation preflight and provider catalogue. | MAPPED — UNVERIFIED |
| GET | `/api/models` | Prompts, Sandbox, Providers | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Model catalogue and catalogue freshness/status. | MAPPED — UNVERIFIED |
| POST | `/api/system/gateway` | Overview | ApiService.post | Admin-only; typed confirmation | Gateway enable/disable state. | MAPPED — UNVERIFIED |
| POST | `/api/system/keys/disable-all` | Overview | ApiService.post | Admin-only; typed confirmation | Global key disable action; destructive. | MAPPED — UNVERIFIED |
| POST | `/api/system/keys/issuance` | Overview | ApiService.post | Admin-only; typed confirmation | Key issuance enable/disable state. | MAPPED — UNVERIFIED |
| GET | `/api/providers/health` | Overview, Providers | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Provider health/circuit state. | MAPPED — UNVERIFIED |
| GET | `/api/shadow/metrics` | Providers | ApiService.get + TimeRangeService.urlFor | Admin bearer if signed in; otherwise public-mode access | Shadow comparison metrics filtered by shared time range. | MAPPED — UNVERIFIED |
| GET | `/api/metrics` | Overview | DashboardApiService.metrics → ApiService.get | Admin bearer if signed in; otherwise public-mode access | Request, latency, spend, team spend, safety and queue metrics filtered by start/end timestamps. | MAPPED — UNVERIFIED |
| GET | `/api/teams` | Teams, Sandbox, command palette | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Team directory and team configuration; sandbox resolves team names for connected keys. | MAPPED — UNVERIFIED |
| GET | `/api/ab/metrics` | Teams | ApiService.get + TimeRangeService.urlFor | Admin bearer if signed in; otherwise public-mode access | A/B arms and metrics for selected time range. | MAPPED — UNVERIFIED |
| GET | `/api/system/status` | AuthService, Overview | AuthService.signIn direct fetch; DashboardApiService.systemStatus | Explicit admin bearer for sign-in; status panel uses standard ApiService auth | Admin token validation and system status. | MAPPED — UNVERIFIED |
| PATCH | `/api/teams/{team_id}` | Teams | ApiService.teamPatch | Admin bearer takes precedence; otherwise that team's connected key | Team budget, routing, A/B, cache and blocked-topic settings. | MAPPED — UNVERIFIED |
| GET | `/api/teams/{team_id}/keys` | Teams | ApiService.teamGet | Admin bearer takes precedence; otherwise that team's connected key | Team key metadata; raw key material is never returned. | MAPPED — UNVERIFIED |
| GET | `/api/teams/{team_id}/access` | Teams | ApiService.getWithBearer for a pasted/selected key; teamGet for admin access | Explicit pasted/selected team bearer for key verification; admin bearer only when no team key is selected | Confirms key-to-team association. Explicit override prevents an admin session from masking an invalid pasted key. | MAPPED — UNVERIFIED |
| POST | `/api/teams/{team_id}/keys` | Teams | ApiService.teamPost | Admin bearer takes precedence; otherwise that team's connected key | Create a key; API returns the one-time raw key and key ID. | MAPPED — UNVERIFIED |
| DELETE | `/api/teams/{team_id}/keys/{key_id}` | Teams | ApiService.teamDelete | Admin bearer takes precedence; otherwise that team's connected key | Revoke a key; matching in-memory credential record is removed. | MAPPED — UNVERIFIED |
| POST | `/api/teams` | Teams, Sandbox | ApiService.post | Admin bearer if signed in; otherwise public-mode policy | Create team; returns team ID and one-time key. | MAPPED — UNVERIFIED |
| POST | `/api/prompts/{name}` | Prompts | ApiService.post | Admin bearer if signed in; otherwise public-mode policy | Create a prompt version with validated template content. | MAPPED — UNVERIFIED |
| GET | `/api/prompts` | Prompts | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Prompt names/registry. | MAPPED — UNVERIFIED |
| GET | `/api/prompts/{name}` | Prompts | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Prompt version history and active-version metadata. | MAPPED — UNVERIFIED |
| POST | `/api/prompts/{name}/{version}/promote` | Prompts | ApiService.post | Admin bearer if signed in; otherwise public-mode policy | Promote an existing saved version. | MAPPED — UNVERIFIED |
| GET | `/api/eval/preflight?providers=...` | Prompts | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Configured provider availability before evaluation. | MAPPED — UNVERIFIED |
| GET | `/api/eval/datasets/{name}` | Prompts | ApiService.get | Admin bearer if signed in; otherwise public-mode access | Read a named dataset and its test cases. | MAPPED — UNVERIFIED |
| PUT | `/api/eval/datasets/{name}` | Prompts | ApiService.put | Admin bearer if signed in; otherwise public-mode policy | Persist dataset cases. | MAPPED — UNVERIFIED |
| POST | `/api/evals` | Prompts | ApiService.post | Admin bearer if signed in; otherwise public-mode policy | Submit evaluation; response supplies evaluation ID/status. | MAPPED — UNVERIFIED |
| GET | `/api/evals/{ident}` | Prompts | ApiService.requestWithTimeout | Admin bearer if signed in; otherwise public-mode access | Poll evaluation state and results. | MAPPED — UNVERIFIED |
| DELETE | `/api/evals/{ident}` | Prompts | ApiService.delete | Admin bearer if signed in; otherwise public-mode policy | Request cancellation of an evaluation. | MAPPED — UNVERIFIED |
| GET | `/api/audit` | Audit | ApiService.get with URLSearchParams | Admin bearer if signed in; otherwise public-mode access; public mode remains read-only | Paginated audit events with search/action filters. | MAPPED — UNVERIFIED |
| GET | `/api/diagnostics/export` | AppShell | ApiService.get/blob download | Admin bearer if signed in; otherwise public-mode access | Sanitized operational diagnostics export. | MAPPED — UNVERIFIED |
| GET | `/api/traces?limit=500` | Traces, Sandbox, command palette | ApiService.get + TimeRangeService.urlFor where applicable | Admin bearer if signed in; otherwise public-mode access | Trace list, selected range, trace metadata and command-palette entries. | MAPPED — UNVERIFIED |
| GET | `/api/teams/{team_id}/orders/status` | Sandbox | ApiService.teamGet | Admin bearer takes precedence; otherwise active key for that team | Order count/status for the selected team only. | MAPPED — UNVERIFIED |
| POST | `/api/teams/{team_id}/orders/import` | Sandbox | ApiService.teamPost | Admin bearer takes precedence; otherwise active key for that team | Import real order fixtures with validation and backend limit. | MAPPED — UNVERIFIED |
| POST | `/api/refund-agent/stream` | Sandbox | ApiService.postEventStream | Explicit active team-key bearer; same-origin credentials; SSE Accept header | Multi-turn refund assistant stream; preserves deltas, tool events, metadata, completion and errors. | MAPPED — UNVERIFIED |
| POST | `/mcp` | MCP | ApiService.post | Admin bearer if signed in; otherwise public-mode policy | JSON-RPC tools/call request and structured tool result. | MAPPED — UNVERIFIED |

## UI endpoint inventory gaps and non-UI endpoints

The original dashboard JavaScript does not contain a request to `/v1/chat/completions`, `/healthz`, `/api/refund-agent` (non-streaming), or `GET /api/teams/{team_id}/orders`. These backend endpoints are not treated as dashboard UI requirements unless further source evidence identifies a current caller. The `/api/teams/{team_id}/orders/status` and `/api/teams/{team_id}/orders/import` endpoints are the actual sandbox UI calls.

## Verification required before marking endpoint rows complete

1. Confirm exact backend request/response schema and permission dependency for each endpoint.
2. Exercise admin, public-mode, valid-team-key, invalid-team-key, wrong-team-key, and missing-credential cases where applicable.
3. Verify mutation payloads, server-side validation, loading/empty/error states, cancellation, and audit side effects.
4. Verify selected time-range query parameters and boundary semantics.
5. Exercise SSE disconnect, abort, malformed frame, CRLF, final unterminated frame, tool event, and server error behavior against the real backend.
6. Record browser network evidence and update each row from `MAPPED — UNVERIFIED` only after the checks pass.
