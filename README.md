# Tomato AI Platform

An OpenAI-compatible multi-provider gateway and lightweight control plane for Tomato product teams. The gateway redacts PII before provider calls, applies team budgets/rate limits, retries and fails over across configured providers, and writes request metadata to an asynchronous trace queue.

## Project structure

- `app.py` — FastAPI composition, lifecycle hooks, and gateway entry route.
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
- `tomato_ai/reference_agent.py` — refund agent and mock order lookup tool.
- `tomato_ai/dashboard.py` — dashboard template loader.
- `tomato_ai/templates/dashboard.html` — dashboard structure.
- `tomato_ai/static/dashboard.css` and `dashboard.js` — modular dashboard styling and interactions.

The dashboard is a client-side SPA with direct routes at `/`, `/traces`, `/prompts`, `/sandbox`, `/teams`, `/providers`, and `/mcp`; each route also supports a fresh browser load. It has a viewport-height shell with an independently scrollable sidebar/content area, system-aware persisted light/dark themes, responsive layouts, accessible toast notifications, a workspace usage guide, and a `Ctrl/Cmd+K` command palette. Overview analytics provide 1-hour, 24-hour, 7-day, 30-day, and custom ranges with request/error, spend-over-time, and team-spend charts; that selected range filters traces, A/B/shadow reports, and MCP summaries. Trace and team tables support search, sorting, and pagination. Team names are unique case-insensitively; startup preserves legacy team IDs, keys, usage, and trace links while suffixing duplicate legacy names, and new duplicate names are rejected. The evaluation hook intentionally creates a fresh uniquely named team/key per call. The refund sandbox is a multi-turn chat that streams assistant text from the gateway and shows tool calls and trace metadata in an execution inspector. Keys created in the current page session can be selected for the assistant, and the default team remains available as a quick reconnect; saved keys cannot be retrieved from the registry because only hashes are stored server-side. The MCP workspace is a multi-turn chat that routes spend, cache, provider, error, and platform questions to separate database-backed tools; answers are rendered as readable metrics/tables, with the JSON-RPC inspector collapsed by default. Provider status uses a bounded read-only health check and reports API reachability separately from the gateway's in-memory circuit state. Initialization seeds `refund-resolution` v1 as active, v2 as an unpromoted candidate, and a `refund-smoke` dataset; existing prompt versions and active promotions are preserved. The prompt registry uses a prompt dropdown and supports creating names, compares any two saved versions (defaulting to the active version and newest distinct version), shows the latest promotion timestamp, and disables promotion on the active version. Evaluation version selectors populate from the selected prompt's saved versions, allowing any two distinct versions to be compared without hardcoded version numbers.

## Run locally

Requirements: Python 3.9+.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set at least one real provider key and an admin token in `.env`; local startup loads it automatically. The `.env` file is ignored by Git. For the OpenRouter free route, paste your key into `OPENROUTER_API_KEY` in this root `.env` file. The default model is `openrouter/free`; free routes are accounted at zero provider cost. For durable PostgreSQL storage, set `TOMATO_DATABASE_URL` to a Postgres connection URL; `SUPABASE_DATABASE_URL` is also accepted. PostgreSQL uses a bounded connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 20). The app creates/uses the isolated `tomato_ai` schema by default (`TOMATO_DB_SCHEMA` can change it). For a restricted DB role, pre-create the schema, grant that role `USAGE` and `CREATE` on it, and set `TOMATO_DB_CREATE_SCHEMA=false`. Use a dedicated database or restricted Tomato-only role/schema; avoid unrestricted owner/service-role credentials.
`TOMATO_ENVIRONMENT` can still be set to `development`, `staging`, or `production` for server-side environment identification; environment labels are not shown in the reviewer UI.

```powershell
$env:GROQ_API_KEY = "..."
$env:OPENAI_API_KEY = "..."
$env:TOMATO_ADMIN_TOKEN = "use-a-long-random-secret"
$env:TOMATO_EVAL_HOOKS_ENABLED = "true"
$env:TOMATO_ENVIRONMENT = "development"
uvicorn app:app --host 0.0.0.0 --port 8000
```

Open `http://localhost:8000`. Configure at least two provider secrets for provider fallback and chaos tests. Provider keys are read from the process environment; only configured providers are advertised by `/api/eval/providers`. The Providers page runs a bounded authenticated `GET /models` health check for every configured provider and reports API reachability and credential acceptance. The model selector lists the default and optional model IDs configured for those providers; a health check does not guarantee generation access for every model, so confirm a specific model with a chat completion.
The default Groq model is `openai/gpt-oss-20b`; OpenAI uses `gpt-4o-mini`. Set `TOMATO_<PROVIDER>_MODEL` to change a provider's default, and optionally set `TOMATO_<PROVIDER>_MODELS` to a comma-separated list of additional model IDs enabled for that provider account. `GET /api/models` lists these configured model IDs; the refund-agent sandbox lets the user choose one or select `auto` for team-policy routing. Known IDs route to their configured provider, and fallback uses the fallback provider's default model. The response includes `X-Tomato-Model` so the actual selected model remains visible. Unknown IDs retain policy-based routing to the provider's default model. Model IDs must be unique across configured providers; price settings are provider-level, so update them when listed models have different prices.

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
$body = '{"model":"auto","messages":[{"role":"user","content":"Where is order T1001?"}]}'
Invoke-RestMethod -Method Post http://localhost:8000/v1/chat/completions -Headers $headers -Body $body
```

On Render, open the service's **Environment** page and add `OPENROUTER_API_KEY` with your `sk-...` key. Keep `TOMATO_OPENROUTER_MODEL=openrouter/free`; Render will use the key after the environment change is applied. Never put the key in source code or paste it into chat.

For live prompt updates, promote a version through the admin API and reference it in a chat request; the gateway inserts the active rendered template without a redeploy:

```json
{
  "model": "auto",
  "tomato_prompt": {"name": "refund-resolution", "variables": {"input": "Where is order T1001?"}},
  "messages": [{"role": "user", "content": "Where is order T1001?"}]
}
```

Save reusable eval cases with `PUT /api/eval/datasets/{name}`, then submit `/api/evals` with `{"name":"refund-resolution","dataset":"refund-cases","versions":[1,2],"models":["groq","openai"]}`. The run is asynchronous; poll `/api/evals/{id}` for accuracy, latency, usage, and cost results.

Chaos test: send `X-Tomato-Chaos: fail-provider=<name>` where `<name>` is returned by `/api/eval/providers`. The gateway skips that provider for that request and tries the team's remaining route candidates.

Admin authentication is required for pausing the gateway, disabling all keys, and pausing/resuming key issuance; those owner-only endpoints are omitted from generated OpenAPI docs. Provider health checks are read-only and available to anonymous visitors only when `TOMATO_PUBLIC_APP_ACCESS=true`; provider credentials are never returned. The admin token is never read into browser code or returned to the dashboard. With `TOMATO_PUBLIC_APP_ACCESS=true`, anonymous evaluators can use the application-level control plane without a login: create/update teams and budgets, create/revoke individual team keys, edit/promote prompts, save datasets, run evaluations, use the refund agent, run read-only provider health checks, and call the MCP analytics tools. The access flag is applied without an access-mode banner or badge; prompt templates and evaluation data are visible to visitors. Platform-wide emergency controls remain hidden and their APIs still require `TOMATO_ADMIN_TOKEN`; the optional Admin sign-in is only for those controls. With the flag set to `false`, the dashboard loads into an admin-token sign-in gate and all control-plane operations require authentication. The environment token is never embedded in or returned to browser code. `TOMATO_EVAL_HOOKS_ENABLED=true` separately enables the required `/api/eval/team` grading hook; normal refund-agent demo setup provisions a standard team through the control plane and does not depend on that hook. The `/api/system/gateway` control pauses or resumes new gateway completions after typed confirmation. `POST /api/system/keys/disable-all` deactivates every active team key and pauses all key issuance; disabled keys cannot be bulk-reactivated. Replacement-key creation requires an authenticated admin to explicitly resume issuance through `POST /api/system/keys/issuance`. `TOMATO_GATEWAY_ENABLED=false` in the environment forces the gateway off even if the database says enabled. The refund agent is at `POST /api/refund-agent`; pass a team API key in Authorization. The dashboard uses `/api/refund-agent/stream` for the multi-turn chat, streams final assistant text from the gateway, and executes `lookup_order` for the mock orders `T1001` and `T1002`.

Team A/B routing is configurable through the admin team form or `PATCH /api/teams/{id}` using `{"ab_provider":"groq","ab_percent":20}`. Only `auto` and unknown model names participate. Assignment is deterministic per team and `user` value (or API key when no user is supplied); traces record the `control` or `candidate` arm and `GET /api/ab/metrics` reports per-arm requests, error rate, spend, and latency. A/B routing is disabled when the candidate percentage is zero.

Shadow traffic is disabled by default. To enable it, set `TOMATO_SHADOW_PROVIDER` to a configured provider and `TOMATO_SHADOW_SAMPLE_RATE` between `0` and `0.1`. Only redacted, non-streaming requests without tools or structured-output constraints can be mirrored. The background request is limited to 128 output tokens, uses the team's budget reservation/accounting, and is capped at two concurrent shadow calls per process. Primary responses do not wait for shadow work. Response text is compared only in memory; the report persists similarity, latency, usage, cost, provider names, and errors, never either response body. `GET /api/shadow/metrics` and the dashboard show the comparison report.

The stateless MCP endpoint at `POST /mcp` uses Streamable HTTP JSON-RPC and exposes `tomato_top_spending_team`, `tomato_platform_summary`, `tomato_cache_activity`, `tomato_provider_usage`, and `tomato_error_summary`. Each accepts optional `start_time` and `end_time` ISO-8601 values (UTC; end exclusive); provide both to choose any valid interval, or omit both for the last 24 hours. Dashboard chat queries use the selected time range unless a relative time phrase is included, route to the matching tool, and render live results as readable text, metrics, and tables; unsupported questions receive capability guidance instead of a generic summary. The JSON-RPC inspector is collapsed by default. The endpoint is available without a token when `TOMATO_PUBLIC_APP_ACCESS=true` and otherwise requires admin auth. It never returns API keys or request/response content and is omitted from the REST OpenAPI schema.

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
| Prompt versioning/promotion and background cross-model evals | Implemented; seeded v1/v2 and refund-smoke dataset; eval model calls need 2+ configured providers |
| Async trace persistence and latency/spend dashboard | Implemented; SQLite and in-process queue/breaker are single-instance |
| Hindi-script PII redaction | Devanagari-digit Indian phone numbers and Aadhaar values, plus Unicode email local parts; shared with provider-input scrubbing |
| Weighted A/B routing | Implemented per team; deterministic user cohort, trace arm, and per-arm metrics |
| Shadow traffic and comparison report | Implemented, opt-in and capped at 10%; primary gateway path does not wait |
| MCP platform tools | Implemented at `/mcp`; read-only spend and platform summary tools, public only when `TOMATO_PUBLIC_APP_ACCESS=true` |
| Refund resolution agent and mock order tool | Implemented through the gateway |
| Emergency service controls | Admin-only gateway pause, irreversible bulk key deactivation, and key-issuance pause; typed confirmations |
| Public reviewer dashboard | Anonymous team/key/prompt/eval operations when `TOMATO_PUBLIC_APP_ACCESS=true`; global emergency controls remain protected |
| Live public deployment | Requires a connected hosting account, provider secrets, and persistent storage |

### G2 load-test status

The latest local TCP test opened 50 SSE responses concurrently against one Uvicorn instance with temporary SQLite and `TOMATO_SINGLE_INSTANCE_FAST_PATH=true`. A local OpenAI-compatible provider stub delayed its first response chunk by 80 ms. All **50/50** requests returned HTTP 200; `X-Tomato-Gateway-Overhead-Ms` p50 was **0 ms** and p95 **15 ms**, meeting the <50 ms gateway-overhead target in this local stub configuration. This measures the gateway's reported pre-provider overhead, not total completion latency or a real provider.

After adding pooled provider clients, a second 50-stream localhost run against a no-delay SSE stub returned **50/50 HTTP 200**. Gateway-overhead p50/p95 were both **0.00 ms** at the response header's two-decimal precision; total client p95 was **757.40 ms**. This is a local stub result only. It does not supersede the failing live measurement below or establish the production G2 target.

The earlier Render/PostgreSQL run, before this process-local fast path, returned 50/50 HTTP 200 with overhead p50/p95 **20,365/24,203 ms**; a warm repeat returned 9/50 HTTP 200 and 41 provider-unavailable 503s, with successful overhead p50/p95 **6,077/7,725 ms**. The smaller live five-stream check returned 5/5 HTTP 200 but reported overhead p50/p95 **405/606 ms**. A warm single request measured route setup **0.24 ms**, gateway preflight **0.99 ms**, and **152.01 ms** unaccounted overhead while falling back from OpenRouter to Groq. The trace and timing breakdown identified the cause: a provider HTTP 429 incurred a 150 ms retry sleep before trying the fallback. The gateway now falls back immediately on 429; retries with backoff remain for 5xx and timeouts. Active keys are preloaded at startup to avoid a Postgres lookup on the first request after deploy. `/healthz` reports the fast-path state and successful responses include `Server-Timing` segments (`route_setup`, `gateway_pre`, `provider`, `gateway_post`, `other`).

Post-fix live smoke check: a one-token `model: "auto"` SSE request with `X-Tomato-Chaos: fail-provider=openrouter` returned HTTP 200 via Groq. Gateway overhead was **0.34 ms** (`provider` **594.81 ms**, total client time **984 ms**), confirming the forced-provider fallback path without spending more than one output token. This is a single-request check, not a concurrency benchmark. **G2 still requires a post-fix 50-stream live run with p95 below 50 ms; the local stub result is not live-provider proof.**

Latest deployed-build live 50-stream measurement (before the provider-connection-pooling change in this workspace): **10/50 HTTP 200** and **40/50 HTTP 503**. Recent traces show OpenRouter and Groq rate limits (HTTP 429), followed by open circuits for some requests. Among the 10 successful requests, gateway-overhead p50/p95 was **488.85/708.45 ms**; total client latency p50/p95 was **16,935.54/18,539.86 ms**. The run used one output token per request and a ₹0.10 team budget cap. This result **fails G2** both on availability and the <50 ms overhead target. Do not repeat against the same throttled provider accounts until their quotas recover. The reproducible bounded harness is `scripts/live_sse_benchmark.py`; set `TOMATO_API_KEY` in the environment and run `python scripts/live_sse_benchmark.py --url https://<deployment> --requests 50 --concurrency 50`. It never prints the key or response body.

The 50-stream run confirms the deployed providers were throttled, not that the gateway can meet G2 under a healthy provider. Provider connection pooling was added in the current workspace to reduce request setup under concurrency, but has not been deployed or remeasured live. A fresh live v1/v2 comparison across both providers was not run: it would make four model calls, the live provider accounts were returning 429s, and no admin credential was accessed. The existing admin-only eval runner remains available once provider quotas are healthy.

## Test logins and secrets

There are no committed default logins. Evaluators need no login for application operations when `TOMATO_PUBLIC_APP_ACCESS=true`; set `TOMATO_EVAL_HOOKS_ENABLED=true` to allow the demo-team/test hook. Global emergency operations still require `TOMATO_ADMIN_TOKEN`, which remains server-side and is never embedded in or returned to browser code. Team keys can be created through the public app control plane or evaluation hook; one-time reveals are shown only in the initiating browser session. Never use keys from an unrelated project's environment as Tomato deployment credentials.

## AI usage log

AI assistance was used to implement and review the gateway, control-plane APIs, dashboard, deployment configuration, and documentation. No third-party service was given source code or credentials. Provider calls are made only by the running gateway using secrets supplied by its operator.

## Important limitations

When OpenRouter is configured, dense semantic embeddings default to `nvidia/nemotron-3.5-embed-1b:free`; set `TOMATO_EMBEDDING_MODEL=disabled` to use local lexical vectors, or set another model/URL/key. The free model is subject to provider availability and rate limits; paid embedding usage is not included in team budget accounting, so do not configure a paid embedding model without adding that metering. PII is scrubbed before embedding. When unavailable, the cache fails open to provider generation and logs only the failure type. Cache matching also enforces a high similarity threshold and exact identifier/negation matching to reduce incorrect reuse. The dashboard's emergency controls can pause new completions or deactivate all active keys; these platform-wide actions require `TOMATO_ADMIN_TOKEN`. With `TOMATO_PUBLIC_APP_ACCESS=true`, application control-plane writes and read-only provider health checks are anonymous, while global safety controls remain admin-only. Public prompt templates are visible in this mode. The admin token is never delivered to browser code. Circuit state and trace queue are process-local. SQLite is intended for a single instance; configure `TOMATO_DATABASE_URL` for durable Postgres state across Render Free deploys. Configure two independent provider credentials before claiming production failover.
