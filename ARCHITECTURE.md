# Architecture

```mermaid
flowchart LR
    Client["Team client"] -->|Bearer team key| Gateway["FastAPI gateway"]
    Refund["Refund app / reference agent"] -->|team key + chat request| Gateway
    Gateway --> Auth["Authentication, policy, rate and budget checks"]
    Auth --> Cache["Team-scoped semantic cache"]
    Cache -->|miss| Routing["Provider selection, retries and circuit breaker"]
    Routing --> Provider["Configured model providers"]
    Provider --> Gateway
    Gateway -->|SSE or JSON response| Client
    Gateway -->|SSE or JSON response| Refund
    Gateway -.->|non-blocking enqueue| TraceQueue["Bounded in-process trace queue"]
    TraceQueue --> TraceStore["SQLite or PostgreSQL traces"]
    Refund -->|lookup_order tool| Orders["Persistent orders table"]
    Orders -->|WHERE team_id + order_id| Refund
    Admin["Platform admin"] --> Control["Admin control plane"]
    Public["Public reviewer (when enabled)"] --> PublicRead["Public reviewer APIs / read-only views"]
    Control --> Store["Tomato data store"]
    PublicRead --> Store
    Gateway --> Store
    Eval["Evaluation API"] --> EvalWorker["In-process evaluation task"]
    EvalWorker --> Provider
    EvalWorker --> Store
```

## Data model

The `orders` table is scoped by `team_id` and has a unique `(team_id, order_id)` key. Teams import real order exports through the control-plane API; the refund reference agent validates the caller's API key and queries only that team's records. No synthetic order rows are seeded.

- `teams`: route policy, RPM, INR/token ceilings and cumulative usage, blocked topics, cache controls, and optional A/B candidate/weight.
- `api_keys`: SHA-256 key digests, team ownership, label, active/deactivated state and per-key RPM. Plaintext is returned once at creation.
- `system_settings`: durable gateway enabled/paused state and key-issuance pause. Environment-level `TOMATO_GATEWAY_ENABLED=false` always overrides gateway state.
- `rate_hits`: rolling 60-second key request windows in database-backed mode; the opt-in single-instance fast path keeps windows in process memory.
- `prompts` and `active_prompts`: immutable numbered prompt versions and active version pointer.
- `eval_datasets`: reusable named cases for comparisons.
- `eval_runs`: queued/completed/failed status with comparison result records.
- `semantic_cache`: team-scoped vector, redacted query text, cache identity, response, and creation timestamp.
- `traces`: route/provider, usage, estimated cost, latency, fallback/cache/error flags, and A/B arm; no prompts or user content.
- `shadow_traces`: primary/candidate provider, in-memory response similarity score, latency, token usage, cost, and error; response text is never persisted.
- `audit_events`: actor class, action, resource type/id, allowlisted metadata, and timestamp; no credentials, prompt templates, request payloads, or raw error strings.

Team names are unique under `lower(trim(name))`. Startup upgrades preserve team IDs and all foreign references: when older deployments contain same-named teams, the first keeps its name and later records receive a `(team <id>)` suffix before the unique index is installed. The evaluation hook makes a fresh randomly named team on every call by contract.

## Request lifecycle

```mermaid
flowchart TD
    Start["OpenAI-compatible request"] --> Auth["Authenticate active team API key"]
    Auth -->|invalid| RejectAuth["401 response"]
    Auth -->|valid| Policy["Validate request, enforce team topic policy, per-key RPM and team budget preflight"]
    Policy -->|rejected| RejectPolicy["4xx / 429 response"]
    Policy --> Redact["Redact PII in message text"]
    Redact --> Cache{"Eligible cache lookup"}
    Cache -->|hit| Cached["Return cached response"]
    Cache -->|miss or bypass| Select["Select provider using team route policy"]
    Select --> Attempt["Call provider"]
    Attempt --> Outcome{"Provider result"}
    Outcome -->|retryable failure| Retry["Retry same provider with bounded backoff"]
    Retry --> Attempt
    Outcome -->|429, exhausted, or circuit open on auto route| Fallback["Try next eligible provider"]
    Fallback --> Attempt
    Outcome -->|success| Stream["Return JSON or stream SSE to caller"]
    Outcome -->|no eligible provider / pinned model failure| Error["Return explicit provider error"]
    Cached --> Trace["Enqueue request metadata asynchronously"]
    Stream --> Trace
    Error --> Trace
    Trace --> Queue["Bounded in-process trace queue"]
    Queue --> Persist["Persist trace metadata to SQLite / PostgreSQL"]
```

Authentication and preflight checks happen before provider work. Team topic policy is checked before cache lookup. Cache-ineligible requests (including streaming and tool requests) bypass the cache. PII scrubbing is applied to message text before provider submission. For `model: auto`, eligible providers are ranked using the team's route policy; retryable 5xx, timeout, and transport failures receive bounded retries, while HTTP 429 advances to the next eligible provider. An explicitly selected configured model remains pinned to its provider and does not silently fail over. The gateway returns the response (including SSE stream completion) without waiting for trace persistence.

## Operational failure behavior

- **PostgreSQL unavailable or pool exhausted:** database-backed operations cannot complete their reads/writes; the gateway does not bypass authentication, team isolation, or budget checks to serve a request. A pool acquisition timeout is mapped to HTTP 503 with `Retry-After: 2`. SQLite is the local/single-instance alternative, not a transparent fallback when a configured PostgreSQL database fails.
- **Trace queue full:** enqueue is non-blocking. The new trace is dropped, the process-local drop counter increments, and the customer response is not delayed. The queue is in memory, not a durable broker.
- **Trace persistence fails:** trace writes run in the background against the configured database. They are not synchronously retried on the request path; a database write failure can interrupt the in-process trace worker. Monitor queue drops and trace persistence/worker health rather than treating missing traces as proof that no request occurred.
- **Provider rate limit or outage:** for automatic routing, HTTP 429 advances to the next eligible provider; retryable 5xx, timeouts, and transport errors receive bounded retries, then routing can continue to another eligible provider. If no candidate remains, the request fails explicitly. A caller-pinned model does not silently switch providers. Failover requires at least two configured providers.
- **Process restart:** the trace queue, circuit-breaker state, shadow tasks, and evaluation tasks are process-local. Pending queued traces and in-flight background work can be lost; graceful shutdown waits up to two seconds for the trace queue before cancelling its worker. Persisted database rows remain. In single-instance fast-path mode, in-memory RPM windows and budget reservations reset on restart; use shared state before running multiple workers or instances.

## Hot path and timing

The synchronous hot path ends when the response is returned or its SSE stream is finished. Trace persistence is queued without waiting for database writes; a bounded queue drops traces rather than delaying customer requests and exposes a drop counter. Streaming traces are written after stream completion. Team usage is charged from provider-reported token counts; input estimates are used only for preflight budget checks. Successful responses include `X-Tomato-Gateway-Overhead-Ms`, measured from route entry to upstream response headers minus time spent awaiting provider calls, for provider-excluded latency benchmarks. `Server-Timing` splits this into `route_setup`, `gateway_pre`, `provider`, `gateway_post`, and `other` durations. In single-instance fast-path mode, active API-key/team records are preloaded at startup so the first request after a deploy does not query Postgres.

For `model: auto`, provider selection ranks eligible configured providers by team route policy. The gateway retries 5xx, timeouts, and transport failures with short exponential backoff; HTTP 429 immediately falls through to the next eligible provider. When a provider is exhausted or its circuit is open, automatic routing continues to the next eligible candidate. Explicit configured model IDs are pinned to their configured provider and do not silently fall back to another model/provider; failure is returned clearly. Unsupported explicit IDs return `unsupported_model`. Trace presentation distinguishes pre-selection rejection from missing provider metadata after selection. A provider circuit opens after three failures and permits one half-open probe after 15 seconds. The chaos header skips the named provider for that request without changing global circuit state. Configured provider HTTP clients are pooled per provider and closed on app shutdown. A deployment with fewer than two configured providers cannot provide provider failover.

## Security boundaries

- **Public access (`TOMATO_PUBLIC_APP_ACCESS=true`):** anonymous visitors can use the public reviewer experience, create their own team and initial key, create/manage prompt and evaluation resources exposed by the public app, and read the public operational views. Publicly readable operational information includes traces and aggregate usage, provider names/health, audit events, diagnostics, and MCP analytics. Treat these views as deployment information, even though secrets and request bodies are excluded. Public prompt templates and evaluation datasets/results are application data, not private admin secrets.
- **Team API key:** a valid active key authenticates to one team. Team settings, additional key management, order imports/lookups, and team-scoped operations are constrained to that key's team. A key for team A cannot read team B's orders or manage team B. Keys are stored as SHA-256 digests; plaintext is returned only when a key is created and cannot later be retrieved.
- **Platform admin token:** global emergency controls, provider credential/configuration changes, global key deactivation and issuance controls, and other platform-wide security-sensitive operations require the admin token. The token and provider credentials remain server-side and are never embedded in dashboard JavaScript or returned to public clients. With public access disabled, protected control-plane operations require admin authentication.
- **Persisted data:** the database stores team and key metadata, hashed API keys, imported team-scoped order records, prompt templates/versions, evaluation datasets and results, redacted cache query text and cached responses, request trace metadata, shadow-comparison metrics, and allowlisted audit metadata. Trace rows contain routing/provider, usage, cost, latency, cache/fallback/error flags and related metadata—not prompts or user message bodies. Shadow response text is compared in memory and is not persisted.
- **Redaction and limits:** message text is scrubbed for supported Indian PAN, Aadhaar, phone, and email patterns before provider submission; cache query text uses the redacted request. This is targeted pattern-based redaction, not a guarantee that every sensitive value in every field or attachment is detected. Audit metadata is allowlisted and excludes credentials, request payloads, prompt templates, and raw error strings. Diagnostics omit credentials, prompts, request/response bodies, raw error text, trace IDs, exact timestamps, team/key inventory counts, and schema details.

## Safety and trade-offs

PII is redacted in textual message content before provider submission, including Devanagari-digit Indian phone/Aadhaar patterns and Unicode email local parts; stored traces contain request metadata only. Team-specific blocked topics are enforced before cache lookup/provider calls. Cache vectors use OpenRouter's free dense embedding model by default when OpenRouter is configured; `TOMATO_EMBEDDING_MODEL=disabled` selects sparse local lexical vectors. Dense embeddings add an external lookup and are subject to provider availability/rate limits. Both paths use team isolation, strict request-option signatures, a configurable high similarity threshold, and exact matching of order-like identifiers and negations; tool and streaming requests bypass cache. Embedding failures become cache misses, never a successful-looking answer fallback. Promoted prompt templates are resolved and rendered in the gateway at request time.

A/B assignment hashes the team's numeric id plus the caller's `user` value, or API-key id when absent; raw identifiers are not stored. A/B arms have separate semantic-cache signatures and are included in trace records. Shadowing is disabled by default, sampled at no more than 10%, restricted to redacted non-streaming requests without tools or structured output, limited to 128 completion tokens and two concurrent calls per process, and charged against team budget. Shadow output is compared in memory and discarded. Both shadow and MCP reporting are separate from the gateway response path; MCP exposes read-only spend and usage summaries and follows `TOMATO_PUBLIC_APP_ACCESS` authorization.

With `TOMATO_PUBLIC_APP_ACCESS=true`, anonymous visitors can use the public reviewer experience and read-only operational views, including provider health, audit log, diagnostics export, traces, and MCP analytics. Team/key mutations, budget/routing changes, prompt/dataset/evaluation administration, provider credential changes, gateway pause, bulk key deactivation, and key-issuance controls remain admin-authenticated. Admin sign-in is hidden entirely in public mode. With the flag false, the dashboard presents the admin-token sign-in flow and protected operations require authentication. With the flag false, the static dashboard loads into an admin-token sign-in gate while all control-plane operations require validation. The legacy `TOMATO_PUBLIC_DEMO_READ_ONLY` setting is accepted only when the new setting is absent. The deployment token is never embedded in the page or used to grant anonymous access to global controls; the public URL does not identify an owner. Emergency controls can pause new gateway completions or deactivate all active keys with typed confirmation. Bulk deactivation also pauses issuance, including the optional public evaluation hook. Re-enabling issuance requires an authenticated admin; previously deactivated keys remain inactive. A paused gateway returns 503 for new completions. `TOMATO_GATEWAY_ENABLED=false` is an environment-level shutdown override.

The code is split by responsibility across configuration, storage, security, providers, cache, telemetry, gateway orchestration, control-plane APIs, prompt rendering, reference agent, and dashboard modules. The dashboard includes a desktop-collapsible, session-persistent sidebar with the Usage Guide in navigation and Search retained in the top bar. Provider health is refreshed on public dashboard load and its last successful result is cached locally for up to 24 hours. The dashboard is a direct-loadable client-side SPA (`/`, `/traces`, `/prompts`, `/sandbox`, `/teams`, `/providers`, `/mcp`, `/audit`) with a persistent responsive shell; the active view, theme, analytics interval, and view-specific tables are managed independently from the APIs. SQLite WAL is the local/single-instance fallback. Set `TOMATO_DATABASE_URL` (or `SUPABASE_DATABASE_URL`) to use PostgreSQL; Tomato stores its tables in the isolated `tomato_ai` schema by default, separating them from unrelated application tables. PostgreSQL uses a bounded, reusable connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 8) with a bounded wait queue (`TOMATO_DB_POOL_MAX_WAITING`, default twice the pool size), a configurable acquisition timeout (`TOMATO_DB_POOL_TIMEOUT_SECONDS`, default 10 seconds), and the `tomato-ai` PostgreSQL application name for connection-level diagnostics. The default pool cap leaves capacity for Supabase/PostgREST and other clients under the Supabase Session Pooler client limit; tune it only after checking the project-wide pooler allocation. Requests that cannot acquire a connection within the configured timeout receive HTTP 503 with `Retry-After: 2` rather than an unhandled pool-timeout error. With `TOMATO_SINGLE_INSTANCE_FAST_PATH=true`, team-key auth, gateway status, RPM windows, and budget reservations are served from process memory to keep the stream preflight fast; provider-reported usage is persisted after completion. This mode is single-instance/single-worker only: a process restart resets rate windows and may discard in-flight reservations, while multiple instances would enforce independent limits. Do not enable it for horizontal scaling or multi-worker deployment; use a shared Redis limiter and reservation ledger first. Use a restricted database role with access only to the Tomato schema; avoid unrestricted owner/service-role credentials. A managed Postgres database persists settled records across Render Free deployments, unlike its ephemeral local filesystem. The circuit breaker and trace queue remain process-local; horizontal scaling still needs a distributed breaker/rate limiter and durable external queue. At 10x traffic, provider quotas and shared-state throughput are expected bottlenecks before CPU. Cost reporting prefers OpenRouter's response-reported `usage.cost` (USD) and converts it to INR. Other providers use configured provider-level per-million-token prices and remain estimates unless the provider supplies an authoritative cost field. The dashboard displays additional precision for sub-paise values rather than rounding them to zero. Model discovery refreshes configured provider `/models` catalogues every 15 minutes and is capped at 40 choices; OpenRouter entries must report zero prompt and completion pricing, while Groq entries are limited to IDs exposed by the account. Discovery does not guarantee quota or live inference access. The exact upstream model returned by the provider is stored in the trace route and returned in `X-Tomato-Model` for non-streaming completions; streaming responses report the actual model in persisted trace metadata when supplied by the provider.


## Operational intelligence and audit

Provider health probes perform a bounded authenticated GET to each configured provider’s `/models` endpoint and report probe status, latency, and current process-local circuit state. The same response includes 24-hour persisted per-provider request count, errors, fallback count, error rate, and average end-to-end trace latency. A provider returning HTTP 429 is classified as degraded, not unhealthy, because rate limiting is not proof of an outage.

Administrative changes are written to `audit_events` in the same transaction as the corresponding team, key, prompt, dataset, or evaluation mutation where possible. Gateway state and key-issuance controls are logged immediately after their state update. MCP tool execution logs the tool name, selected time window, actor class, and success outcome only. Audit reads and diagnostics exports are read-only and available to anonymous visitors when public application access is enabled. Team creation is self-service in public mode; follow-up mutations are scoped to an active API key belonging to that team. The admin auth response does not emit a Basic challenge, avoiding browser-native sign-in prompts. The diagnostics JSON includes service status, configured provider names, 24-hour request/error/error-rate/average-latency/spend/fallback aggregates, queue-drop count, and recent error summaries limited to provider, generic category, and latency. It excludes API keys, provider credentials, prompts, request/response bodies, raw error text, trace identifiers, exact timestamps, team/key inventory counts, and database schema details. Aggregate usage and provider names are still operational information, so the export is sanitized, not a guarantee of zero sensitive operational context. The refund agent's `lookup_order` tool queries the persistent `orders` table using both the authenticated `team_id` and the supplied order ID. Teams import real order records through the control-plane API; the agent cannot read another team's records. No sample order rows are seeded, and a missing record produces an explicit not-found result rather than invented order facts. Team creation is public when public app access is enabled; team mutation and API-key management require a team-scoped API key or platform admin token. Platform-wide emergency actions and credential management remain admin-only.

## Testing and verification

The repository does not contain a dedicated pytest suite or a current GitHub Actions workflow. Do not interpret historical benchmark results as evidence of current CI coverage. The available local checks are:

```bash
python -m compileall -q app.py tomato_ai scripts
node --check tomato_ai/static/dashboard.js
```

The G2 SSE load benchmark is the existing local harness in `scripts/live_sse_benchmark.py`; it uses `scripts/mock_openai_provider.py` and can be run with the setup commands documented in the README's **G2 app-only load test** section. It measures gateway overhead separately from total client latency and does not exercise live provider availability or production database behavior. Run these checks explicitly in the target environment; this documentation update does not claim they were executed.
