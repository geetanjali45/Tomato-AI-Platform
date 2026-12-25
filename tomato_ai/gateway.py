import asyncio
import json
import time
import uuid
from typing import Any, Dict, Optional, Tuple

import httpx
from fastapi.responses import JSONResponse, StreamingResponse

from .cache import cache_embedding, find_cache, save_cache
from .config import MAX_RETRIES, PROVIDERS, SINGLE_INSTANCE_FAST_PATH
from .experiments import schedule_shadow, select_ab_arm, should_shadow
from .providers import (
    call_provider, close_provider_client, circuit_allows, circuit_result, estimate_tokens,
    provider_cost, provider_model, ranked_providers, reserve_budget, settle_budget,
)
from .security import (
    blocked_topic, check_rate_limit, json_output_schema, openai_error,
    request_signature, scrub_payload, user_query_text,
)
from .telemetry import enqueue_trace
from .security import utc_now
from .storage import run_write


def gateway_timing_headers(
    started: float,
    gateway_started: float,
    provider_elapsed: float,
    first_provider_started: Optional[float],
    provider_ready_at: Optional[float],
) -> Dict[str, str]:
    overhead_ms = max(0.0, (time.perf_counter() - started - provider_elapsed) * 1000)
    remaining_ms = overhead_ms
    route_setup_ms = min(remaining_ms, max(0.0, (gateway_started - started) * 1000))
    remaining_ms -= route_setup_ms
    gateway_pre_ms = min(
        remaining_ms,
        max(0.0, (first_provider_started - gateway_started) * 1000)
        if first_provider_started is not None
        else 0.0,
    )
    remaining_ms -= gateway_pre_ms
    gateway_post_ms = min(
        remaining_ms,
        max(0.0, (time.perf_counter() - provider_ready_at) * 1000)
        if provider_ready_at is not None
        else 0.0,
    )
    remaining_ms -= gateway_post_ms
    return {
        "X-Tomato-Gateway-Overhead-Ms": f"{overhead_ms:.2f}",
        "Server-Timing": (
            f"route_setup;dur={route_setup_ms:.2f}, "
            f"gateway_pre;dur={gateway_pre_ms:.2f}, "
            f"provider;dur={provider_elapsed * 1000:.2f}, "
            f"gateway_post;dur={gateway_post_ms:.2f}, "
            f"other;dur={remaining_ms:.2f}"
        ),
    }


async def repair_json_output(
    provider: str, payload: Dict[str, Any], response_data: Dict[str, Any], schema: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]], float]:
    try:
        from jsonschema import ValidationError, validate
    except ImportError:
        return response_data, {"message": "JSON Schema validation unavailable; install jsonschema."}, 0.0
    try:
        content = response_data["choices"][0]["message"].get("content") or ""
        validate(instance=json.loads(content), schema=schema)
        return response_data, None, 0.0
    except (ValueError, KeyError, TypeError, ValidationError) as first_error:
        repair_payload = json.loads(json.dumps(payload))
        repair_payload["messages"].append(response_data["choices"][0]["message"])
        repair_payload["messages"].append(
            {
                "role": "user",
                "content": "Repair your previous response. Return only JSON that validates against the requested JSON schema. "
                + str(first_error)[:300],
            }
        )
        repair_started = time.perf_counter()
        try:
            response, client = await call_provider(provider, repair_payload)
        except httpx.HTTPError as error:
            return response_data, {
                "message": "Schema repair provider request failed (" + type(error).__name__ + ")."
            }, time.perf_counter() - repair_started
        repair_elapsed = time.perf_counter() - repair_started
        try:
            if response.status_code >= 400:
                return response_data, {"message": "Schema repair attempt failed."}, repair_elapsed
            repaired = response.json()
            original_usage = response_data.get("usage") or {}
            repair_usage = repaired.get("usage") or {}
            prompt_tokens = int(original_usage.get("prompt_tokens", 0) or 0) + int(
                repair_usage.get("prompt_tokens", 0) or 0
            )
            completion_tokens = int(original_usage.get("completion_tokens", 0) or 0) + int(
                repair_usage.get("completion_tokens", 0) or 0
            )
            total_tokens = int(original_usage.get("total_tokens", 0) or 0) + int(
                repair_usage.get("total_tokens", 0) or 0
            )
            combined_usage = {
                **repair_usage,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens or prompt_tokens + completion_tokens,
            }
            try:
                content = repaired["choices"][0]["message"].get("content") or ""
                validate(instance=json.loads(content), schema=schema)
            except (ValueError, KeyError, TypeError, ValidationError) as error:
                failed_response = dict(response_data)
                failed_response["usage"] = combined_usage
                return failed_response, {
                    "message": "Output did not satisfy the requested JSON schema: " + str(error)[:200]
                }, repair_elapsed
            repaired["usage"] = combined_usage
            return repaired, None, repair_elapsed
        except (ValueError, KeyError, TypeError) as error:
            return response_data, {
                "message": "Output did not satisfy the requested JSON schema: " + str(error)[:200]
            }, repair_elapsed
        finally:
            await response.aclose()
            await close_provider_client(client)


async def trace_rejection(
    trace_id: str, team_id: int, route: str, started: float, error: str
):
    await enqueue_trace({
        "id": trace_id, "team_id": team_id, "route": route, "provider": None,
        "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
        "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": False,
        "fallback": False, "error": error, "created_at": utc_now(),
    })


async def gateway_completion(
    payload: Dict[str, Any], team: Dict[str, Any], key_id: int, chaos: str = "",
    request_started: Optional[float] = None,
):
    trace_id = str(uuid.uuid4())
    started = request_started if request_started is not None else time.perf_counter()
    gateway_started = time.perf_counter()
    route = str(payload.get("model", "auto"))
    reservation = None
    selected = None
    tried = []
    failure_reasons = {}
    provider_elapsed = 0.0
    first_provider_started = None
    provider_ready_at = None
    estimate = estimate_tokens(payload)
    if float(team["used_inr"]) >= float(team["budget_inr"]):
        await trace_rejection(trace_id, team["id"], route, started, "budget_exceeded")
        return openai_error("Team INR budget exceeded.", "budget_exceeded", 429)
    if int(team["budget_tokens"]) and int(team["used_tokens"]) + estimate > int(team["budget_tokens"]):
        await trace_rejection(trace_id, team["id"], route, started, "token_budget_exceeded")
        return openai_error("Team token budget exceeded.", "token_budget_exceeded", 429)
    allowed, rpm = (
        check_rate_limit(team, key_id)
        if SINGLE_INSTANCE_FAST_PATH
        else await run_write(check_rate_limit, team, key_id)
    )
    if not allowed:
        await trace_rejection(trace_id, team["id"], route, started, "rate_limit_exceeded")
        return JSONResponse(
            {"error": {"message": "Per-key request limit exceeded.", "type": "rate_limit_error",
                       "code": "rate_limit_exceeded", "limit": rpm, "window_seconds": 60}},
            status_code=429,
            headers={"Retry-After": "60"},
        )
    topic = blocked_topic(team, payload)
    if topic:
        await enqueue_trace({
            "id": trace_id, "team_id": team["id"], "route": route, "provider": None,
            "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
            "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": False,
            "fallback": False, "error": "blocked_topic", "created_at": utc_now(),
        })
        return openai_error("Request blocked by team topic policy.", "blocked_topic", 400)

    safe_payload = scrub_payload(payload)
    text = user_query_text(safe_payload)
    try:
        schema = json_output_schema(safe_payload)
    except ValueError:
        await trace_rejection(trace_id, team["id"], route, started, "invalid_json_schema")
        return openai_error("A valid object JSON Schema is required.", "invalid_json_schema", 400)
    if schema:
        try:
            from jsonschema.exceptions import SchemaError
            from jsonschema.validators import validator_for
        except ImportError:
            return openai_error("JSON Schema validation is unavailable.", "schema_validation_unavailable", 503)
        try:
            validator_for(schema).check_schema(schema)
        except (SchemaError, TypeError, ValueError):
            await trace_rejection(trace_id, team["id"], route, started, "invalid_json_schema")
            return openai_error("The requested JSON Schema is invalid.", "invalid_json_schema", 400)
    has_tools = bool(
        safe_payload.get("tools")
        or safe_payload.get("functions")
        or safe_payload.get("function_call")
    )
    can_cache = (
        not chaos
        and not has_tools
        and not safe_payload.get("stream")
        and safe_payload.get("n", 1) == 1
    )
    policy = team["routing"]
    ranked = ranked_providers(policy)
    requested_model = str(payload.get("model", "auto")).strip()
    ab_arm = None
    if requested_model != "auto":
        matches = [
            name for name, cfg in PROVIDERS.items()
            if requested_model == name
            or requested_model in cfg.get("models", [cfg["model"]])
        ]
        if not matches:
            await trace_rejection(trace_id, team["id"], route, started, "unsupported_model")
            return openai_error(
                "The explicitly requested model is not configured for this deployment.",
                "unsupported_model",
                400,
            )
        # An explicit model is a user instruction: do not silently switch providers/models.
        ranked = matches
    else:
        ranked, ab_arm = select_ab_arm(team, safe_payload, ranked, requested_model)
    if not ranked:
        await trace_rejection(trace_id, team["id"], route, started, "provider_unavailable")
        return openai_error("No LLM provider is configured.", "provider_unavailable", 503)
    model_key = (
        "ab:" + ab_arm + ":" + ranked[0]
        if ab_arm
        else requested_model if requested_model != "auto" else policy
    )
    signature = request_signature(safe_payload, model_key)
    cache_vector = None
    if can_cache:
        cache_vector = await asyncio.to_thread(cache_embedding, text)
        cached = await asyncio.to_thread(
            find_cache, team, signature, text, model_key, cache_vector
        )
        if cached is not None:
            await enqueue_trace({
                "id": trace_id, "team_id": team["id"], "route": route, "provider": "cache",
                "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
                "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": True,
                "fallback": False, "error": None, "created_at": utc_now(),
                "ab_arm": ab_arm,
            })
            cached["x_tomato_cache"] = "hit"
            headers = {"X-Tomato-Cache": "HIT", "X-Request-Id": trace_id}
            if ab_arm:
                headers["X-Tomato-AB-Arm"] = ab_arm
            return JSONResponse(cached, headers=headers)

    reservation = (
        reserve_budget(team, ranked, safe_payload, estimate)
        if SINGLE_INSTANCE_FAST_PATH
        else await run_write(reserve_budget, team, ranked, safe_payload, estimate)
    )
    if reservation is None:
        await trace_rejection(trace_id, team["id"], route, started, "budget_exceeded")
        return openai_error("Team token or INR budget exceeded.", "budget_exceeded", 429)

    for provider in ranked:
        tried.append(provider)
        if chaos == "fail-provider=" + provider:
            failure_reasons[provider] = "chaos injection"
            continue
        if not await circuit_allows(provider):
            failure_reasons[provider] = "circuit open"
            continue
        for attempt in range(MAX_RETRIES):
            response = None
            client = None
            try:
                provider_payload = json.loads(json.dumps(safe_payload))
                if provider_payload.get("stream"):
                    stream_options = provider_payload.get("stream_options") or {}
                    stream_options["include_usage"] = True
                    provider_payload["stream_options"] = stream_options
                provider_started = time.perf_counter()
                if first_provider_started is None:
                    first_provider_started = provider_started
                try:
                    response, client = await call_provider(provider, provider_payload)
                finally:
                    provider_elapsed += time.perf_counter() - provider_started
                if response.status_code == 429:
                    failure_reasons[provider] = "HTTP " + str(response.status_code)
                    await response.aclose()
                    await close_provider_client(client)
                    response = client = None
                    await circuit_result(provider, False)
                    break
                if response.status_code >= 500:
                    failure_reasons[provider] = "HTTP " + str(response.status_code)
                    await response.aclose()
                    await close_provider_client(client)
                    response = client = None
                    if attempt + 1 < MAX_RETRIES:
                        await asyncio.sleep(min(0.15 * (2 ** attempt), 0.6))
                        continue
                    await circuit_result(provider, False)
                    break
                if response.status_code >= 400:
                    failure_reasons[provider] = "HTTP " + str(response.status_code)
                    await response.aclose()
                    await close_provider_client(client)
                    response = client = None
                    break
                selected = provider
                await circuit_result(provider, True)
                provider_ready_at = time.perf_counter()
                break
            except (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError) as error:
                failure_reasons[provider] = type(error).__name__
                if response is not None:
                    await response.aclose()
                if client is not None:
                    await close_provider_client(client)
                if attempt + 1 < MAX_RETRIES:
                    await asyncio.sleep(min(0.15 * (2 ** attempt), 0.6))
                    continue
                await circuit_result(provider, False)
                break
            except Exception as error:
                failure_reasons[provider] = "request error (" + type(error).__name__ + ")"
                if response is not None:
                    await response.aclose()
                if client is not None:
                    await close_provider_client(client)
                await circuit_result(provider, False)
                break
        if selected:
            break
    if not selected:
        await run_write(settle_budget, team["id"], reservation, 0, 0.0)
        failure_summary = "; ".join(
            provider + ": " + failure_reasons.get(provider, "unavailable")
            for provider in tried
        )
        failure_summary = failure_summary[:240] or "No provider candidates were available."
        await enqueue_trace({
            "id": trace_id, "team_id": team["id"], "route": route, "provider": ",".join(tried) or None,
            "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
            "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": False,
            "fallback": len(tried) > 1, "ab_arm": ab_arm,
            "error": failure_summary, "created_at": utc_now(),
        })
        return openai_error(
            "All configured providers failed or are unavailable (" + failure_summary + "). Check provider credentials, model names, and endpoint settings.",
            "provider_unavailable",
            503,
        )

    fallback = tried.index(selected) > 0
    route_log = (
        "; ".join(
            provider + ": " + failure_reasons.get(provider, "unavailable")
            for provider in tried[: tried.index(selected)]
        )[:240]
        if fallback
        else None
    )
    if safe_payload.get("stream"):
        async def relay():
            usage = {}
            actual_model = None
            try:
                async for line in response.aiter_lines():
                    if line.startswith("data: ") and line[6:] != "[DONE]":
                        try:
                            event = json.loads(line[6:])
                            if event.get("usage"):
                                usage.update(event["usage"])
                            if event.get("model"):
                                actual_model = str(event["model"])
                        except (json.JSONDecodeError, TypeError):
                            pass
                    yield (line + "\n").encode("utf-8")
                cost = provider_cost(selected, usage) if usage else 0.0
                tokens = int(usage.get("total_tokens", 0) or 0)
                if not tokens:
                    tokens = int(usage.get("prompt_tokens", 0) or 0) + int(usage.get("completion_tokens", 0) or 0)
                await run_write(settle_budget, team["id"], reservation, tokens, cost)
                await enqueue_trace({
                    "id": trace_id, "team_id": team["id"], "route": actual_model or route, "provider": selected,
                    "input_tokens": int(usage.get("prompt_tokens", 0) or 0),
                    "output_tokens": int(usage.get("completion_tokens", 0) or 0),
                    "cost_inr": cost, "latency_ms": (time.perf_counter() - started) * 1000,
                    "cache_hit": False, "fallback": fallback, "error": None, "created_at": utc_now(),
                    "ab_arm": ab_arm, "route_log": route_log,
                })
            except asyncio.CancelledError:
                await run_write(settle_budget, team["id"], reservation, 0, 0.0)
                raise
            except Exception:
                await run_write(settle_budget, team["id"], reservation, 0, 0.0)
                await enqueue_trace({
                    "id": trace_id, "team_id": team["id"], "route": route, "provider": selected,
                    "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
                    "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": False,
                    "fallback": fallback, "error": "stream_interrupted", "created_at": utc_now(),
                    "ab_arm": ab_arm,
                })
                raise
            finally:
                await response.aclose()
                await close_provider_client(client)
        return StreamingResponse(
            relay(), media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no",
                     "X-Request-Id": trace_id, "X-Tomato-Provider": selected,
                     "X-Tomato-Model": provider_model(selected, requested_model),
                     **({"X-Tomato-AB-Arm": ab_arm} if ab_arm else {}),
                     **gateway_timing_headers(
                         started, gateway_started, provider_elapsed,
                         first_provider_started, provider_ready_at,
                     )},
        )

    try:
        data = response.json()
        usage = data.get("usage") or {}
        actual_model = str(data.get("model") or provider_model(selected, requested_model))
        schema_error = None
        if schema:
            data, schema_error, repair_elapsed = await repair_json_output(
                selected, safe_payload, data, schema
            )
            provider_elapsed += repair_elapsed
            usage = data.get("usage") or usage
        tokens = int(usage.get("total_tokens", 0) or 0)
        if not tokens:
            tokens = int(usage.get("prompt_tokens", 0) or 0) + int(usage.get("completion_tokens", 0) or 0)
        cost = provider_cost(selected, usage)
        await run_write(settle_budget, team["id"], reservation, tokens, cost)
        if can_cache and not fallback and not schema_error and cache_vector is not None:
            await run_write(save_cache, team["id"], signature, text, data, cache_vector)
        await enqueue_trace({
            "id": trace_id, "team_id": team["id"], "route": actual_model, "provider": selected,
            "input_tokens": int(usage.get("prompt_tokens", 0) or 0),
            "output_tokens": int(usage.get("completion_tokens", 0) or 0),
            "cost_inr": cost, "latency_ms": (time.perf_counter() - started) * 1000,
            "cache_hit": False, "fallback": fallback,
            "ab_arm": ab_arm, "route_log": route_log,
            "error": "schema_validation_failed" if schema_error else None, "created_at": utc_now(),
        })
        if schema and schema_error:
            return openai_error("Model output failed JSON Schema validation after one repair attempt.", "invalid_json_schema_output", 502)
        if not schema_error and should_shadow(trace_id, safe_payload, selected):
            try:
                primary_content = data["choices"][0]["message"].get("content") or ""
                if isinstance(primary_content, str):
                    schedule_shadow(
                        trace_id, team, safe_payload, selected, primary_content
                    )
            except (KeyError, IndexError, TypeError):
                pass
        response_headers = {
            "X-Request-Id": trace_id,
            "X-Tomato-Provider": selected,
            "X-Tomato-Model": provider_model(selected, requested_model),
            **gateway_timing_headers(
                started, gateway_started, provider_elapsed,
                first_provider_started, provider_ready_at,
            ),
        }
        if ab_arm:
            response_headers["X-Tomato-AB-Arm"] = ab_arm
        return JSONResponse(
            data,
            headers=response_headers,
        )
    except (ValueError, KeyError, TypeError):
        await run_write(settle_budget, team["id"], reservation, 0, 0.0)
        await enqueue_trace({
            "id": trace_id, "team_id": team["id"], "route": route, "provider": selected,
            "input_tokens": 0, "output_tokens": 0, "cost_inr": 0.0,
            "latency_ms": (time.perf_counter() - started) * 1000, "cache_hit": False,
            "fallback": fallback, "ab_arm": ab_arm,
            "error": "invalid_provider_response", "created_at": utc_now(),
        })
        return openai_error("Provider returned an invalid response.", "invalid_provider_response", 502)
    finally:
        await response.aclose()
        await close_provider_client(client)
