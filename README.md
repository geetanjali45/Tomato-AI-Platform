# Tomato AI Platform

An OpenAI-compatible multi-provider gateway and lightweight control plane for Tomato product teams. The gateway redacts PII before provider calls, applies team budgets/rate limits, retries and fails over across configured providers, and writes request metadata to an asynchronous trace queue.

## Project structure

- `app.py` — FastAPI composition, lifecycle hooks, gateway entry route, and Angular SPA/static asset serving.
- `tomato_ai/config.py` — provider adapters and environment-backed settings.
- `tomato_ai/storage.py` — SQLite schema and pooled PostgreSQL connection lifecycle.
- `tomato_ai/security.py` — key authentication, PII scrubbing, blocked topics, and cache vectors.
- `tomato_ai/providers.py` — pooled provider clients, route ranking, circuit breaker, retries, and budget settlement.
- `tomato_ai/experiments.py` — deterministic per-user A/B assignment and bounded asynchronous shadow comparisons.
- `tomato_ai/mcp_server.py` — Streamable HTTP JSON-RPC transport and MCP protocol handling.
- `tomato_ai/mcp_tools.py` — read-only, database-backed tools for spend, cache, provider, and error analytics.
- `tomato_ai/cache.py` / `tomato_ai/telemetry.py` — team-isolated cache and asynchronous trace persistence.
- `tomato_ai/gateway.py` — OpenAI-compatible request orchestration and streaming.
- `tomato_ai/control_plane.py` — teams, keys, prompts, evals, and admin metrics APIs.
- `tomato_ai/reference_agent.py` — refund agent and team-scoped orders database adapter.
- `frontend/` — the Angular 22 + Angular Material dashboard, all eight route views, shared services, and production build.
- `Dockerfile` — multi-stage Node/Python image; builds Angular and copies the browser bundle into the FastAPI image.
- `tomato_ai/dashboard.py`, `tomato_ai/templates/dashboard.html`, and `tomato_ai/static/dashboard.css` / `dashboard.js` — retained legacy dashboard sources; the FastAPI root no longer serves them.

When `TOMATO_PUBLIC_APP_ACCESS=true`, visitors can create their own teams and initial keys without admin sign-in. Team settings and additional key management are scoped to a valid key for that team. Platform-wide emergency controls, global key deactivation, provider credentials, and other security-sensitive controls remain admin-only. Admin failures return JSON 401 responses without an HTTP Basic challenge, preventing browser-native sign-in popups.

The dashboard is a client-side SPA with direct routes at `/`, `/traces`, `/prompts`, `/sandbox`, `/teams`, `/providers`, `/mcp`, and `/audit`; each route also supports a fresh browser load. It has a viewport-height shell with an independently scrollable sidebar/content area, system-aware persisted light/dark themes, responsive layouts, accessible toast notifications, a workspace usage guide, and a `Ctrl/Cmd+K` command palette. Overview analytics provide 1-hour, 24-hour, 7-day, 30-day, and custom ranges with request/error, spend-over-time, and team-spend charts; that selected range filters traces, A/B/shadow reports, and MCP summaries. Trace and team tables support search, sorting, and pagination. Team names are unique case-insensitively; startup preserves legacy team IDs, keys, usage, and trace links while suffixing duplicate legacy names, and new duplicate names are rejected. The evaluation hook intentionally creates a fresh uniquely named team/key per call. The refund sandbox is a multi-turn chat that streams assistant text from the gateway and shows tool calls and trace metadata in an execution inspector. Order lookups use a persistent, team-isolated `orders` table in the platform database. The Refund Sandbox lets a connected team import up to 500 real order records per request as JSON through `/api/teams/{team_id}/orders/import`; lookup queries are scoped to the caller's authenticated team. No demo orders or fabricated order records are seeded. An empty team sees an explicit import prompt rather than invented order facts. Team creation is available in public mode; subsequent team settings and key management require a valid API key scoped to that team or the platform admin token. Keys created in the current page session can be selected for the assistant; saved keys cannot be retrieved because only hashes are stored server-side. Existing keys can be reconnected for the current page session from the team manager. The MCP workspace is a multi-turn chat that routes spend, cache, provider, error, and platform questions to separate database-backed tools; answers are rendered as readable metrics/tables, with the JSON-RPC inspector collapsed by default. Provider status uses a bounded read-only health check and reports API reachability separately from the gateway's in-memory circuit state. Initialization seeds `refund-resolution` v1 as active and v2 as an unpromoted candidate; existing prompt versions and active promotions are preserved. Evaluation datasets are created by the user and are not pre-populated with fictional order cases. The prompt registry uses a prompt dropdown and supports creating names, compares any two saved versions (defaulting to the active version and newest distinct version), shows the latest promotion timestamp, and disables promotion on the active version. Evaluation version selectors populate from the selected prompt's saved versions, allowing any two distinct versions to be compared without hardcoded version numbers.

## Run locally

Requirements: Python 3.9+, Node.js 22+, and npm 10+.

Build the Angular dashboard before starting FastAPI:

```powershell
cd frontend
npm ci
npm run build
cd ..
```

`npm run build` creates `frontend/dist/tomato-dashboard/browser`. FastAPI serves that bundle at `/` and serves Angular client-side routes from the same bundle; API endpoints and the Python/FastAPI backend remain unchanged. The runtime environment and public-access flag are injected by FastAPI when it serves `index.html`.

For the existing Render native-Python service, use `bash render-build.sh` as its build command when deploying this branch; keep the start command as `uvicorn app:app --host 0.0.0.0 --port $PORT`. The script installs Node 22 in the build environment, installs Python dependencies, and builds Angular. The repository Dockerfile performs the equivalent build in a multi-stage image. The live Render service configuration is separate from this branch and is not changed by repository commits.

Then install and start the Python backend:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set at least one real provider key and an admin token in `.env`; local startup loads it automatically. The `.env` file is ignored by Git. For the OpenRouter free route, paste your key into `OPENROUTER_API_KEY` in this root `.env` file. The default model is `openrouter/free`; free routes are accounted at zero provider cost. For durable PostgreSQL storage, set `TOMATO_DATABASE_URL` to a Postgres connection URL; `SUPABASE_DATABASE_URL` is also accepted. PostgreSQL uses a bounded connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 8), with a 10-second acquisition timeout (`TOMATO_DB_POOL_TIMEOUT_SECONDS`) and at most 16 waiting requests (`TOMATO_DB_POOL_MAX_WAITING`) by default. The app creates/uses the isolated `tomato_ai` schema by default (`TOMATO_DB_SCHEMA` can change it). For a restricted DB role, pre-create the schema, grant that role `USAGE` and `CREATE` on it, and set `TOMATO_DB_CREATE_SCHEMA=false`. Use a dedicated database or restricted Tomato-only role/schema; avoid unrestricted owner/service-role credentials.
`TOMATO_ENVIRONMENT` can still be set to `development`, `staging`, or `production` for server-side environment identification; environment labels are not shown in the reviewer UI.

```powershell
$env:GROQ_API_KEY = "..."
$env:OPENAI_API_KEY = "..."
$env:TOMATO_ADMIN_TOKEN = "use-a-long-random-secret"
$env:TOMATO_EVAL_HOOKS_ENABLED = "true"
$env:TOMATO_ENVIRONMENT = "development"
uvicorn app:app --host 0.0.0.0 --port 8000
```

Open `http://localhost:8000`. Configure at least two provider secrets for provider fallback and chaos tests. Provider keys are read from the process environment; only configured providers are advertised by `/api/eval/providers`. The Providers page runs a bounded authenticated `GET /models` health check for every configured provider and reports API reachability and credential acceptance. The model selector lists the default and optional model IDs configured for those providers; a health check does not guarantee generation access for every model, so confirm a specific model with a chat completion. The model selector also refreshes a live catalogue from configured provider `/models` endpoints every 15 minutes, capped at 40 entries. It retains the last-known-good model IDs when a provider catalogue is temporarily unavailable and displays the actual last-check time and partial/stale status. OpenRouter entries are included only when the provider catalogue reports zero input and output prices; Groq entries reflect models exposed by the configured account. This is discovery, not a promise of quota or availability. When OpenRouter's `openrouter/free` router selects a concrete upstream model, the returned model ID is recorded in the trace route and `X-Tomato-Model` response header. OpenRouter's response-reported `usage.cost` is used for INR settlement when present; other providers use configured per-million-token rates, so those values are labelled estimates in financial reconciliation.
The default Groq model is `openai/gpt-oss-20b`; OpenAI uses `gpt-4o-mini`; Gemini uses `gemini-3.5-flash-lite` through Google AI Studio’s OpenAI-compatible endpoint. Set `GEMINI_API_KEY` to enable Gemini model discovery and routing. Google’s free tier provides free input/output tokens for eligible models, but model access and quotas depend on account eligibility; paid-tier prices are used for conservative estimates when no upstream charge is returned. Set `TOMATO_<PROVIDER>_MODEL` to change a provider's default, and optionally set `TOMATO_<PROVIDER>_MODELS` to a comma-separated list of additional model IDs enabled for that provider account. `GET /api/models` lists these configured model IDs; the refund-agent sandbox lets the user choose one or select `auto` for team-policy routing. With `model: "auto"`, the gateway ranks configured providers by the team's routing policy and automatically tries the next eligible provider when a provider is unavailable, rate-limited, circuit-open, or returns a retryable failure. When a caller explicitly selects a configured model ID, Tomato pins the request to that model's provider and does not silently switch models or providers; failures are returned to the caller. Unsupported explicit model IDs are rejected with `unsupported_model`. The response includes `X-Tomato-Provider` and `X-Tomato-Model` so the actual selection remains visible. Model IDs must be unique across configured providers; price settings are provider-level, so update them when listed models have different prices.

## API quick start

Create a team/key using the explicitly enabled evaluation hook:

```powershell
$team = Invoke-RestMethod -Method Post http://localhost:8000/api/eval/team `
  -ContentType "application/json" -Body '{"rpm":60,"budget_inr":100,"blocked_topics":[]}'
$key = $team.api_key
```

OpenAI-compatible chat request (set `stream` to `true` for SSE; tools are passed through):

```powershell
$headers = @{ Authorization = "Bearer $key"; "Content-Type" = "application/json" }
$body = '{"model":"auto","messages":[{"role":"user","content":"Where is order ORD-12345?"}]}'
Invoke-RestMethod -Method Post http://localhost:8000/v1/chat/completions -Headers $headers -Body $body
```

On Render, open the service's **Environment** page and add `OPENROUTER_API_KEY` with your `sk-...` key. Keep `TOMATO_OPENROUTER_MODEL=openrouter/free`; Render will use the key after the environment change is applied. Never put the key in source code or paste it into chat.

For live prompt updates, promote a version through the admin API and reference it in a chat request; the gateway inserts the active rendered template without a redeploy:

```json
{
  "model": "auto",
  "tomato_prompt": {"name": "refund-resolution", "variables": {"input": "Where is order YOUR_ORDER_ID?"}},
  "messages": [{"role": "user", "content": "Where is order YOUR_ORDER_ID?"}]
}
```

Save reusable eval cases with `PUT /api/eval/datasets/{name}`, then submit `/api/evals` with `{"name":"refund-resolution","dataset":"refund-cases","versions":[1,2],"models":["groq","openai"]}`. The run is asynchronous; poll `/api/evals/{id}` for accuracy, latency, usage, and cost results.

Chaos test: send `X-Tomato-Chaos: fail-provider=<name>` where `<name>` is returned by `/api/eval/providers`. The gateway skips that provider for that request and tries the team's remaining route candidates.

Admin authentication is required for pausing the gateway, disabling all keys, and pausing/resuming key issuance; those owner-only endpoints are omitted from generated OpenAPI docs. Provider health checks are read-only and available to anonymous visitors only when `TOMATO_PUBLIC_APP_ACCESS=true`; provider credentials are never returned. The admin token is never read into browser code or returned to the dashboard. With `TOMATO_PUBLIC_APP_ACCESS=true`, anonymous visitors can use the public reviewer experience, create their own teams and initial API keys, manage their own team using its API key, edit prompts/datasets, run evaluations, and use read-only operational views including provider health, audit log, diagnostics export, traces, and MCP analytics. Team settings and additional key creation/revocation require a valid API key scoped to that team. Platform-wide emergency controls, global key deactivation, provider credentials, and security-sensitive configuration remain admin-only. The Admin sign-in control is hidden entirely in public mode. With the flag set to `false`, the dashboard presents the admin-token sign-in flow and protected control-plane operations require authentication. The environment token is never embedded in or returned to browser code. `TOMATO_EVAL_HOOKS_ENABLED=true` separately enables the required `/api/eval/team` grading hook; normal refund-agent demo setup provisions a standard team through the control plane and does not depend on that hook. The `/api/system/gateway` control pauses or resumes new gateway completions after typed confirmation. `POST /api/system/keys/disable-all` deactivates every active team key and pauses all key issuance; disabled keys cannot be bulk-reactivated. Replacement-key creation requires an authenticated admin to explicitly resume issuance through `POST /api/system/keys/issuance`. `TOMATO_GATEWAY_ENABLED=false` in the environment forces the gateway off even if the database says enabled. The refund agent is at `POST /api/refund-agent`; pass a team API key in Authorization. The dashboard uses `/api/refund-agent/stream` for multi-turn chat and executes `lookup_order` against the caller team's private orders table. In the Refund Sandbox, connect/create a team, paste a JSON array of real order records (`order_id`, `item`, `status`, optional `amount`, `currency`) and import it. The API accepts up to 500 records per import and upserts by `(team_id, order_id)`. `GET /api/teams/{team_id}/orders/status` reports whether records are available. The assistant never searches another team's records and never fabricates missing order data.

Team A/B routing is configurable through the admin team form or `PATCH /api/teams/{id}` using `{"ab_provider":"groq","ab_percent":20}`. Only `auto` and unknown model names participate. Assignment is deterministic per team and `user` value (or API key when no user is supplied); traces record the `control` or `candidate` arm and `GET /api/ab/metrics` reports per-arm requests, error rate, spend, and latency. A/B routing is disabled when the candidate percentage is zero.

Shadow traffic is configured with `TOMATO_SHADOW_PROVIDER`, optional `TOMATO_SHADOW_MODEL` (must be in that provider's configured model list), and `TOMATO_SHADOW_SAMPLE_RATE` from `0` to `0.1`. If no model is supplied, the provider's configured default model is used. Only redacted, non-streaming requests without tools or structured-output constraints can be mirrored. The background request is limited to 128 output tokens, uses the team's budget reservation/accounting, and is capped at two concurrent shadow calls per process. Primary responses do not wait for shadow work. Response text is compared only in memory; the report persists candidate model, similarity, latency, usage, cost, provider names, and errors, never either response body. `GET /api/shadow/metrics` and the dashboard show the comparison report.

The stateless MCP endpoint at `POST /mcp` uses Streamable HTTP JSON-RPC and exposes `tomato_top_spending_team`, `tomato_platform_summary`, `tomato_cache_activity`, `tomato_provider_usage`, `tomato_error_summary`, and `tomato_recent_failures` (sanitized failure category, provider-selection stage, and latency; no raw errors). Each accepts optional `start_time` and `end_time` ISO-8601 values (UTC; end exclusive); provide both to choose any valid interval, or omit both for the last 24 hours. Dashboard chat queries use the selected time range unless a relative time phrase is included, route to the matching tool, and render live results as readable text, metrics, and tables; unsupported questions receive capability guidance instead of a generic summary. The JSON-RPC inspector is collapsed by default. The endpoint is available without a token when `TOMATO_PUBLIC_APP_ACCESS=true` and otherwise requires admin auth. It never returns API keys or request/response content and is omitted from the REST OpenAPI schema.

## Deployment

For a native Python host, set the build command to `pip install -r requirements.txt` and the start command to `uvicorn app:app --host 0.0.0.0 --port $PORT`; the host builds and runs the service, so users need no Docker setup. For a Render Free deployment, use a persistent external PostgreSQL database by setting `TOMATO_DATABASE_URL` in the service's **Environment** settings. Render Free does not support persistent disks; SQLite fallback remains ephemeral there. Supabase URLs can be supplied as `TOMATO_DATABASE_URL` (recommended) or `SUPABASE_DATABASE_URL`. For least privilege, use a separate project or a restricted Tomato-only role/schema; avoid unrestricted owner/service-role credentials. With a pre-created restricted schema, set `TOMATO_DB_CREATE_SCHEMA=false`; the role needs `USAGE` and `CREATE` on that schema. Do not expose the database URL in chat, logs, or source control. For other hosts without PostgreSQL, set `TOMATO_DB_PATH` to a writable persistent-volume path. Configure `TOMATO_ADMIN_TOKEN` and provider secrets in the host's secret manager. Set `TOMATO_PUBLIC_APP_ACCESS=true` to allow anonymous application-level control-plane operations while keeping global emergency controls admin-only; set it to `false` to require the admin token for control-plane writes. Set `TOMATO_EVAL_HOOKS_ENABLED=true` only while the grading contract requires the public test hook. Use `/healthz` for health checks. `TOMATO_SINGLE_INSTANCE_FAST_PATH=true` enables process-local rolling RPM windows and budget reservations for a single instance/worker; it is unsafe for horizontal scaling, and in-flight reservations are lost if the process crashes before usage settlement. Settled usage and traces remain in Postgres. Disable the flag or add a shared Redis-backed limiter/reservation service before adding instances or workers. SQLite is single-instance storage; the trace queue and circuit breakers remain process-local. Do not mount or copy another project's `.env` into this project.

The included [Dockerfile](./Dockerfile) is optional for hosts that prefer container builds.

## Feature status

| Requirement | Status |
|---|---|
| OpenAI-style chat, SSE streaming, tools | Implemented; depends on provider compatibility |
| User-selected model IDs | Provider defaults plus optional `TOMATO_<PROVIDER>_MODELS` allowlist, exposed by `/api/models` and selectable in the refund sandbox; `auto` keeps team-policy routing |
| Team keys, `auto` policy routing, retries, breaker, chaos skip | Implemented; failover requires 2+ configured providers |
| Per-key RPM, team INR/token budgets, provider usage accounting | Implemented; optional single-instance fast path uses process-local rolling RPM and budget reservations; settled provider usage is persisted |
| Team-isolated vector cache with TTL/threshold | Uses OpenRouter's free dense embedding model when configured; `TOMATO_EMBEDDING_MODEL=disabled` selects local lexical vectors. Tools and streams bypass cache |
| PII redaction, blocked topics, JSON Schema repair attempt | Implemented |
| Prompt versioning/promotion and background cross-model evals | Implemented; seeded prompt v1/v2, with user-managed evaluation datasets and no fictional order fixture; eval model calls need 2+ configured providers |
| Async trace persistence and latency/spend dashboard | Implemented; SQLite and in-process queue/breaker are single-instance |
| Hindi-script PII redaction | Devanagari-digit Indian phone numbers and Aadhaar values, plus Unicode email local parts; shared with provider-input scrubbing |
| Weighted A/B routing | Implemented per team; deterministic user cohort, trace arm, and per-arm metrics |
| Shadow traffic and comparison report | Implemented with a selectable candidate model, persisted comparison metrics, and a 10% cap; primary gateway path does not wait |
| MCP platform tools | Implemented at `/mcp`; read-only spend and platform summary tools, public only when `TOMATO_PUBLIC_APP_ACCESS=true`; tool executions are recorded in the admin audit log without arguments or returned payloads |
| Refund resolution agent and live order lookup | Gateway-backed tool calls with persistent team-scoped orders; import real order records in the sandbox |
| Emergency service controls | Admin-only gateway pause, irreversible bulk key deactivation, and key-issuance pause; typed confirmations; actions are audit logged |
| Public reviewer dashboard | Anonymous team creation, prompt/dataset/eval operations, and team-key-scoped team management when `TOMATO_PUBLIC_APP_ACCESS=true`; global emergency controls remain protected |
| Provider health intelligence | Live bounded provider reachability probe, measured probe latency, circuit-breaker state, and 24-hour request/error/fallback/average-latency summary |
| Administrative audit log | Durable events for gateway controls, team and key changes, prompt versioning/promotion, evaluation runs/datasets, and MCP tool execution; no secrets or request payloads |
| Sanitized diagnostics export | Public read-only JSON export with categorized failure breakdown; excludes credentials, prompts, payloads, raw errors, trace IDs, exact timestamps, team/key inventory and database schema details |
| Live public deployment | Requires a connected hosting account, provider secrets, and persistent storage |

### Operational reporting semantics

The dashboard Overview and A/B report use the same server-side latency percentile implementation: linearly interpolated percentiles (Hyndman-Fan type 7) over the recorded end-to-end trace latency values in the selected time window. These p50/p95 values include provider wait time. They are distinct from the G2 benchmark’s gateway-overhead p95, which excludes provider wait time and starts after the complete client request body has arrived. Provider health probes measure a separate bounded `/models` reachability request and are not generation latency.

The Providers view combines a live reachability probe with 24-hour persisted request, error, fallback, and average trace-latency statistics. Probe 429 responses are shown as degraded rather than unavailable. In public mode, the audit log is read-only and the diagnostics export is a read-only JSON snapshot. The export contains provider names/status and aggregate request/error/latency/spend/fallback values plus provider/category/latency-only recent error summaries; it omits raw error text, trace IDs, exact timestamps, team/key inventory, database schema, prompts, request/response bodies, API keys, and provider credentials. Treat aggregate operational metrics as deployment information even though direct identifiers and secrets are excluded.

### G2 app-only load test

**Status: passed in GitHub Actions.** The repeatable benchmark runs the Tomato gateway against a local OpenAI-compatible mock provider; it does not call external model APIs or consume provider quota. The gateway timer starts after the full request body has arrived, so client upload time is not counted as gateway processing.

The latest two successful CI runs each executed three repetitions of 50 concurrent SSE requests:

| CI run | Repetitions | Successful responses | Local mock-provider calls | Gateway-overhead p95 |
|---|---:|---:|---:|---:|
| Push workflow | 3 × 50 | 150/150 | 150 | 0.08–0.11 ms |
| Pull-request workflow | 3 × 50 | 150/150 | 150 | 0.06–0.09 ms |

Across both CI runs: **300/300 HTTP 200 responses** and **300/300 local mock-provider calls**. Every repetition met the G2 gateway-overhead target of **p95 under 50 ms** (observed range: **0.06–0.11 ms**). These numbers measure gateway overhead, not total model-provider latency. Provider rate limits and external provider availability are outside this isolated benchmark.

To run the benchmark locally, start the mock provider and gateway using the commands below, then run 50 requests at concurrency 50. The CI workflow repeats this three times and asserts the response count, mock-provider call count, and p95 threshold.

Run the local provider in one terminal:

```powershell
$env:TOMATO_LOAD_DOTENV = "false"
$env:TOMATO_GROQ_API_KEY = "local-stub-key"
$env:TOMATO_GROQ_BASE_URL = "http://127.0.0.1:8765/v1"
python scripts/mock_openai_provider.py --first-chunk-delay-ms 80
```

In another terminal, start one gateway worker with a temporary local database:

```powershell
$env:TOMATO_LOAD_DOTENV = "false"
$env:TOMATO_DB_PATH = "$env:TEMP\\tomato-g2.sqlite3"
$env:TOMATO_GROQ_API_KEY = "local-stub-key"
$env:TOMATO_GROQ_BASE_URL = "http://127.0.0.1:8765/v1"
$env:TOMATO_EVAL_HOOKS_ENABLED = "true"
$env:TOMATO_SINGLE_INSTANCE_FAST_PATH = "true"
python -m uvicorn app:app --host 127.0.0.1 --port 8127
```

Then create a temporary benchmark key and run the load:

```powershell
$team = Invoke-RestMethod -Uri "http://127.0.0.1:8127/api/eval/team" `
  -Method Post -ContentType "application/json" `
  -Body '{"rpm":1000,"budget_inr":1000}'
$env:TOMATO_API_KEY = $team.api_key
python scripts/live_sse_benchmark.py --url http://127.0.0.1:8127 --requests 50 --concurrency 50
```

The harness reports gateway-overhead and total client latency separately. It remains bounded to 50 requests and does not print the API key or response body.

## Test logins and secrets

There are no committed default logins. Evaluators need no login for application operations when `TOMATO_PUBLIC_APP_ACCESS=true`; set `TOMATO_EVAL_HOOKS_ENABLED=true` to allow the demo-team/test hook. Global emergency operations still require `TOMATO_ADMIN_TOKEN`, which remains server-side and is never embedded in or returned to browser code. Team keys can be created through the public app control plane or evaluation hook; one-time reveals are shown only in the initiating browser session. Never use keys from an unrelated project's environment as Tomato deployment credentials.

## AI usage log

AI assistance was used to implement and review the gateway, control-plane APIs, dashboard, deployment configuration, and documentation. No third-party service was given source code or credentials. Provider calls are made only by the running gateway using secrets supplied by its operator.

## Important limitations

When OpenRouter is configured, dense semantic embeddings default to `nvidia/nemotron-3.5-embed-1b:free`; set `TOMATO_EMBEDDING_MODEL=disabled` to use local lexical vectors, or set another model/URL/key. The free model is subject to provider availability and rate limits; paid embedding usage is not included in team budget accounting, so do not configure a paid embedding model without adding that metering. PII is scrubbed before embedding. When unavailable, the cache fails open to provider generation and logs only the failure type. Cache matching also enforces a high similarity threshold and exact identifier/negation matching to reduce incorrect reuse. The dashboard's emergency controls can pause new completions or deactivate all active keys; these platform-wide actions require `TOMATO_ADMIN_TOKEN`. With `TOMATO_PUBLIC_APP_ACCESS=true`, application control-plane writes and read-only provider health checks are anonymous, while global safety controls remain admin-only. Public prompt templates are visible in this mode. The admin token is never delivered to browser code. Circuit state and trace queue are process-local. SQLite is intended for a single instance; configure `TOMATO_DATABASE_URL` for durable Postgres state across Render Free deploys. Configure two independent provider credentials before claiming production failover.
