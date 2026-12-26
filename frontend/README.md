# Tomato AI Angular frontend

This is the Angular 22 + Angular Material 3 frontend for Tomato AI. The Python/FastAPI service remains the API and authentication authority.

## Local development

1. Start the existing FastAPI backend on `http://127.0.0.1:8000`.
2. In this directory run:

   ```bash
   npm ci
   npm start
   ```

3. Open the Angular dev-server URL (normally `http://localhost:4200`).

The dev-server proxy forwards `/api`, `/mcp`, `/docs`, and `/openapi.json` to the FastAPI process. This keeps browser requests same-origin from the Angular app's perspective and preserves the existing cookie/bearer behavior, including SSE streaming.

## Build and verification

```bash
npm run build
npm test -- --watch=false
```

The production build is emitted under `dist/tomato-dashboard/browser`. The build renders the same runtime flags used by FastAPI into `index.html`: set `TOMATO_ENVIRONMENT` and `TOMATO_PUBLIC_APP_ACCESS` in the frontend build environment (or `TOMATO_PUBLIC_DEMO_READ_ONLY` as the legacy public-access fallback). These must match the backend service's environment values; the defaults are `development` and `false`. The frontend is not a replacement backend; deploy it behind the existing same-origin API or a same-origin reverse proxy so `/api/*` and `/mcp` continue to reach FastAPI. Configure the static host's SPA fallback to serve `index.html` for the eight Angular routes while leaving `/api/*` and `/mcp` routed to FastAPI.

## Design constraints

- Use the existing Tomato AI theme tokens and active accent. Do not hard-code a new tomato-red palette.
- Keep headings and descriptions left-aligned.
- Preserve route behavior, team isolation, privacy rules, API contracts, loading/error states, and keyboard interaction.
- Do not store admin tokens or team API keys in browser storage. Team keys remain in the in-memory credential store.
