# Angular UI migration

This workspace is the replacement frontend for Tomato AI. The existing FastAPI backend and legacy dashboard remain the source of truth until feature parity is verified.

## Non-negotiable migration constraints

- Work only on `feat/angular-ui-migration`; do not modify `main`.
- Preserve all eight existing routes and every existing action, validation, permission boundary, loading/empty/error state, streaming behavior, cancellation path, confirmation, and browser-history behavior.
- Preserve the current visual hierarchy, left-aligned headings/descriptions, theme switching, density controls, and theme-derived accent colors. Do not hard-code a bright tomato-red accent.
- Keep existing API contracts and team/admin isolation. Never invent order, refund, audit, or provider data.
- Do not cut over FastAPI's dashboard route until every route and global behavior has verified parity.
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

- Angular workspace bootstrap and Material Blocks setup: complete; the production Angular build has passed in CI.
- Angular CLI MCP and Material Blocks MCP inspection/generation: wired into the branch CI workflow; free shell, navigation, table, and chart blocks are generated from the live MCP catalog.
- Angular shell, theme bridge, admin session, API client, diagnostics export, command palette, and usage guide: implemented; shell creation test passed.
- Overview metrics and provider health: implemented against the existing API; runtime/API parity verification pending.
- Shared time-range state and Trace explorer (filter, sort, pagination, keyboard row selection, and detail drawer): implemented; build/test verification pending.
- Prompts/evals, refund sandbox, teams, providers, MCP, audit, and full global interaction parity: not yet complete.
- Production dashboard cutover: blocked until the parity checklist is fully verified.
