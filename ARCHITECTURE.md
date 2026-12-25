# Architecture

```text
Team client / refund agent
          |
          | Bearer team key, OpenAI chat-completions
          v
 FastAPI gateway (request validation, PII scrub, topic policy,
 per-key RPM + team budget, A/B routing, retries/circuit breaker)
    |                  |                      |                    |
    | cache lookup     | selected provider    | sampled shadow     | async trace
    v                  v                      v                    v
 SQLite / Postgres  pooled provider       bounded background   bounded async trace
 team-scoped cache  HTTP clients          candidate calls      queue
                         |                      |                    |
                         +----------------------+--------------------+
                                                v
                                    SQLite or Postgres store
                                                |
                                    admin metrics/dashboard

 Admin control plane -> teams/keys, route policy, budgets, A/B experiments, prompt versions
 Eval API -> background task -> prompt x model runs -> result store
 Refund app -> gateway -> lookup_order tool -> configured order-management REST API -> gateway
Provider health -> bounded /models probes + 24h trace aggregates -> Providers view
Read-only audit/diagnostics APIs -> public dashboard when public access is enabled
 Admin MCP endpoint -> read-only spend and platform-summary tools -> audit event
```

## Data model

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

## Hot path and failure behavior

The synchronous hot path ends when the response is returned or its SSE stream is finished. Trace persistence is queued without waiting for database writes; a bounded queue drops traces rather than delaying customer requests and exposes a drop counter. Streaming traces are written after stream completion. Team usage is charged from provider-reported token counts; input estimates are used only for preflight budget checks. Successful responses include `X-Tomato-Gateway-Overhead-Ms`, measured from route entry to upstream response headers minus time spent awaiting provider calls, for provider-excluded latency benchmarks. `Server-Timing` splits this into `route_setup`, `gateway_pre`, `provider`, `gateway_post`, and `other` durations. In single-instance fast-path mode, active API-key/team records are preloaded at startup so the first request after a deploy does not query Postgres.

For `model: auto`, provider selection ranks eligible configured providers by team route policy. The gateway retries 5xx, timeouts, and transport failures with short exponential backoff; HTTP 429 immediately falls through to the next eligible provider. When a provider is exhausted or its circuit is open, automatic routing continues to the next eligible candidate. Explicit configured model IDs are pinned to their configured provider and do not silently fall back to another model/provider; failure is returned clearly. Unsupported explicit IDs return `unsupported_model`. Trace presentation distinguishes pre-selection rejection from missing provider metadata after selection. A provider circuit opens after three failures and permits one half-open probe after 15 seconds. The chaos header skips the named provider for that request without changing global circuit state. Configured provider HTTP clients are pooled per provider and closed on app shutdown. A deployment with fewer than two configured providers cannot provide provider failover.

## Safety and trade-offs

PII is redacted in textual message content before provider submission, including Devanagari-digit Indian phone/Aadhaar patterns and Unicode email local parts; stored traces contain request metadata only. Team-specific blocked topics are enforced before cache lookup/provider calls. Cache vectors use OpenRouter's free dense embedding model by default when OpenRouter is configured; `TOMATO_EMBEDDING_MODEL=disabled` selects sparse local lexical vectors. Dense embeddings add an external lookup and are subject to provider availability/rate limits. Both paths use team isolation, strict request-option signatures, a configurable high similarity threshold, and exact matching of order-like identifiers and negations; tool and streaming requests bypass cache. Embedding failures become cache misses, never a successful-looking answer fallback. Promoted prompt templates are resolved and rendered in the gateway at request time.

A/B assignment hashes the team's numeric id plus the caller's `user` value, or API-key id when absent; raw identifiers are not stored. A/B arms have separate semantic-cache signatures and are included in trace records. Shadowing is disabled by default, sampled at no more than 10%, restricted to redacted non-streaming requests without tools or structured output, limited to 128 completion tokens and two concurrent calls per process, and charged against team budget. Shadow output is compared in memory and discarded. Both shadow and MCP reporting are separate from the gateway response path; MCP exposes read-only spend and usage summaries and follows `TOMATO_PUBLIC_APP_ACCESS` authorization.

With `TOMATO_PUBLIC_APP_ACCESS=true`, anonymous visitors can use the public reviewer experience and read-only operational views, including provider health, audit log, diagnostics export, traces, and MCP analytics. Team/key mutations, budget/routing changes, prompt/dataset/evaluation administration, provider credential changes, gateway pause, bulk key deactivation, and key-issuance controls remain admin-authenticated. Admin sign-in is hidden entirely in public mode. With the flag false, the dashboard presents the admin-token sign-in flow and protected operations require authentication. With the flag false, the static dashboard loads into an admin-token sign-in gate while all control-plane operations require validation. The legacy `TOMATO_PUBLIC_DEMO_READ_ONLY` setting is accepted only when the new setting is absent. The deployment token is never embedded in the page or used to grant anonymous access to global controls; the public URL does not identify an owner. Emergency controls can pause new gateway completions or deactivate all active keys with typed confirmation. Bulk deactivation also pauses issuance, including the optional public evaluation hook. Re-enabling issuance requires an authenticated admin; previously deactivated keys remain inactive. A paused gateway returns 503 for new completions. `TOMATO_GATEWAY_ENABLED=false` is an environment-level shutdown override.

The code is split by responsibility across configuration, storage, security, providers, cache, telemetry, gateway orchestration, control-plane APIs, prompt rendering, reference agent, and dashboard modules. The dashboard is a direct-loadable client-side SPA (`/`, `/traces`, `/prompts`, `/sandbox`, `/teams`, `/providers`, `/mcp`, `/audit`) with a persistent responsive shell; the active view, theme, analytics interval, and view-specific tables are managed independently from the APIs. SQLite WAL is the local/single-instance fallback. Set `TOMATO_DATABASE_URL` (or `SUPABASE_DATABASE_URL`) to use PostgreSQL; Tomato stores its tables in the isolated `tomato_ai` schema by default, separating them from unrelated application tables. PostgreSQL uses a bounded, reusable connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 8) with a bounded wait queue (`TOMATO_DB_POOL_MAX_WAITING`, default twice the pool size), a configurable acquisition timeout (`TOMATO_DB_POOL_TIMEOUT_SECONDS`, default 10 seconds), and the `tomato-ai` PostgreSQL application name for connection-level diagnostics. The default pool cap leaves capacity for Supabase/PostgREST and other clients under the Supabase Session Pooler client limit; tune it only after checking the project-wide pooler allocation. Requests that cannot acquire a connection within the configured timeout receive HTTP 503 with `Retry-After: 2` rather than an unhandled pool-timeout error. With `TOMATO_SINGLE_INSTANCE_FAST_PATH=true`, team-key auth, gateway status, RPM windows, and budget reservations are served from process memory to keep the stream preflight fast; provider-reported usage is persisted after completion. This mode is single-instance/single-worker only: a process restart resets rate windows and may discard in-flight reservations, while multiple instances would enforce independent limits. Do not enable it for horizontal scaling or multi-worker deployment; use a shared Redis limiter and reservation ledger first. Use a restricted database role with access only to the Tomato schema; avoid unrestricted owner/service-role credentials. A managed Postgres database persists settled records across Render Free deployments, unlike its ephemeral local filesystem. The circuit breaker and trace queue remain process-local; horizontal scaling still needs a distributed breaker/rate limiter and durable external queue. At 10x traffic, provider quotas and shared-state throughput are expected bottlenecks before CPU. Cost reporting uses provider token counts and configurable USD/INR conversion with provider price defaults; verify prices for the exact provider/model before financial reconciliation.


## Operational intelligence and audit

Provider health probes perform a bounded authenticated GET to each configured provider’s `/models` endpoint and report probe status, latency, and current process-local circuit state. The same response includes 24-hour persisted per-provider request count, errors, fallback count, error rate, and average end-to-end trace latency. A provider returning HTTP 429 is classified as degraded, not unhealthy, because rate limiting is not proof of an outage.

Administrative changes are written to `audit_events` in the same transaction as the corresponding team, key, prompt, dataset, or evaluation mutation where possible. Gateway state and key-issuance controls are logged immediately after their state update. MCP tool execution logs the tool name, selected time window, actor class, and success outcome only. Audit reads and diagnostics exports are read-only and available to anonymous visitors when public application access is enabled. Team creation is self-service in public mode; follow-up mutations are scoped to an active API key belonging to that team. The admin auth response does not emit a Basic challenge, avoiding browser-native sign-in prompts. The diagnostics JSON includes service status, configured provider names, 24-hour request/error/error-rate/average-latency/spend/fallback aggregates, queue-drop count, and recent error summaries limited to provider, generic category, and latency. It excludes API keys, provider credentials, prompts, request/response bodies, raw error text, trace identifiers, exact timestamps, team/key inventory counts, and database schema details. Aggregate usage and provider names are still operational information, so the export is sanitized, not a guarantee of zero sensitive operational context. The refund agent's `lookup_order` tool calls the configured HTTPS order-management endpoint at `/orders/{order_id}` using an optional bearer token. It does not contain mock order records. When no order connector is configured, it returns an explicit integration-not-configured result and the assistant must not invent order details. Team creation is public when public app access is enabled; team mutation and API-key management require a team-scoped API key or platform admin token. Platform-wide emergency actions and credential management remain admin-only.
