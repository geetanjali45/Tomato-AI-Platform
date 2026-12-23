import asyncio
import hashlib
import json
import logging
import time
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from .config import PROVIDERS, SHADOW_MODEL, SHADOW_PROVIDER, SHADOW_SAMPLE_RATE
from .providers import (
    call_provider,
    close_provider_client,
    estimate_tokens,
    provider_cost,
    reserve_budget,
    settle_budget,
)
from .storage import db, run_write

logger = logging.getLogger(__name__)
_shadow_slots = asyncio.Semaphore(2)
_shadow_tasks = set()


def select_ab_arm(
    team: Dict[str, Any],
    payload: Dict[str, Any],
    ranked: List[str],
    requested_model: str,
) -> Tuple[List[str], Optional[str]]:
    candidate = team.get("ab_provider")
    percent = int(team.get("ab_percent") or 0)
    known_models = {
        model for name, provider in PROVIDERS.items()
        for model in (name, *provider.get("models", [provider["model"]]))
    }
    if (
        not candidate
        or percent <= 0
        or not ranked
        or candidate not in ranked
        or candidate == ranked[0]
        or requested_model in known_models
    ):
        return ranked, None

    cohort = payload.get("user")
    if not isinstance(cohort, (str, int, float)) or not str(cohort):
        cohort = "key:" + str(team.get("key_id", ""))
    bucket = int(hashlib.sha256(
        (str(team["id"]) + ":" + str(cohort)).encode("utf-8")
    ).hexdigest()[:8], 16) % 100
    if bucket < percent:
        return [candidate] + [name for name in ranked if name != candidate], "candidate"
    return ranked, "control"


def should_shadow(
    request_id: str, payload: Dict[str, Any], primary_provider: str
) -> bool:
    if (
        not SHADOW_PROVIDER
        or SHADOW_PROVIDER == primary_provider
        or SHADOW_SAMPLE_RATE <= 0
        or payload.get("stream")
        or payload.get("tools")
        or payload.get("functions")
        or payload.get("function_call")
        or payload.get("response_format")
    ):
        return False
    bucket = int(hashlib.sha256(request_id.encode("utf-8")).hexdigest()[:8], 16)
    return bucket < int(SHADOW_SAMPLE_RATE * (2**32))


def schedule_shadow(
    request_id: str,
    team: Dict[str, Any],
    payload: Dict[str, Any],
    primary_provider: str,
    primary_content: str,
):
    task = asyncio.create_task(
        _run_shadow(request_id, dict(team), payload, primary_provider, primary_content)
    )
    _shadow_tasks.add(task)
    task.add_done_callback(_shadow_finished)


def _shadow_finished(task):
    _shadow_tasks.discard(task)
    if not task.cancelled() and task.exception() is not None:
        logger.error(
            "Shadow background task ended unexpectedly (%s).",
            type(task.exception()).__name__,
        )


async def _run_shadow(
    request_id: str,
    team: Dict[str, Any],
    payload: Dict[str, Any],
    primary_provider: str,
    primary_content: str,
):
    shadow_payload = json.loads(json.dumps(payload))
    shadow_payload["model"] = SHADOW_MODEL
    shadow_payload["stream"] = False
    output_limit = int(
        shadow_payload.get("max_tokens")
        or shadow_payload.get("max_completion_tokens")
        or 128
    )
    shadow_payload["max_tokens"] = min(output_limit, 128)
    shadow_payload.pop("max_completion_tokens", None)
    reservation = None
    response = None
    client = None
    started = time.monotonic()
    result = {
        "id": request_id,
        "team_id": team["id"],
        "primary_provider": primary_provider,
        "shadow_provider": SHADOW_PROVIDER,
        "shadow_model": SHADOW_MODEL,
        "similarity": None,
        "latency_ms": 0.0,
        "input_tokens": 0,
        "output_tokens": 0,
        "cost_inr": 0.0,
        "error": None,
    }
    try:
        async with _shadow_slots:
            reservation = await run_write(
                reserve_budget,
                team,
                [SHADOW_PROVIDER],
                shadow_payload,
                estimate_tokens(shadow_payload),
            )
            if reservation is None:
                result["error"] = "budget_exceeded"
                return
            response, client = await call_provider(SHADOW_PROVIDER, shadow_payload)
            if response.status_code >= 400:
                result["error"] = "HTTP " + str(response.status_code)
                return
            data = response.json()
            usage = data.get("usage") or {}
            result["input_tokens"] = int(usage.get("prompt_tokens", 0) or 0)
            result["output_tokens"] = int(usage.get("completion_tokens", 0) or 0)
            result["cost_inr"] = provider_cost(SHADOW_PROVIDER, usage)
            shadow_content = data["choices"][0]["message"].get("content") or ""
            if isinstance(shadow_content, str):
                result["similarity"] = round(
                    SequenceMatcher(
                        None,
                        primary_content.casefold().strip(),
                        shadow_content.casefold().strip(),
                    ).ratio(),
                    4,
                )
    except asyncio.CancelledError:
        result["error"] = "cancelled"
        raise
    except Exception as error:
        result["error"] = type(error).__name__
        logger.warning("Shadow request failed (%s).", type(error).__name__)
    finally:
        result["latency_ms"] = round((time.monotonic() - started) * 1000, 2)
        if reservation is not None:
            try:
                await run_write(
                    settle_budget,
                    team["id"],
                    reservation,
                    result["input_tokens"] + result["output_tokens"],
                    result["cost_inr"],
                )
            except Exception:
                logger.exception("Could not settle shadow request budget.")
        if response is not None:
            try:
                await response.aclose()
            except Exception:
                logger.warning("Could not close the shadow provider response.")
        if client is not None:
            try:
                await close_provider_client(client)
            except Exception:
                logger.warning("Could not close the shadow provider client.")
        try:
            await run_write(save_shadow_result, result)
        except Exception:
            logger.exception("Could not persist shadow request result.")


def save_shadow_result(result: Dict[str, Any]):
    with db() as connection:
        connection.execute(
            """INSERT INTO shadow_traces(
                id,team_id,primary_provider,shadow_provider,shadow_model,similarity,
                latency_ms,input_tokens,output_tokens,cost_inr,error,created_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                result["id"],
                result["team_id"],
                result["primary_provider"],
                result["shadow_provider"],
                result["shadow_model"],
                result["similarity"],
                result["latency_ms"],
                result["input_tokens"],
                result["output_tokens"],
                result["cost_inr"],
                result["error"],
                datetime.now(timezone.utc).isoformat(),
            ),
        )


async def stop_shadow_tasks():
    if not _shadow_tasks:
        return
    try:
        await asyncio.wait_for(
            asyncio.gather(*tuple(_shadow_tasks), return_exceptions=True),
            timeout=5.0,
        )
    except asyncio.TimeoutError:
        for task in tuple(_shadow_tasks):
            task.cancel()
