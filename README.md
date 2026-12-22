# Tomato AI Platform

An OpenAI-compatible multi-provider gateway and lightweight control plane for Tomato product teams. The gateway redacts PII before provider calls, applies team budgets/rate limits, retries and fails over across configured providers, and writes request metadata to an asynchronous trace queue.

## Project structure

- `app.py` — FastAPI composition, lifecycle hooks, and gateway entry route.
- `tomato_ai/config.py` — provider adapters and environment-backed settings.
- `tomato_ai/storage.py` — SQLite schema and pooled PostgreSQL connection lifecycle.
- `tomato_ai/security.py` — key authentication, PII scrubbing, blocked topics, and cache vectors.
- `tomato_ai/providers.py` — provider calls, route ranking, circuit breaker, retries, and budget settlement.
- `tomato_ai/cache.py` / `tomato_ai/telemetry.py` — team-isolated cache and asynchronous trace persistence.
- `tomato_ai/gateway.py` — OpenAI-compatible request orchestration and streaming.
- `tomato_ai/control_plane.py` — teams, keys, prompts, evals, and admin metrics APIs.
- `tomato_ai/reference_agent.py` — refund agent and mock order lookup tool.
- `tomato_ai/dashboard.py` — dashboard template loader.
- `tomato_ai/templates/dashboard.html` — dashboard structure.
- `tomato_ai/static/dashboard.css` and `dashboard.js` — modular dashboard styling and interactions.

The dashboard includes responsive navigation, a `Ctrl/Cmd+K` command palette, compact row density, loading and empty states, side drawers, and save/discard protection for editable forms. Provider status uses a bounded authenticated `GET /models` probe and reports API reachability separately from the gateway's in-memory circuit state. Initialization seeds `refund-resolution` v1 as active, v2 as an unpromoted candidate, and a `refund-smoke` dataset; existing prompt versions and active promotions are preserved. The prompt registry uses one shared selector, shows the v1/v2 text comparison and latest promotion timestamp, and disables promotion on the active version.

## Run locally

Requirements: Python 3.9+.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set at least one real provider key and an admin token in `.env`; local startup loads it automatically. The `.env` file is ignored by Git. For the OpenRouter free route, paste your key into `OPENROUTER_API_KEY` in this root `.env` file. The default model is `openrouter/free`; free routes are accounted at zero provider cost. For durable PostgreSQL storage, set `TOMATO_DATABASE_URL` to a Postgres connection URL; `SUPABASE_DATABASE_URL` is also accepted. PostgreSQL uses a bounded connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 20). The app creates/uses the isolated `tomato_ai` schema by default (`TOMATO_DB_SCHEMA` can change it). For a restricted DB role, pre-create the schema, grant that role `USAGE` and `CREATE` on it, and set `TOMATO_DB_CREATE_SCHEMA=false`. Do not point Tomato at an Aegis database using an owner/service-role credential; use a separate Supabase project or a restricted database role/schema.
Set `TOMATO_ENVIRONMENT` to `development`, `staging`, or `production` to label the dashboard and apply the matching environment warning color. It defaults to `production` on Render and `development` elsewhere.

```powershell
$env:GROQ_API_KEY = "..."
$env:OPENAI_API_KEY = "..."
$env:TOMATO_ADMIN_TOKEN = "use-a-long-random-secret"
$env:TOMATO_EVAL_HOOKS_ENABLED = "true"
$env:TOMATO_ENVIRONMENT = "development"
uvicorn app:app --host 0.0.0.0 --port 8000
```

Open `http://localhost:8000`. Configure at least two valid provider secrets for provider fallback and chaos tests. Provider keys are read from the process environment; only configured providers are advertised by `/api/eval/providers`. A configured key is not proof of provider access; verify it with a real gateway request.
The default Groq model is `openai/gpt-oss-20b`; OpenAI uses `gpt-4o-mini`. Override a model only with one enabled for the configured provider account.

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

Admin mutations, key management, provider health probes, datasets, and eval runs always require `TOMATO_ADMIN_TOKEN`; the token is never read into browser code or returned to the dashboard. With `TOMATO_PUBLIC_DEMO_READ_ONLY=true`, anonymous evaluators get a read-only dashboard without a login prompt. The page labels this mode and explains the flag; the public view exposes only the seeded `refund-resolution` prompt text for its version comparison, not arbitrary team prompts. `TOMATO_EVAL_HOOKS_ENABLED=true` separately enables the required `/api/eval/team` hook and demo-team provisioning; turn it off after evaluation, or pause issuance with the emergency control. The `/api/system/gateway` control pauses or resumes new gateway completions after typed confirmation. `POST /api/system/keys/disable-all` deactivates every active team key and pauses all key issuance; disabled keys cannot be bulk-reactivated. Replacement-key creation requires an authenticated admin to explicitly resume issuance through `POST /api/system/keys/issuance`. `TOMATO_GATEWAY_ENABLED=false` in the environment forces the gateway off even if the database says enabled. The refund agent is at `POST /api/refund-agent`; pass a team API key in Authorization. It uses `lookup_order` on the mock orders `T1001` and `T1002`, then sends tool results back through the gateway. The sandbox explains its key requirement and reports tool-call names with links to gateway trace details.

## Deployment

For a native Python host, set the build command to `pip install -r requirements.txt` and the start command to `uvicorn app:app --host 0.0.0.0 --port $PORT`; the host builds and runs the service, so users need no Docker setup. For a Render Free deployment, use a persistent external PostgreSQL database by setting `TOMATO_DATABASE_URL` in the service's **Environment** settings. Render Free does not support persistent disks; SQLite fallback remains ephemeral there. Supabase URLs can be supplied as `TOMATO_DATABASE_URL` (recommended) or `SUPABASE_DATABASE_URL`. For least privilege, use a separate project or a restricted Tomato-only role/schema; never use an Aegis owner/service-role credential. With a pre-created restricted schema, set `TOMATO_DB_CREATE_SCHEMA=false`; the role needs `USAGE` and `CREATE` on that schema. Do not expose the database URL in chat, logs, or source control. For other hosts without PostgreSQL, set `TOMATO_DB_PATH` to a writable persistent-volume path. Configure `TOMATO_ADMIN_TOKEN` and provider secrets in the host's secret manager. Set `TOMATO_PUBLIC_DEMO_READ_ONLY=true` for the anonymous reviewer dashboard and `TOMATO_EVAL_HOOKS_ENABLED=true` only while the grading contract requires the public test hook. Use `/healthz` for health checks. `TOMATO_SINGLE_INSTANCE_FAST_PATH=true` enables process-local rolling RPM windows and budget reservations for a single instance/worker; it is unsafe for horizontal scaling, and in-flight reservations are lost if the process crashes before usage settlement. Settled usage and traces remain in Postgres. Disable the flag or add a shared Redis-backed limiter/reservation service before adding instances or workers. SQLite is single-instance storage; the trace queue and circuit breakers remain process-local. Do not mount or copy another project's `.env` into this project.

The included [Dockerfile](./Dockerfile) is optional for hosts that prefer container builds.

## Feature status

| Requirement | Status |
|---|---|
| OpenAI-style chat, SSE streaming, tools | Implemented; depends on provider compatibility |
| Team keys, `auto` policy routing, retries, breaker, chaos skip | Implemented; failover requires 2+ configured providers |
| Per-key RPM, team INR/token budgets, provider usage accounting | Implemented; optional single-instance fast path uses process-local rolling RPM and budget reservations; settled provider usage is persisted |
| Team-isolated vector cache with TTL/threshold | Uses OpenRouter's free dense embedding model when configured; `TOMATO_EMBEDDING_MODEL=disabled` selects local lexical vectors. Tools and streams bypass cache |
| PII redaction, blocked topics, JSON Schema repair attempt | Implemented |
| Prompt versioning/promotion and background cross-model evals | Implemented; seeded v1/v2 and refund-smoke dataset; eval model calls need 2+ configured providers |
| Async trace persistence and latency/spend dashboard | Implemented; SQLite and in-process queue/breaker are single-instance |
| Refund resolution agent and mock order tool | Implemented through the gateway |
| Emergency service controls | Admin-only gateway pause, irreversible bulk key deactivation, and key-issuance pause; typed confirmations |
| Public reviewer dashboard | Anonymous read-only view with no login prompt when `TOMATO_PUBLIC_DEMO_READ_ONLY=true`; admin mutations remain protected |
| Live public deployment | Requires a connected hosting account, provider secrets, and persistent storage |

### G2 load-test status

The latest local TCP test opened 50 SSE responses concurrently against one Uvicorn instance with temporary SQLite and `TOMATO_SINGLE_INSTANCE_FAST_PATH=true`. A local OpenAI-compatible provider stub delayed its first response chunk by 80 ms. All **50/50** requests returned HTTP 200; `X-Tomato-Gateway-Overhead-Ms` p50 was **0 ms** and p95 **15 ms**, meeting the <50 ms gateway-overhead target in this local stub configuration. This measures the gateway's reported pre-provider overhead, not total completion latency or a real provider.

The earlier Render/PostgreSQL run, before this process-local fast path, returned 50/50 HTTP 200 with overhead p50/p95 **20,365/24,203 ms**; a warm repeat returned 9/50 HTTP 200 and 41 provider-unavailable 503s, with successful overhead p50/p95 **6,077/7,725 ms**. The smaller live five-stream check returned 5/5 HTTP 200 but reported overhead p50/p95 **405/606 ms**. A warm single request measured route setup **0.24 ms**, gateway preflight **0.99 ms**, and **152.01 ms** unaccounted overhead while falling back from OpenRouter to Groq. The trace and timing breakdown identified the cause: a provider HTTP 429 incurred a 150 ms retry sleep before trying the fallback. The gateway now falls back immediately on 429; retries with backoff remain for 5xx and timeouts. Active keys are preloaded at startup to avoid a Postgres lookup on the first request after deploy. `/healthz` reports the fast-path state and successful responses include `Server-Timing` segments (`route_setup`, `gateway_pre`, `provider`, `gateway_post`, `other`).

Post-fix live smoke check: a one-token `model: "auto"` SSE request with `X-Tomato-Chaos: fail-provider=openrouter` returned HTTP 200 via Groq. Gateway overhead was **0.34 ms** (`provider` **594.81 ms**, total client time **984 ms**), confirming the forced-provider fallback path without spending more than one output token. This is a single-request check, not a concurrency benchmark. **G2 still requires a post-fix 50-stream live run with p95 below 50 ms; the local stub result is not live-provider proof.**

## Test logins and secrets

There are no committed default logins. Evaluators need no login when `TOMATO_PUBLIC_DEMO_READ_ONLY=true`; set `TOMATO_EVAL_HOOKS_ENABLED=true` to allow the demo-team/test hook. Administrative writes still require `TOMATO_ADMIN_TOKEN`, which remains server-side and is never embedded in or returned to browser code. Create team keys through the protected admin API or evaluation hook and keep one-time key reveals private. Never use keys from an unrelated project's environment as Tomato deployment credentials.

## AI usage log

AI assistance was used to implement and review the gateway, control-plane APIs, dashboard, deployment configuration, and documentation. No third-party service was given source code or credentials. Provider calls are made only by the running gateway using secrets supplied by its operator.

## Important limitations

When OpenRouter is configured, dense semantic embeddings default to `nvidia/nemotron-3.5-embed-1b:free`; set `TOMATO_EMBEDDING_MODEL=disabled` to use local lexical vectors, or set another model/URL/key. The free model is subject to provider availability and rate limits; paid embedding usage is not included in team budget accounting, so do not configure a paid embedding model without adding that metering. PII is scrubbed before embedding. When unavailable, the cache fails open to provider generation and logs only the failure type. Cache matching also enforces a high similarity threshold and exact identifier/negation matching to reduce incorrect reuse. The dashboard's emergency controls can pause new completions or deactivate all active keys; all mutations and sensitive reads require `TOMATO_ADMIN_TOKEN`. Anonymous views remain read-only when `TOMATO_PUBLIC_DEMO_READ_ONLY=true`; only the seeded refund prompt text is exposed for comparison. The admin token is never delivered to browser code. Circuit state and trace queue are process-local. SQLite is intended for a single instance; configure `TOMATO_DATABASE_URL` for durable Postgres state across Render Free deploys. Configure two independent provider credentials before claiming production failover.
