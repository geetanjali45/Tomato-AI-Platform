import asyncio
import json
import time
import threading
from typing import Any, Dict, List, Optional, Tuple

import httpx

from .config import (
    DATABASE_URL,
    MAX_RETRIES,
    PROVIDERS,
    PROVIDER_TIMEOUT,
    SINGLE_INSTANCE_FAST_PATH,
    USD_TO_INR,
)
from .storage import db

circuits: Dict[str, Dict[str, Any]] = {}
provider_locks: Dict[str, asyncio.Lock] = {}
provider_clients: Dict[str, httpx.AsyncClient] = {}
_budget_state: Dict[int, Dict[str, float]] = {}
_budget_state_lock = threading.Lock()


async def start_provider_clients():
    for name in PROVIDERS:
        if name not in provider_clients:
            provider_clients[name] = httpx.AsyncClient(
                timeout=httpx.Timeout(PROVIDER_TIMEOUT, connect=8.0),
                limits=httpx.Limits(
                    max_connections=100,
                    max_keepalive_connections=20,
                    keepalive_expiry=30.0,
                ),
            )


async def close_provider_clients():
    clients = list(provider_clients.values())
    provider_clients.clear()
    await asyncio.gather(*(client.aclose() for client in clients))


async def close_provider_client(client: httpx.AsyncClient):
    if any(client is shared for shared in provider_clients.values()):
        return
    await client.aclose()


def reserve_budget(
    team: Dict[str, Any], ranked: List[str], payload: Dict[str, Any], input_estimate: int
) -> Optional[Tuple[int, float]]:
    output_limit = int(
        payload.get("max_tokens") or payload.get("max_completion_tokens") or 512
    )
    response_format = payload.get("response_format") or {}
    attempts = 2 if isinstance(response_format, dict) and response_format.get("type") == "json_schema" else 1
    reserved_tokens = (input_estimate + output_limit) * attempts
    input_price = max(PROVIDERS[name]["input_price"] for name in ranked)
    output_price = max(PROVIDERS[name]["output_price"] for name in ranked)
    reserved_cost = (
        (input_estimate * input_price + output_limit * output_price) * attempts
    ) * USD_TO_INR / 1_000_000
    if SINGLE_INSTANCE_FAST_PATH:
        team_id = int(team["id"])
        with _budget_state_lock:
            state = _budget_state.setdefault(
                team_id,
                {
                    "used_tokens": int(team["used_tokens"]),
                    "used_inr": float(team["used_inr"]),
                    "reserved_tokens": 0,
                    "reserved_inr": 0,
                },
            )
            if (
                float(team["budget_inr"])
                and state["used_inr"] + state["reserved_inr"] + reserved_cost
                > float(team["budget_inr"])
            ):
                return None
            token_budget = int(team["budget_tokens"])
            if (
                token_budget
                and state["used_tokens"] + state["reserved_tokens"] + reserved_tokens
                > token_budget
            ):
                return None
            state["reserved_tokens"] += reserved_tokens
            state["reserved_inr"] += reserved_cost
        return reserved_tokens, reserved_cost

    with db() as c:
        cursor = c.execute(
            """UPDATE teams SET used_inr=used_inr+?,used_tokens=used_tokens+?
               WHERE id=? AND used_inr+?<=budget_inr
                 AND (budget_tokens=0 OR used_tokens+?<=budget_tokens)""",
            (
                reserved_cost, reserved_tokens, team["id"], reserved_cost,
                reserved_tokens,
            ),
        )
        if not cursor.rowcount:
            return None
    return reserved_tokens, reserved_cost

def settle_budget(
    team_id: int, reservation: Tuple[int, float], tokens: int, cost: float
):
    reserved_tokens, reserved_cost = reservation
    if SINGLE_INSTANCE_FAST_PATH:
        with db() as c:
            if DATABASE_URL:
                c.execute(
                    "UPDATE teams SET used_tokens=used_tokens+%s,used_inr=used_inr+%s WHERE id=%s",
                    (tokens, cost, team_id),
                )
            else:
                c.execute(
                    "UPDATE teams SET used_tokens=used_tokens+?,used_inr=used_inr+? WHERE id=?",
                    (tokens, cost, team_id),
                )
        with _budget_state_lock:
            state = _budget_state.get(team_id)
            if state is not None:
                state["reserved_tokens"] = max(
                    0, state["reserved_tokens"] - reserved_tokens
                )
                state["reserved_inr"] = max(
                    0, state["reserved_inr"] - reserved_cost
                )
                state["used_tokens"] += tokens
                state["used_inr"] += cost
        return

    with db() as c:
        if DATABASE_URL:
            c.execute(
                """UPDATE teams SET used_tokens=GREATEST(0,used_tokens-%s)+%s,
                   used_inr=GREATEST(0,used_inr-%s)+%s WHERE id=%s""",
                (reserved_tokens, tokens, reserved_cost, cost, team_id),
            )
        else:
            c.execute(
                """UPDATE teams SET used_tokens=MAX(0,used_tokens-?)+?,
                   used_inr=MAX(0,used_inr-?)+? WHERE id=?""",
                (reserved_tokens, tokens, reserved_cost, cost, team_id),
            )

def estimate_tokens(payload: Dict[str, Any]) -> int:
    return max(1, len(json.dumps(payload, ensure_ascii=False)) // 4)

def ranked_providers(policy: str) -> List[str]:
    names = list(PROVIDERS)
    if policy == "fastest":
        return sorted(names, key=lambda name: PROVIDERS[name]["speed"])
    if policy == "best_quality":
        quality = {"openai": 5, "openrouter": 5, "deepseek": 4, "groq": 4, "together": 4, "cerebras": 3}
        return sorted(names, key=lambda name: (-quality.get(name, 1), PROVIDERS[name]["speed"]))
    return sorted(
        names,
        key=lambda name: PROVIDERS[name]["input_price"] + PROVIDERS[name]["output_price"],
    )

async def circuit_allows(provider: str) -> bool:
    lock = provider_locks.setdefault(provider, asyncio.Lock())
    async with lock:
        state = circuits.setdefault(provider, {"failures": 0, "opened_until": 0.0, "probe": False})
        if state["opened_until"] > time.monotonic():
            return False
        if state["opened_until"]:
            if state["probe"]:
                return False
            state["probe"] = True
        return True

async def circuit_result(provider: str, success: bool):
    lock = provider_locks.setdefault(provider, asyncio.Lock())
    async with lock:
        state = circuits.setdefault(provider, {"failures": 0, "opened_until": 0.0, "probe": False})
        if success:
            state.update(failures=0, opened_until=0.0, probe=False)
        else:
            state["failures"] += 1
            state["probe"] = False
            if state["failures"] >= 3:
                state["opened_until"] = time.monotonic() + 15.0

def provider_cost(provider: str, usage: Dict[str, Any]) -> float:
    # OpenRouter returns the actual per-generation charge in USD. Prefer it
    # over provider-level estimates, especially for openrouter/free aliases.
    if provider == "openrouter":
        actual_usd = usage.get("cost")
        if actual_usd is not None:
            try:
                actual_usd = float(actual_usd)
                if actual_usd >= 0:
                    return actual_usd * USD_TO_INR
            except (TypeError, ValueError):
                pass
    prompt = int(usage.get("prompt_tokens", 0) or 0)
    completion = int(usage.get("completion_tokens", 0) or 0)
    cfg = PROVIDERS[provider]
    return (prompt * cfg["input_price"] + completion * cfg["output_price"]) * USD_TO_INR / 1_000_000


def provider_model(provider: str, requested_model: str) -> str:
    cfg = PROVIDERS[provider]
    models = cfg.get("models", [cfg["model"]])
    return requested_model if requested_model in models else cfg["model"]


async def call_provider(provider: str, payload: Dict[str, Any]) -> Tuple[httpx.Response, httpx.AsyncClient]:
    cfg = PROVIDERS[provider]
    client = provider_clients.get(provider)
    shared = client is not None
    if client is None:
        client = httpx.AsyncClient(timeout=httpx.Timeout(PROVIDER_TIMEOUT, connect=8.0))
    headers = {"Authorization": "Bearer " + cfg["key"], "Content-Type": "application/json"}
    if provider == "openrouter":
        headers["HTTP-Referer"] = cfg["http_referer"]
        headers["X-Title"] = cfg["app_name"]
    request_payload = dict(payload)
    requested_model = str(request_payload.get("model", "auto"))
    request_payload["model"] = provider_model(provider, requested_model)
    try:
        request = client.build_request(
            "POST", cfg["url"] + "/chat/completions", json=request_payload, headers=headers
        )
        response = await client.send(request, stream=bool(request_payload.get("stream")))
        return response, client
    except Exception:
        if not shared:
            await client.aclose()
        raise
