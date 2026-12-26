# Angular UI migration

This workspace is the Angular replacement frontend for Tomato AI. The legacy dashboard remains the visual/behavioral comparison baseline; the Python/FastAPI API backend remains in place. On this feature branch, FastAPI serves the Angular build at the root route.

## Non-negotiable migration constraints

- Work only on `feat/angular-ui-migration`; do not modify `main`.
- Preserve all eight existing routes and every existing action, validation, permission boundary, loading/empty/error state, streaming behavior, cancellation path, confirmation, and browser-history behavior.
- Preserve the current visual hierarchy, left-aligned headings/descriptions, theme switching, density controls, and theme-derived accent colors. Do not hard-code a bright tomato-red accent.
- Keep existing API contracts and team/admin isolation. Never invent order, refund, audit, or provider data.
- Keep `main` and the live Render service unchanged until manual parity review is complete and the owner explicitly authorizes deployment.
- A successful Angular build is only a build check; it does not prove feature parity.

## Legacy source of truth

- Markup: `tomato_ai/templates/dashboard.html`
- UI behavior: `tomato_ai/static/dashboard.js`
- Theme and responsive styles: `tomato_ai/static/dashboard.css`
- Backend routes and API contracts: `tomato_ai/` and `app.py`

## Required route parity

1. Overview: `/`
2. Traces: `/traces`
3. Prompts and evaluations: `/prompts`
4. Refund sandbox: `/sandbox`
5. Teams: `/teams`
6. Providers: `/providers`
7. MCP: `/mcp`
8. Audit: `/audit`

## Status

- Angular workspace and Material components: present; the last known production build passed before the most recent edits.
- Angular CLI and Material Blocks MCP launch configuration is recorded in `.vscode/mcp.json`; no live MCP invocation is claimed in this session.
- Angular shell, theme bridge, admin session, API client, diagnostics export, command palette, and usage guide: implemented; manual source review remains in progress.
- Overview metrics and provider health: implemented against the existing API; runtime/API parity verification pending.
- Shared time-range state and Trace explorer (filter, sort, pagination, keyboard row selection, and detail drawer): implemented; post-edit build/runtime parity remains unverified.
- All eight route components are present; detailed behavioral and visual parity review remains in progress.
- Feature-branch dashboard cutover: FastAPI serves Angular after the frontend build. The live Render service remains on `main` and is unchanged.
