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
- `api_keys`: SHA-256 key digests, team ownership, label and per-key RPM. Plaintext is returned once at creation.
- `rate_hits`: rolling 60-second key request windows.
- `prompts` and `active_prompts`: immutable numbered prompt versions and active version pointer.
- `eval_datasets`: reusable named cases for comparisons.
- `eval_runs`: queued/completed/failed status with comparison result records.
- `semantic_cache`: team-scoped vector, redacted query text, cache identity, response, and creation timestamp.
- `traces`: route/provider, usage, estimated cost, latency, fallback/cache/error flags; no prompts or user content.

## Hot path and failure behavior

The synchronous hot path ends when the response is returned or its SSE stream is finished. Trace persistence is queued without waiting for database writes; a bounded queue drops traces rather than delaying customer requests and exposes a drop counter. Streaming traces are written after stream completion. Team usage is charged from provider-reported token counts; input estimates are used only for preflight budget checks.

Provider selection ranks configured providers by route policy. The gateway retries 429, 5xx, timeouts, and transport failures with short exponential backoff; a provider circuit opens after three failed attempts and permits one half-open probe after 15 seconds. The chaos header simulates a failed provider for the current request without changing global circuit state semantics. A deployment with fewer than two configured providers cannot provide provider failover.

## Safety and trade-offs

PII is redacted in textual message content before provider submission; stored traces contain request metadata only. Team-specific blocked topics are enforced before cache lookup/provider calls. Cache vectors are sparse local feature embeddings with a configurable similarity threshold, a near-exact text check, and a strict signature for model, sampling options, tools, and response format. Tools and streams are never cached. This favors avoiding incorrect reuse over high cache hit rates; it is not equivalent to a neural semantic embedding service. Promoted prompt templates are resolved and rendered in the gateway at request time.

The code is split by responsibility across configuration, storage, security, providers, cache, telemetry, gateway orchestration, control-plane APIs, prompt rendering, reference agent, and dashboard modules. SQLite WAL is the local/single-instance fallback. Set `TOMATO_DATABASE_URL` (or `SUPABASE_DATABASE_URL`) to use PostgreSQL; Tomato stores its tables in the isolated `tomato_ai` schema by default, keeping Aegis tables in other schemas untouched. Use a restricted database role with access only to the Tomato schema; do not deploy an Aegis owner/service-role credential. A managed Postgres database persists records across Render Free deployments, unlike its ephemeral local filesystem. The circuit breaker and trace queue remain process-local; horizontal scaling still needs a distributed breaker/rate limiter and durable external queue. At 10x traffic, DB connection/write contention and provider quotas are expected bottlenecks before CPU. Cost reporting uses provider token counts and configurable USD/INR conversion with provider price defaults; verify prices for the exact provider/model before financial reconciliation.
