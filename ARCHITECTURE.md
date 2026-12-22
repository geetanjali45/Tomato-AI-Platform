# Architecture

```text
Team client / refund agent
          |
          | Bearer team key, OpenAI chat-completions
          v
 FastAPI gateway (request validation, PII scrub, topic policy,
 per-key RPM + team budget, routing, retries/circuit breaker)
    |                 |                         |
    | cache lookup    | selected provider       | non-blocking enqueue
    v                 v                         v
 SQLite / Postgres OpenAI-compatible        bounded async trace queue
 team-scoped cache provider APIs                    |
          |                                          v
          +------------------------------ SQLite or Postgres store
                                                    |
                                         admin metrics/dashboard

 Admin control plane -> teams/keys, route policy, budgets, prompt versions
 Eval API -> background task -> prompt x model runs -> result store
 Refund app -> gateway -> lookup_order tool -> mock orders -> gateway
```

## Data model

- `teams`: route policy, RPM, INR/token ceilings and cumulative usage, blocked topics, cache controls.
- `api_keys`: SHA-256 key digests, team ownership, label, active/deactivated state and per-key RPM. Plaintext is returned once at creation.
- `system_settings`: durable gateway enabled/paused state and key-issuance pause. Environment-level `TOMATO_GATEWAY_ENABLED=false` always overrides gateway state.
- `rate_hits`: rolling 60-second key request windows in database-backed mode; the opt-in single-instance fast path keeps windows in process memory.
- `prompts` and `active_prompts`: immutable numbered prompt versions and active version pointer.
- `eval_datasets`: reusable named cases for comparisons.
- `eval_runs`: queued/completed/failed status with comparison result records.
- `semantic_cache`: team-scoped vector, redacted query text, cache identity, response, and creation timestamp.
- `traces`: route/provider, usage, estimated cost, latency, fallback/cache/error flags; no prompts or user content.

## Hot path and failure behavior

The synchronous hot path ends when the response is returned or its SSE stream is finished. Trace persistence is queued without waiting for database writes; a bounded queue drops traces rather than delaying customer requests and exposes a drop counter. Streaming traces are written after stream completion. Team usage is charged from provider-reported token counts; input estimates are used only for preflight budget checks. Successful responses include `X-Tomato-Gateway-Overhead-Ms`, measured from route entry to upstream response headers minus time spent awaiting provider calls, for provider-excluded latency benchmarks. `Server-Timing` splits this into `route_setup`, `gateway_pre`, `provider`, `gateway_post`, and `other` durations. In single-instance fast-path mode, active API-key/team records are preloaded at startup so the first request after a deploy does not query Postgres.

Provider selection ranks configured providers by route policy. The gateway retries 429, 5xx, timeouts, and transport failures with short exponential backoff; a provider circuit opens after three failed attempts and permits one half-open probe after 15 seconds. The chaos header simulates a failed provider for the current request without changing global circuit state semantics. A deployment with fewer than two configured providers cannot provide provider failover.

## Safety and trade-offs

PII is redacted in textual message content before provider submission; stored traces contain request metadata only. Team-specific blocked topics are enforced before cache lookup/provider calls. Cache vectors use OpenRouter's free dense embedding model by default when OpenRouter is configured; `TOMATO_EMBEDDING_MODEL=disabled` selects sparse local lexical vectors. Dense embeddings add an external lookup and are subject to provider availability/rate limits. Both paths use team isolation, strict request-option signatures, a configurable high similarity threshold, and exact matching of order-like identifiers and negations; tool and streaming requests bypass cache. Embedding failures become cache misses, never a successful-looking answer fallback. Promoted prompt templates are resolved and rendered in the gateway at request time.

Admin mutations, provider health probes, prompt contents, datasets, eval runs, and key management always require `TOMATO_ADMIN_TOKEN`. `TOMATO_PUBLIC_DEMO_READ_ONLY=true` gives anonymous visitors the dashboard plus aggregate metrics, team summaries, trace metadata, configured provider names, and prompt-version metadata; it never exposes key material or prompt templates. An unobtrusive Admin sign-in accepts the token without embedding it in the page, keeps it in memory only, and unlocks the existing management UI for that browser session. Emergency controls can pause new gateway completions or deactivate all active keys with typed confirmation. Bulk deactivation also pauses issuance, including the optional public evaluation hook. Re-enabling issuance requires an authenticated admin; previously deactivated keys remain inactive. A paused gateway returns 503 for new completions. `TOMATO_GATEWAY_ENABLED=false` is an environment-level shutdown override.

The code is split by responsibility across configuration, storage, security, providers, cache, telemetry, gateway orchestration, control-plane APIs, prompt rendering, reference agent, and dashboard modules. SQLite WAL is the local/single-instance fallback. Set `TOMATO_DATABASE_URL` (or `SUPABASE_DATABASE_URL`) to use PostgreSQL; Tomato stores its tables in the isolated `tomato_ai` schema by default, keeping Aegis tables in other schemas untouched. PostgreSQL uses a bounded, reusable connection pool (`TOMATO_DB_POOL_MAX_SIZE`, default 20). With `TOMATO_SINGLE_INSTANCE_FAST_PATH=true`, team-key auth, gateway status, RPM windows, and budget reservations are served from process memory to keep the stream preflight fast; provider-reported usage is persisted after completion. This mode is single-instance/single-worker only: a process restart resets rate windows and may discard in-flight reservations, while multiple instances would enforce independent limits. Do not enable it for horizontal scaling or multi-worker deployment; use a shared Redis limiter and reservation ledger first. Use a restricted database role with access only to the Tomato schema; do not deploy an Aegis owner/service-role credential. A managed Postgres database persists settled records across Render Free deployments, unlike its ephemeral local filesystem. The circuit breaker and trace queue remain process-local; horizontal scaling still needs a distributed breaker/rate limiter and durable external queue. At 10x traffic, provider quotas and shared-state throughput are expected bottlenecks before CPU. Cost reporting uses provider token counts and configurable USD/INR conversion with provider price defaults; verify prices for the exact provider/model before financial reconciliation.
