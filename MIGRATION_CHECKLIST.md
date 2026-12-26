# Angular UI Migration — Feature-Parity Checklist

## Scope and safety rules

- [ ] Work only on `feat/angular-ui-migration`.
- [ ] Keep `main` unchanged and preserve the existing Python/FastAPI API backend; only the feature branch's dashboard-serving route is changed.
- [ ] Treat the existing dashboard as the source of truth; do not redesign or simplify it.
- [ ] Preserve all current routes, API contracts, authentication/permission rules, state transitions, validation, streaming, loading, empty, error, cancellation, and confirmation behavior.
- [ ] Keep all migration work on `feat/angular-ui-migration`; the feature branch serves Angular after the frontend build. Do not change the live Render service until parity review and explicit owner approval.
- [ ] Record implementation evidence and verification evidence separately. A page rendering is not proof of feature parity.
- [ ] Do not mark an item complete without inspecting the old behavior and verifying the Angular equivalent.
- [ ] Do not add automated tests or test workflows. Do not run the application without explicit authorization.

## Live implementation progress (2026-12-26)

The Angular workspace is present under `frontend/`. All eight route paths have dedicated Angular page components, lazy-loaded from `AppShellComponent`; the unused migration-placeholder component has been removed. **Full behavior and visual parity are still in progress.** Do not tick individual behavior items until the corresponding source and manual interaction/visual review is complete.

| Route | Angular implementation | Current status |
|---|---|---|
| Overview | Metrics, time presets/custom range, request/spend/team charts, provider health, admin emergency controls | IMPLEMENTED — SOURCE REVIEW IN PROGRESS |
| Traces | Search, sorting, page size, pagination, trace outcome/details, shared time range | IMPLEMENTED — SOURCE REVIEW IN PROGRESS |
| Prompts & evaluations | Prompt registry/versioning/promotion, comparison, datasets, preflight, run/poll/cancel | IMPLEMENTED — UNVERIFIED |
| Refund sandbox | Team-scoped key selection, order status/import, model selection, SSE chat, tool/trace inspector | IMPLEMENTED — UNVERIFIED |
| Teams & budgets | Directory/search/sort/pagination, creation modal, settings drawer, budget utilization, A/B metrics, team-scoped keys and one-time reveal/revoke | IMPLEMENTED — BUILD + PAGE SMOKE VERIFIED; PARITY UNVERIFIED |
| Providers & routing | Model catalogue, health probes, shadow report | IMPLEMENTED — UNVERIFIED |
| MCP | Multi-turn tool assistant, supported tool routing, JSON-RPC inspector, range parsing | IMPLEMENTED — UNVERIFIED |
| Audit | Search, action filter, paginated events, metadata-labeled event-detail modal | IMPLEMENTED — BUILD + PAGE SMOKE VERIFIED; PARITY UNVERIFIED |

The baseline source maps are documented in `MIGRATION_CONTROL_MAP.md` (234 original element IDs and event registrations), `MIGRATION_FUNCTION_MAP.md` (all 133 named legacy function bindings assigned to Angular owners), and `MIGRATION_API_MAP.md` (34 API endpoint families and shared auth paths). Function ownership is mapped; behavioral parity remains under manual source review. No automated test files, Angular test target, npm test script, or migration GitHub Actions workflow remain on this branch, per owner direction. No tests have been run. The latest known successful Angular production build predates the most recent implementation edits; no post-edit build or browser/runtime verification has been performed.

## Recent source-level corrections (manual review; browser parity still unverified)

- Team creation activates its initial key for the refund assistant; existing team keys are reused by the sandbox default-team action.
- Revoking the active team key clears that active session instead of silently switching to another key. Bulk key disable clears in-memory team credentials.
- Refund order imports expose progress, preserve success/error status, and disable duplicate submissions while importing.
- The original sidebar close/collapse controls, command-palette close and density shortcut, and required admin-login Escape behavior are preserved.
- FastAPI serves the Angular browser bundle at `/` and client-side routes. Docker and native Render build paths are documented; the live Render service remains on `main` and is unchanged.
- Source-only review remains in progress. Full browser, real-backend, responsive and visual parity has not been established.

## Migration order and release gates

- [ ] Complete the source inventory before creating replacement page components.
- [ ] Establish Angular workspace and tooling without modifying the existing Python app.
- [ ] Establish design tokens/theme mapping from the current UI before styling components.
- [ ] Migrate and verify the global shell.
- [ ] Migrate one route at a time, completing its evidence ledger before moving to the next route.
- [ ] Perform cross-route regression review after each page.
- [ ] Keep the legacy dashboard source files as the comparison baseline throughout migration.
- [ ] Do not change the live Render service or `main` until all routes and global behaviors have been manually reviewed and the owner explicitly approves deployment.

## Current setup status

- [x] Dedicated branch created: `feat/angular-ui-migration`.
- [x] Existing UI source of truth retained on the branch baseline.
- [x] Angular CLI MCP configuration committed.
- [x] Angular CLI MCP launch configuration is recorded in `.vscode/mcp.json`; live MCP invocation is not claimed.
- [x] Angular Material Blocks MCP configuration committed.
- [x] Material Blocks MCP launch configuration is recorded in `.vscode/mcp.json`; live MCP invocation is not claimed.
- [x] Angular workspace created under `frontend/`.
- [x] Existing Python/FastAPI API backend remains intact; `app.py` serves the Angular build from the feature branch.

