import asyncio
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import telemetry
from .config import (
    CACHE_THRESHOLD,
    CACHE_TTL_SECONDS,
    DATABASE_URL,
    DB_SCHEMA,
    EVAL_HOOKS_ENABLED,
    PROVIDERS,
    PUBLIC_APP_ACCESS,
    SHADOW_MODEL,
    SHADOW_PROVIDER,
    SHADOW_SAMPLE_RATE,
    SINGLE_INSTANCE_FAST_PATH,
)
from .providers import call_provider, close_provider_client, circuits, provider_cost
from .security import (
    clear_rate_limit,
    get_team_key,
    invalidate_team_key_cache,
    key_digest,
    redact_text,
    require_admin,
    require_public_app,
    require_public_read,
    require_team_access,
    utc_now,
)
from .service_state import (
    gateway_status,
    key_issuance_enabled,
    set_gateway_enabled,
    set_key_issuance_enabled,
)
from .storage import db, lock_team_name_writes, record_audit_event
from .time_ranges import parse_time_range

router = APIRouter()
eval_tasks: Dict[int, asyncio.Task] = {}
_model_catalog_cache: Dict[str, Any] = {
    "checked_at": 0.0, "models": [], "last_checked_at": None,
    "last_success_at": None, "last_success_monotonic": 0.0, "status": "never",
}
_model_catalog_lock = asyncio.Lock()
_model_catalog_loaded = False


def _restore_model_catalog():
    global _model_catalog_loaded
    if _model_catalog_loaded:
        return
    now_wall = datetime.now(timezone.utc)
    now_mono = time.monotonic()
    try:
        with db() as connection:
            row = connection.execute(
                "SELECT value FROM system_settings WHERE name=?",
                ("model_catalog_cache",),
            ).fetchone()
        if row:
            saved = json.loads(row["value"])
            cached_models = saved.get("models")
            if isinstance(cached_models, list):
                _model_catalog_cache["models"] = [
                    item for item in cached_models
                    if isinstance(item, dict) and item.get("id") and item.get("provider")
                ]
                for name, provider in PROVIDERS.items():
                    live_ids = [
                        item["id"] for item in _model_catalog_cache["models"]
                        if item.get("provider") == name
                    ]
                    configured = provider.get("configured_models", [provider["model"]])
                    provider["models"] = list(dict.fromkeys(list(configured) + live_ids))
            for key in ("last_checked_at", "last_success_at", "status"):
                if saved.get(key) is not None:
                    _model_catalog_cache[key] = saved[key]
            checked = datetime.fromisoformat(saved["last_checked_at"]) if saved.get("last_checked_at") else None
            success = datetime.fromisoformat(saved["last_success_at"]) if saved.get("last_success_at") else None
            if checked:
                age = max(0.0, (now_wall - checked.astimezone(timezone.utc)).total_seconds())
                _model_catalog_cache["checked_at"] = now_mono - age
            if success:
                success_age = max(0.0, (now_wall - success.astimezone(timezone.utc)).total_seconds())
                _model_catalog_cache["last_success_monotonic"] = now_mono - success_age
    except (ValueError, TypeError, KeyError):
        pass
    _model_catalog_loaded = True


def _persist_model_catalog():
    payload = {
        "models": _model_catalog_cache["models"],
        "last_checked_at": _model_catalog_cache["last_checked_at"],
        "last_success_at": _model_catalog_cache["last_success_at"],
        "status": _model_catalog_cache["status"],
    }
    with db() as connection:
        connection.execute(
            """INSERT INTO system_settings(name,value) VALUES(?,?)
               ON CONFLICT(name) DO UPDATE SET value=excluded.value""",
            ("model_catalog_cache", json.dumps(payload, separators=(",", ":"))),
        )


def _percentile(sorted_values: List[float], percentile: float):
    """Return a linearly interpolated percentile (Hyndman-Fan type 7)."""
    if not sorted_values:
        return None
    position = (len(sorted_values) - 1) * percentile
    lower = int(position)
    upper = min(lower + 1, len(sorted_values) - 1)
    fraction = position - lower
    value = sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * fraction
    return round(value, 2)


class GatewayToggleRequest(BaseModel):
    enabled: bool
    confirmation: str


@router.get("/api/system/status")
def system_status(is_admin: bool = Depends(require_public_read)):
    with db() as c:
        active_keys = c.execute(
            "SELECT COUNT(*) FROM api_keys WHERE active=1"
        ).fetchone()[0]
    return {
        **gateway_status(),
        "public_app_access": PUBLIC_APP_ACCESS,
        "admin_authenticated": bool(is_admin),
        "active_api_keys": active_keys,
        "key_issuance_enabled": key_issuance_enabled(),
    }


@router.post("/api/system/gateway", include_in_schema=False)
def update_gateway_state(body: GatewayToggleRequest, _: Any = Depends(require_admin)):
    expected = "RESUME GATEWAY" if body.enabled else "PAUSE GATEWAY"
    if body.confirmation != expected:
        raise HTTPException(
            status_code=400,
            detail=f"Type {expected} exactly to confirm this change.",
        )
    set_gateway_enabled(body.enabled)
    with db() as c:
        record_audit_event(c, "admin", "gateway.enabled" if body.enabled else "gateway.paused", "gateway", metadata={"enabled": body.enabled})
    return gateway_status()


class DisableAllKeysRequest(BaseModel):
    confirmation: str


@router.post("/api/system/keys/disable-all", include_in_schema=False)
def disable_all_keys(body: DisableAllKeysRequest, _: Any = Depends(require_admin)):
    if body.confirmation != "DISABLE ALL API KEYS":
        raise HTTPException(
            status_code=400,
            detail="Type DISABLE ALL API KEYS exactly to confirm this change.",
        )
    with db() as c:
        cursor = c.execute("UPDATE api_keys SET active=0 WHERE active=1")
        c.execute(
            "INSERT OR REPLACE INTO system_settings(name,value) VALUES(?,?)",
            ("key_issuance_enabled", "false"),
        )
        record_audit_event(c, "admin", "api_keys.disabled_all", "api_keys", metadata={"disabled_count": cursor.rowcount})
    invalidate_team_key_cache()
    clear_rate_limit()
    return {"disabled_count": cursor.rowcount}


@router.post("/api/system/keys/issuance", include_in_schema=False)
def update_key_issuance(body: GatewayToggleRequest, _: Any = Depends(require_admin)):
    expected = "ENABLE KEY ISSUANCE" if body.enabled else "PAUSE KEY ISSUANCE"
    if body.confirmation != expected:
        raise HTTPException(
            status_code=400,
            detail=f"Type {expected} exactly to confirm this change.",
        )
    set_key_issuance_enabled(body.enabled)
    with db() as c:
        record_audit_event(c, "admin", "key_issuance.enabled" if body.enabled else "key_issuance.paused", "api_keys", metadata={"enabled": body.enabled})
    return {"key_issuance_enabled": key_issuance_enabled()}


@router.get("/api/eval/providers")
def eval_providers():
    return {"providers": list(PROVIDERS)}


@router.get("/api/eval/preflight")
async def eval_preflight(providers: str, _: Any = Depends(require_public_read)):
    requested = list(dict.fromkeys(name.strip().lower() for name in providers.split(",") if name.strip()))
    if not requested:
        raise HTTPException(status_code=422, detail="Select at least one provider to check.")
    results = []
    for name in requested:
        if name not in PROVIDERS:
            results.append({"provider": name, "model": None, "status": "unconfigured", "detail": "Provider is not configured on this deployment."})
            continue
        result = await probe_provider(name)
        result["model"] = PROVIDERS[name].get("model", "configured default")
        results.append(result)
    return {"providers": results}


@router.get("/api/models")
async def configured_models():
    """Return configured IDs plus a bounded, last-known-good live catalogue."""
    async def discover(name: str, provider: Dict[str, Any]):
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(5.0, connect=2.0)) as client:
                response = await client.get(
                    provider["url"] + "/models",
                    headers={"Authorization": "Bearer " + provider["key"]},
                )
            if not response.is_success:
                return None
            discovered = []
            for item in response.json().get("data", []):
                model_id = str(item.get("id") or "").strip()
                if not model_id:
                    continue
                if name == "openrouter":
                    pricing = item.get("pricing") or {}
                    try:
                        is_free = float(pricing.get("prompt", -1)) == 0 and float(pricing.get("completion", -1)) == 0
                    except (TypeError, ValueError):
                        is_free = False
                    if not is_free:
                        continue
                discovered.append(model_id)
                if len(discovered) >= (24 if name == "openrouter" else 16):
                    break
            return discovered
        except (httpx.HTTPError, ValueError, TypeError):
            return None

    now = time.monotonic()
    async with _model_catalog_lock:
        if not _model_catalog_loaded:
            await asyncio.to_thread(_restore_model_catalog)
        if now - float(_model_catalog_cache["checked_at"]) > 900:
            names = list(PROVIDERS.items())
            results = await asyncio.gather(
                *(discover(name, provider) for name, provider in names),
                return_exceptions=True,
            )
            refreshed = list(_model_catalog_cache["models"])
            successful = 0
            for (name, provider), result in zip(names, results):
                if isinstance(result, Exception):
                    result = None
                if result is None:
                    continue
                successful += 1
                refreshed = [item for item in refreshed if item.get("provider") != name]
                configured = provider.get("configured_models", [provider["model"]])
                provider["models"] = list(dict.fromkeys(list(configured) + result))
                for model_id in result:
                    refreshed.append({
                        "id": model_id,
                        "provider": name,
                        "default": model_id == provider["model"],
                        "catalog": "live",
                    })
            _model_catalog_cache["models"] = refreshed
            _model_catalog_cache["checked_at"] = now
            _model_catalog_cache["last_checked_at"] = datetime.now(timezone.utc).isoformat()
            _model_catalog_cache["status"] = (
                "fresh" if names and successful == len(names)
                else "partial" if successful
                else "failed"
            )
            if successful:
                _model_catalog_cache["last_success_at"] = _model_catalog_cache["last_checked_at"]
                _model_catalog_cache["last_success_monotonic"] = now
            await asyncio.to_thread(_persist_model_catalog)

    models = []
    seen = set()
    live_ids = {(item.get("provider"), item.get("id")) for item in _model_catalog_cache["models"]}
    for name, provider in PROVIDERS.items():
        for model in provider.get("models", [provider["model"]]):
            if model not in seen:
                models.append({
                    "id": model,
                    "provider": name,
                    "default": model == provider["model"],
                    "catalog": "live" if (name, model) in live_ids else "configured",
                })
                seen.add(model)
    for item in _model_catalog_cache["models"]:
        if item["id"] not in seen and len(models) < 40:
            models.append(item)
            seen.add(item["id"])
    last_success_monotonic = float(_model_catalog_cache.get("last_success_monotonic") or 0.0)
    return {
        "models": models[:40],
        "catalog_checked_at": _model_catalog_cache.get("last_checked_at"),
        "catalog_last_success_at": _model_catalog_cache.get("last_success_at"),
        "catalog_status": _model_catalog_cache.get("status", "never"),
        "catalog_stale": not last_success_monotonic or (time.monotonic() - last_success_monotonic > 86400),
        "catalog_limit": 40,
    }

async def probe_provider(name: str) -> Dict[str, Any]:
    provider = PROVIDERS[name]
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(5.0, connect=3.0)
        ) as client:
            response = await client.get(
                provider["url"] + "/models",
                headers={"Authorization": "Bearer " + provider["key"]},
            )
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        if response.is_success:
            status, detail = "healthy", "Provider API reachable"
        elif response.status_code == 429:
            status, detail = "degraded", "Provider rate limited the health check"
        elif response.status_code in (401, 403):
            status, detail = "unhealthy", "Provider rejected the configured credential"
        else:
            status, detail = "unhealthy", f"Provider returned HTTP {response.status_code}"
    except httpx.TimeoutException:
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        status, detail = "unhealthy", "Provider health check timed out"
    except httpx.RequestError:
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        status, detail = "unhealthy", "Provider API could not be reached"

    circuit = circuits.get(name, {})
    opened_until = float(circuit.get("opened_until", 0.0))
    if opened_until > time.monotonic():
        circuit_status = "open"
    elif opened_until:
        circuit_status = "half_open"
    else:
        circuit_status = "closed"
    return {
        "provider": name,
        "status": status,
        "detail": detail,
        "latency_ms": latency_ms,
        "circuit": circuit_status,
    }


@router.get("/api/providers/health", include_in_schema=False)
async def provider_health(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: bool = Depends(require_public_read),
):
    start, end = _validated_time_range(start_time, end_time)
    results = await asyncio.gather(*(probe_provider(name) for name in PROVIDERS))
    with db() as c:
        for item in results:
            stats = c.execute(
                """SELECT COUNT(*) AS requests,
                          SUM(CASE WHEN error IS NOT NULL AND error<>'' THEN 1 ELSE 0 END) AS errors,
                          SUM(CASE WHEN fallback=1 THEN 1 ELSE 0 END) AS fallbacks,
                          AVG(latency_ms) AS avg_latency_ms
                   FROM traces WHERE provider=? AND created_at>=? AND created_at<?""",
                (item["provider"], start.isoformat(), end.isoformat()),
            ).fetchone()
            requests = int(stats["requests"] or 0)
            item["activity"] = {
                "requests": requests,
                "errors": int(stats["errors"] or 0),
                "fallbacks": int(stats["fallbacks"] or 0),
                "error_rate": round(int(stats["errors"] or 0) / requests, 4) if requests else 0,
                "avg_latency_ms": round(float(stats["avg_latency_ms"]), 1) if stats["avg_latency_ms"] is not None else None,
            }
    return {"window": f"{(end - start).total_seconds() / 3600:g}h", "window_start": start.isoformat(), "window_end": end.isoformat(), "providers": results}


class EvalTeamRequest(BaseModel):
    rpm: int = Field(default=60, ge=1, le=100000)
    budget_inr: float = Field(default=1000, gt=0)
    blocked_topics: List[str] = Field(default_factory=list)
    cache_threshold: float = Field(default=CACHE_THRESHOLD, ge=0.9, le=1)
    cache_ttl: int = Field(default=CACHE_TTL_SECONDS, ge=1, le=86400)

@router.post("/api/eval/team")
def create_eval_team(body: EvalTeamRequest = EvalTeamRequest()):
    if not EVAL_HOOKS_ENABLED:
        raise HTTPException(status_code=404, detail="Evaluation hooks are disabled.")
    if not key_issuance_enabled():
        raise HTTPException(status_code=503, detail="Team key issuance is paused.")
    raw_key = "tmt_" + secrets.token_urlsafe(32)
    team_name = "evaluation-" + secrets.token_hex(8)
    with db() as c:
        cursor = c.execute(
            "INSERT INTO teams(name,rpm,budget_inr,budget_tokens,routing,blocked_topics,cache_threshold,cache_ttl,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (team_name, body.rpm, body.budget_inr, 0, "cheapest",
             json.dumps(body.blocked_topics), body.cache_threshold, body.cache_ttl, utc_now()),
        )
        team_id = cursor.lastrowid
        key_cursor = c.execute(
            "INSERT INTO api_keys(team_id,key_hash,label,rpm,created_at) VALUES(?,?,?,?,?)",
            (team_id, key_digest(raw_key), "evaluation-key", body.rpm, utc_now()),
        )
        record_audit_event(c, "system", "eval_team.created", "team", team_id, {"source": "evaluation_hook"})
        record_audit_event(c, "system", "api_key.created", "api_key", key_cursor.lastrowid, {"team_id": team_id, "source": "evaluation_hook", "rpm": body.rpm})
    get_team_key("Bearer " + raw_key)
    return {"api_key": raw_key}

def _validated_time_range(start_time: Optional[str], end_time: Optional[str]):
    try:
        return parse_time_range(start_time, end_time)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/api/metrics")
def metrics(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: Any = Depends(require_public_read),
):
    start, end = _validated_time_range(start_time, end_time)
    start_value, end_value = start.isoformat(), end.isoformat()
    with db() as c:
        rows = c.execute(
            """SELECT latency_ms, error, cost_inr, team_id, cache_hit, created_at FROM traces
               WHERE created_at >= ? AND created_at < ? ORDER BY created_at""",
            (start_value, end_value),
        ).fetchall()
        teams = c.execute("SELECT id,name,used_inr,used_tokens,budget_inr,budget_tokens FROM teams").fetchall()
    latencies = sorted(float(row["latency_ms"]) for row in rows)

    spend = {}
    spend_by_team = {}
    for team in teams:
        spend_by_team[str(team["id"])] = {
            "team_id": int(team["id"]),
            "team_name": str(team["name"]),
            "spend_inr": 0.0,
        }
    for row in rows:
        team_id = str(row["team_id"])
        cost = float(row["cost_inr"])
        spend[team_id] = spend.get(team_id, 0.0) + cost
        if team_id not in spend_by_team:
            spend_by_team[team_id] = {
                "team_id": int(row["team_id"]),
                "team_name": f"Team #{row['team_id']}",
                "spend_inr": 0.0,
            }
        spend_by_team[team_id]["spend_inr"] += cost

    bucket_count = 24
    window_seconds = (end - start).total_seconds()
    bucket_seconds = window_seconds / bucket_count
    series = [
        {"label": (start + (end - start) * index / bucket_count).isoformat(),
         "requests": 0, "errors": 0, "spend_inr": 0.0}
        for index in range(bucket_count)
    ]
    for row in rows:
        created = datetime.fromisoformat(str(row["created_at"]).replace("Z", "+00:00"))
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        index = int((created.astimezone(timezone.utc) - start).total_seconds() / bucket_seconds)
        index = min(bucket_count - 1, max(0, index))
        point = series[index]
        point["requests"] += 1
        point["errors"] += int(bool(row["error"]))
        point["spend_inr"] += float(row["cost_inr"])
    for point in series:
        point["spend_inr"] = round(point["spend_inr"], 6)
    cache_total = len(rows)
    cache_hits = sum(int(bool(row["cache_hit"])) for row in rows)
    return {
        "window_start": start_value, "window_end": end_value,
        "requests": len(rows), "p50_ms": _percentile(latencies, 0.50), "p95_ms": _percentile(latencies, 0.95),
        "error_rate": round(sum(1 for row in rows if row["error"]) / len(rows), 4) if rows else 0,
        "spend_inr": round(sum(float(row["cost_inr"]) for row in rows), 6),
        "cache_hit_rate": round(cache_hits / cache_total, 4) if cache_total else 0,
        "trace_queue_drops": telemetry.trace_drops, "spend_by_team": spend,
        "spend_by_team_chart": sorted(
            spend_by_team.values(), key=lambda item: item["spend_inr"], reverse=True
        )[:8],
        "series": series,
        "teams": [dict(row) for row in teams],
    }



def _audit_event_summary(action: str, metadata: Dict[str, Any]) -> str:
    labels = {
        "team.created": "Created a team",
        "team.updated": "Updated team settings",
        "api_key.created": "Created an API key",
        "api_key.revoked": "Revoked an API key",
        "prompt.version_created": "Saved a prompt version",
        "prompt.promoted": "Promoted a prompt version",
        "evaluation.started": "Started an evaluation",
        "mcp.tool_executed": "Executed an MCP analytics tool",
        "gateway.paused": "Paused gateway traffic",
        "gateway.enabled": "Enabled gateway traffic",
        "api_keys.disabled_all": "Disabled all API keys",
    }
    return labels.get(action, action.replace(".", " ").replace("_", " ").capitalize())


@router.get("/api/audit")
def list_audit_events(
    limit: int = 50,
    offset: int = 0,
    q: str = "",
    action: str = "",
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: bool = Depends(require_public_read),
):
    start, end = _validated_time_range(start_time, end_time)
    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    clauses = ["created_at >= ?", "created_at < ?"]
    params = [start.isoformat(), end.isoformat()]
    if action:
        clauses.append("action LIKE ?")
        params.append(action[:80] + "%")
    if q.strip():
        pattern = "%" + q.strip()[:200] + "%"
        clauses.append(
            "(action LIKE ? OR actor LIKE ? OR resource_type LIKE ? "
            "OR resource_id LIKE ? OR CAST(metadata AS TEXT) LIKE ?)"
        )
        params.extend([pattern] * 5)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    with db() as c:
        rows = c.execute(
            "SELECT id,actor,action,resource_type,resource_id,metadata,created_at "
            "FROM audit_events" + where + " ORDER BY id DESC LIMIT ? OFFSET ?",
            (*params, limit, offset),
        ).fetchall()
        total = c.execute("SELECT COUNT(*) FROM audit_events" + where, params).fetchone()[0]
    events = []
    for row in rows:
        item = dict(row)
        try:
            raw_metadata = json.loads(item["metadata"] or "{}")
        except (TypeError, ValueError):
            raw_metadata = {}
        allowed = {
            "routing", "rpm", "team_id", "changed_fields", "version",
            "dataset", "prompt", "providers", "versions", "outcome",
            "enabled", "disabled_count", "start_time", "end_time",
        }
        item["metadata"] = {
            key: value for key, value in raw_metadata.items()
            if key in allowed and isinstance(value, (str, int, float, bool, list, type(None)))
        }
        item["summary"] = _audit_event_summary(item["action"], item["metadata"])
        events.append(item)
    return {"events": events, "total": int(total), "limit": limit, "offset": offset}



def _diagnostic_error_category(error: str, provider_selected: bool) -> str:
    value = error.lower()
    if any(token in value for token in ("invalid api key", "unauthorized", "authentication")):
        return "authentication"
    if any(token in value for token in ("validation", "invalid request", "unsupported_model", "422")):
        return "request_validation"
    if any(token in value for token in ("rate limit", "too many requests", "429")):
        return "rate_limited"
    if any(token in value for token in ("timeout", "timed out")):
        return "timeout"
    if any(token in value for token in ("circuit", "unavailable", "connection", "502", "503")):
        return "provider_unavailable" if provider_selected else "gateway_or_route_unavailable"
    return "provider_error" if provider_selected else "rejected_before_provider_selection"


def _diagnostic_error_breakdown(rows: List[Any]) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for row in rows:
        category = _diagnostic_error_category(
            str(row["error"] or ""), bool(row["provider"])
        )
        counts[category] = counts.get(category, 0) + 1
    return counts


@router.get("/api/diagnostics/export")
def export_diagnostics(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: bool = Depends(require_public_read),
):
    now = datetime.now(timezone.utc)
    start, end = _validated_time_range(start_time, end_time)
    start_value, end_value = start.isoformat(), end.isoformat()
    with db() as c:
        metrics_row = c.execute(
            """SELECT COUNT(*) AS requests,
                      SUM(CASE WHEN error IS NOT NULL AND error<>'' THEN 1 ELSE 0 END) AS errors,
                      AVG(latency_ms) AS avg_latency_ms,
                      SUM(cost_inr) AS spend_inr,
                      SUM(CASE WHEN fallback=1 THEN 1 ELSE 0 END) AS fallbacks
               FROM traces WHERE created_at>=? AND created_at<?""",
            (start_value, end_value),
        ).fetchone()
        recent_errors = c.execute(
            """SELECT provider,latency_ms,error FROM traces
               WHERE error IS NOT NULL AND error<>'' AND created_at>=? AND created_at<?
               ORDER BY created_at DESC LIMIT 20""",
            (start_value, end_value),
        ).fetchall()
    requests = int(metrics_row["requests"] or 0)
    errors = int(metrics_row["errors"] or 0)
    return {
        "generated_date": now.date().isoformat(),
        "window": f"{(end - start).total_seconds() / 3600:g}h",
        "window_start": start_value,
        "window_end": end_value,
        "service": {
            "name": "Tomato AI Gateway",
            "gateway": gateway_status(),
            "storage_configured": bool(DATABASE_URL),
            "eval_hooks_enabled": EVAL_HOOKS_ENABLED,
            "shadow_enabled": bool(SHADOW_PROVIDER),
            "configured_providers": sorted(PROVIDERS),
            "trace_queue_drops": telemetry.trace_drops,
        },
        "usage": {
            "requests": requests, "errors": errors,
            "error_rate": round(errors / requests, 4) if requests else 0,
            "avg_latency_ms": round(float(metrics_row["avg_latency_ms"]), 1) if metrics_row["avg_latency_ms"] is not None else None,
            "spend_inr": round(float(metrics_row["spend_inr"] or 0), 6),
            "fallbacks": int(metrics_row["fallbacks"] or 0),
        },
        "error_breakdown": _diagnostic_error_breakdown(recent_errors),
        "recent_errors": [
            {
                "provider": row["provider"] or "not_selected",
                "stage": "before_provider_selection" if not row["provider"] else "provider_request",
                "category": _diagnostic_error_category(str(row["error"] or ""), bool(row["provider"])),
                "latency_ms": round(float(row["latency_ms"]), 1),
            }
            for row in recent_errors
        ],
        "redactions": ["API keys", "provider credentials", "prompts", "request and response bodies", "raw error messages", "trace identifiers", "exact timestamps", "team and key inventory", "database schema details"],
    }

@router.get("/api/ab/metrics")
def ab_metrics(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: Any = Depends(require_public_read),
):
    start, end = _validated_time_range(start_time, end_time)
    with db() as c:
        rows = c.execute(
            """SELECT ab_arm,latency_ms,cost_inr,error FROM traces
               WHERE ab_arm IS NOT NULL AND created_at>=? AND created_at<?""",
            (start.isoformat(), end.isoformat()),
        ).fetchall()
    arms = {}
    for row in rows:
        arm = str(row["ab_arm"])
        aggregate = arms.setdefault(arm, {"requests": 0, "errors": 0, "spend_inr": 0.0, "latencies": []})
        aggregate["requests"] += 1
        aggregate["errors"] += int(bool(row["error"]))
        aggregate["spend_inr"] += float(row["cost_inr"])
        aggregate["latencies"].append(float(row["latency_ms"]))
    result = {}
    for arm, aggregate in arms.items():
        latencies = sorted(aggregate.pop("latencies"))
        count = aggregate["requests"]
        result[arm] = {
            **aggregate,
            "error_rate": round(aggregate["errors"] / count, 4) if count else 0,
            "spend_inr": round(aggregate["spend_inr"], 6),
            "p50_ms": _percentile(latencies, 0.50),
            "p95_ms": _percentile(latencies, 0.95),
        }
    return {"window_start": start.isoformat(), "window_end": end.isoformat(), "arms": result}

@router.get("/api/shadow/metrics")
def shadow_metrics(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: Any = Depends(require_public_read),
):
    start, end = _validated_time_range(start_time, end_time)
    with db() as c:
        aggregate = c.execute(
            """SELECT COUNT(*) AS comparisons,AVG(similarity) AS mean_similarity,
                      COALESCE(SUM(cost_inr),0) AS spend_inr
               FROM shadow_traces WHERE created_at>=? AND created_at<?""",
            (start.isoformat(), end.isoformat()),
        ).fetchone()
        rows = c.execute(
            """SELECT id,team_id,primary_provider,shadow_provider,shadow_model,similarity,latency_ms,
                      input_tokens,output_tokens,cost_inr,error,created_at
               FROM shadow_traces WHERE created_at>=? AND created_at<?
               ORDER BY created_at DESC LIMIT 100""",
            (start.isoformat(), end.isoformat()),
        ).fetchall()
    comparisons = [dict(row) for row in rows]
    return {
        "enabled": bool(SHADOW_PROVIDER and SHADOW_SAMPLE_RATE),
        "candidate_provider": SHADOW_PROVIDER or None,
        "candidate_model": SHADOW_MODEL or None,
        "sample_rate": SHADOW_SAMPLE_RATE,
        "window_start": start.isoformat(),
        "window_end": end.isoformat(),
        "comparisons": int(aggregate["comparisons"] or 0),
        "mean_similarity": (
            round(float(aggregate["mean_similarity"]), 4)
            if aggregate["mean_similarity"] is not None else None
        ),
        "shadow_spend_inr": round(float(aggregate["spend_inr"] or 0), 6),
        "recent_comparisons": comparisons,
    }

@router.get("/api/traces")
def get_traces(
    limit: int = 100,
    offset: int = 0,
    sort_by: str = "created_at",
    direction: str = "desc",
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    _: Any = Depends(require_public_read),
):
    sort_columns = {
        "created_at": "created_at",
        "team_id": "team_id",
        "route": "route",
        "provider": "provider",
        "input_tokens": "input_tokens",
        "output_tokens": "output_tokens",
        "cost_inr": "cost_inr",
        "latency_ms": "latency_ms",
        "error": "error",
    }
    if sort_by not in sort_columns:
        raise HTTPException(status_code=422, detail="Unsupported trace sort field.")
    if direction not in {"asc", "desc"}:
        raise HTTPException(status_code=422, detail="Trace sort direction must be asc or desc.")
    if offset < 0:
        raise HTTPException(status_code=422, detail="Trace offset cannot be negative.")
    start, end = _validated_time_range(start_time, end_time)
    with db() as c:
        rows = c.execute(
            """SELECT id,team_id,route,provider,input_tokens,output_tokens,cost_inr,latency_ms,
               cache_hit,fallback,ab_arm,error,route_log,created_at FROM traces
               WHERE created_at>=? AND created_at<? ORDER BY """
            + sort_columns[sort_by]
            + (" ASC" if direction == "asc" else " DESC")
            + ", id DESC LIMIT ? OFFSET ?",
            (
                start.isoformat(),
                end.isoformat(),
                max(1, min(limit, 500)),
                offset,
            ),
        ).fetchall()
    return [dict(row) for row in rows]

class TeamUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    rpm: Optional[int] = Field(default=None, ge=1, le=100000)
    budget_inr: Optional[float] = Field(default=None, gt=0)
    budget_tokens: Optional[int] = Field(default=None, ge=0)
    routing: Optional[str] = None
    blocked_topics: Optional[List[str]] = None
    cache_threshold: Optional[float] = Field(default=None, ge=0.9, le=1)
    cache_ttl: Optional[int] = Field(default=None, ge=1, le=86400)
    ab_provider: Optional[str] = None
    ab_percent: Optional[int] = Field(default=None, ge=0, le=100)

@router.get("/api/teams")
def list_teams(_: bool = Depends(require_public_read)):
    with db() as c:
        return [dict(row) for row in c.execute(
            "SELECT id,name,rpm,budget_inr,budget_tokens,routing,blocked_topics,cache_threshold,cache_ttl,ab_provider,ab_percent,used_inr,used_tokens FROM teams"
        )]

@router.patch("/api/teams/{team_id}")
def update_team(team_id: int, update: TeamUpdate, is_admin: bool = Depends(require_team_access)):
    values = update.dict(exclude_unset=True)
    if "name" in values:
        values["name"] = values["name"].strip()
        if not values["name"]:
            raise HTTPException(status_code=422, detail="Team name cannot be empty.")
    if "routing" in values and values["routing"] not in ("cheapest", "fastest", "best_quality"):
        raise HTTPException(status_code=422, detail="routing must be cheapest, fastest, or best_quality.")
    if values.get("ab_provider") is not None and values["ab_provider"] not in PROVIDERS:
        raise HTTPException(status_code=422, detail="ab_provider must name a configured provider.")
    if "ab_provider" in values and values["ab_provider"] is None:
        if int(values.get("ab_percent", 0) or 0) > 0:
            raise HTTPException(status_code=422, detail="A disabled A/B candidate cannot receive traffic.")
        values["ab_percent"] = 0
    elif values.get("ab_percent", 0) and values.get("ab_provider") is None:
        with db() as c:
            current = c.execute(
                "SELECT ab_provider FROM teams WHERE id=?", (team_id,)
            ).fetchone()
        if not current or not current["ab_provider"]:
            raise HTTPException(status_code=422, detail="Set ab_provider before enabling an A/B percentage.")
    if "blocked_topics" in values:
        values["blocked_topics"] = json.dumps(values["blocked_topics"])
    if not values:
        raise HTTPException(status_code=400, detail="No team fields were supplied.")
    assignments = ",".join(name + "=?" for name in values)
    with db() as c:
        if "name" in values:
            lock_team_name_writes(c)
            duplicate = c.execute(
                "SELECT id FROM teams WHERE lower(trim(name))=lower(trim(?)) AND id<>?",
                (values["name"], team_id),
            ).fetchone()
            if duplicate:
                raise HTTPException(
                    status_code=409,
                    detail="A team with this name already exists.",
                )
        cursor = c.execute("UPDATE teams SET " + assignments + " WHERE id=?", list(values.values()) + [team_id])
        if not cursor.rowcount:
            raise HTTPException(status_code=404, detail="Team not found.")
        record_audit_event(c, "admin" if is_admin else "public", "team.updated", "team", team_id, {"changed_fields": sorted(values)})
    invalidate_team_key_cache(team_id=team_id)
    return {"updated": team_id}

class TeamCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    rpm: int = Field(default=60, ge=1, le=100000)
    budget_inr: float = Field(default=1000, gt=0)
    budget_tokens: int = Field(default=0, ge=0)
    routing: str = "cheapest"
    blocked_topics: List[str] = Field(default_factory=list)
    cache_threshold: float = Field(default=CACHE_THRESHOLD, ge=0.9, le=1)
    cache_ttl: int = Field(default=CACHE_TTL_SECONDS, ge=1, le=86400)
    ab_provider: Optional[str] = None
    ab_percent: int = Field(default=0, ge=0, le=100)

@router.post("/api/teams")
def create_team(body: TeamCreate, is_admin: bool = Depends(require_public_app)):
    if not key_issuance_enabled():
        raise HTTPException(status_code=503, detail="Team key issuance is paused.")
    if body.routing not in ("cheapest", "fastest", "best_quality"):
        raise HTTPException(status_code=422, detail="Unsupported routing policy.")
    if body.ab_provider is not None and body.ab_provider not in PROVIDERS:
        raise HTTPException(status_code=422, detail="ab_provider must name a configured provider.")
    if body.ab_percent and not body.ab_provider:
        raise HTTPException(status_code=422, detail="Set ab_provider before enabling an A/B percentage.")
    team_name = body.name.strip()
    if not team_name:
        raise HTTPException(status_code=422, detail="Team name cannot be empty.")
    raw_key = "tmt_" + secrets.token_urlsafe(32)
    with db() as c:
        lock_team_name_writes(c)
        duplicate = c.execute(
            "SELECT id FROM teams WHERE lower(trim(name))=lower(trim(?))",
            (team_name,),
        ).fetchone()
        if duplicate:
            raise HTTPException(
                status_code=409,
                detail="A team with this name already exists.",
            )
        cursor = c.execute(
            "INSERT INTO teams(name,rpm,budget_inr,budget_tokens,routing,blocked_topics,cache_threshold,cache_ttl,ab_provider,ab_percent,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (team_name, body.rpm, body.budget_inr, body.budget_tokens, body.routing,
             json.dumps(body.blocked_topics), body.cache_threshold, body.cache_ttl,
             body.ab_provider, body.ab_percent, utc_now()),
        )
        team_id = cursor.lastrowid
        key_cursor = c.execute(
            "INSERT INTO api_keys(team_id,key_hash,label,rpm,created_at) VALUES(?,?,?,?,?)",
            (team_id, key_digest(raw_key), "initial-key", body.rpm, utc_now()),
        )
        record_audit_event(c, "admin" if is_admin else "public", "team.created", "team", team_id, {"routing": body.routing})
        record_audit_event(c, "admin" if is_admin else "public", "api_key.created", "api_key", key_cursor.lastrowid, {"team_id": team_id, "rpm": body.rpm})
    get_team_key("Bearer " + raw_key)
    return {"team_id": team_id, "api_key": raw_key, "key_id": key_cursor.lastrowid}

class KeyCreate(BaseModel):
    label: str = "team-key"
    rpm: Optional[int] = Field(default=None, ge=1, le=100000)

@router.get("/api/teams/{team_id}/keys")
def list_team_keys(team_id: int, _: Any = Depends(require_public_read)):
    with db() as c:
        rows = c.execute(
            "SELECT id,label,rpm,active,created_at FROM api_keys WHERE team_id=? ORDER BY id",
            (team_id,),
        ).fetchall()
    return [dict(row) for row in rows]

@router.get("/api/teams/{team_id}/access")
def verify_team_access(team_id: int, _: bool = Depends(require_team_access)):
    return {"connected": True, "team_id": team_id}


class OrderImportRecord(BaseModel):
    order_id: str = Field(min_length=1, max_length=100)
    item: str = Field(min_length=1, max_length=240)
    status: str = Field(min_length=1, max_length=80)
    amount: Optional[float] = Field(default=None, ge=0)
    currency: str = Field(default="INR", min_length=3, max_length=3)

    class Config:
        extra = "forbid"


class OrderImportRequest(BaseModel):
    orders: List[OrderImportRecord] = Field(min_items=1, max_items=500)


@router.get("/api/teams/{team_id}/orders/status")
def team_orders_status(team_id: int, _: bool = Depends(require_team_access)):
    with db() as c:
        row = c.execute(
            "SELECT COUNT(*) AS order_count, MAX(updated_at) AS last_updated FROM orders WHERE team_id=?",
            (team_id,),
        ).fetchone()
    return {
        "ready": True,
        "has_orders": int(row["order_count"] or 0) > 0,
        "order_count": int(row["order_count"] or 0),
        "last_updated": row["last_updated"],
        "source": "Tomato team orders database",
    }


@router.get("/api/teams/{team_id}/orders")
def list_team_orders(team_id: int, _: bool = Depends(require_team_access)):
    with db() as c:
        rows = c.execute(
            """SELECT order_id,item,status,amount,currency,updated_at
               FROM orders WHERE team_id=? ORDER BY updated_at DESC LIMIT 100""",
            (team_id,),
        ).fetchall()
    return {"orders": [dict(row) for row in rows]}


@router.post("/api/teams/{team_id}/orders/import")
def import_team_orders(
    team_id: int,
    body: OrderImportRequest,
    is_admin: bool = Depends(require_team_access),
):
    timestamp = utc_now()
    normalized = []
    seen = set()
    for order in body.orders:
        order_id = order.order_id.strip().upper()
        if not order_id or order_id.casefold() in seen:
            raise HTTPException(status_code=422, detail="Order IDs must be non-empty and unique within an import.")
        seen.add(order_id.casefold())
        normalized.append((
            team_id, order_id, order.item.strip(), order.status.strip(),
            order.amount, order.currency.upper(), timestamp, timestamp,
        ))
    with db() as c:
        if not c.execute("SELECT 1 FROM teams WHERE id=?", (team_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Team not found.")
        for record in normalized:
            c.execute(
                """INSERT INTO orders(team_id,order_id,item,status,amount,currency,created_at,updated_at)
                   VALUES(?,?,?,?,?,?,?,?)
                   ON CONFLICT(team_id,order_id) DO UPDATE SET
                     item=excluded.item,status=excluded.status,amount=excluded.amount,
                     currency=excluded.currency,updated_at=excluded.updated_at""",
                record,
            )
        record_audit_event(
            c, "admin" if is_admin else "public", "orders.imported", "orders",
            metadata={"team_id": team_id, "record_count": len(normalized)},
        )
    return {"imported": len(normalized), "team_id": team_id, "updated_at": timestamp}


@router.post("/api/teams/{team_id}/keys")
def create_team_key(team_id: int, body: KeyCreate, is_admin: bool = Depends(require_team_access)):
    if not key_issuance_enabled():
        raise HTTPException(status_code=503, detail="Team key issuance is paused.")
    raw_key = "tmt_" + secrets.token_urlsafe(32)
    with db() as c:
        team = c.execute("SELECT rpm FROM teams WHERE id=?", (team_id,)).fetchone()
        if not team:
            raise HTTPException(status_code=404, detail="Team not found.")
        rpm = min(body.rpm or team["rpm"], team["rpm"])
        cursor = c.execute(
            "INSERT INTO api_keys(team_id,key_hash,label,rpm,created_at) VALUES(?,?,?,?,?)",
            (team_id, key_digest(raw_key), body.label, rpm, utc_now()),
        )
        record_audit_event(c, "admin" if is_admin else "public", "api_key.created", "api_key", cursor.lastrowid, {"team_id": team_id, "rpm": rpm})
    get_team_key("Bearer " + raw_key)
    return {"id": cursor.lastrowid, "api_key": raw_key}

@router.delete("/api/teams/{team_id}/keys/{key_id}")
def revoke_team_key(team_id: int, key_id: int, is_admin: bool = Depends(require_team_access)):
    with db() as c:
        cursor = c.execute("DELETE FROM api_keys WHERE id=? AND team_id=?", (key_id, team_id))
        if cursor.rowcount:
            record_audit_event(c, "admin" if is_admin else "public", "api_key.revoked", "api_key", key_id, {"team_id": team_id})
    if not cursor.rowcount:
        raise HTTPException(status_code=404, detail="API key not found.")
    invalidate_team_key_cache(key_id=key_id)
    clear_rate_limit(key_id)
    return {"revoked": key_id}

class PromptRequest(BaseModel):
    template: str

@router.post("/api/prompts/{name}")
def create_prompt(name: str, prompt: PromptRequest, is_admin: bool = Depends(require_public_app)):
    if not name.strip() or len(name) > 100:
        raise HTTPException(status_code=422, detail="Prompt name must be 1-100 characters.")
    with db() as c:
        version = c.execute("SELECT COALESCE(MAX(version),0)+1 FROM prompts WHERE name=?", (name,)).fetchone()[0]
        c.execute(
            "INSERT INTO prompts(name,version,template,created_at) VALUES(?,?,?,?)",
            (name, version, prompt.template, utc_now()),
        )
        record_audit_event(c, "admin" if is_admin else "public", "prompt.version_created", "prompt", name, {"version": int(version)})
    return {"name": name, "version": version}

@router.get("/api/prompts")
def list_prompt_names(_: bool = Depends(require_public_read)):
    with db() as c:
        return {
            "prompts": [
                row["name"] for row in c.execute(
                    "SELECT DISTINCT name FROM prompts ORDER BY name"
                )
            ]
        }

@router.get("/api/prompts/{name}")
def list_prompts(name: str, _: bool = Depends(require_public_read)):
    with db() as c:
        return [dict(row) for row in c.execute(
            "SELECT p.name,p.version,p.template,p.created_at,a.promoted_at AS last_promoted_at,"
            "CASE WHEN a.version=p.version THEN 1 ELSE 0 END AS active "
            "FROM prompts p LEFT JOIN active_prompts a ON a.name=p.name WHERE p.name=? ORDER BY p.version",
            (name,),
        )]

@router.post("/api/prompts/{name}/{version}/promote")
def promote_prompt(name: str, version: int, is_admin: bool = Depends(require_public_app)):
    with db() as c:
        if not c.execute("SELECT 1 FROM prompts WHERE name=? AND version=?", (name, version)).fetchone():
            raise HTTPException(status_code=404, detail="Unknown prompt version.")
        c.execute(
            "INSERT OR REPLACE INTO active_prompts(name,version,promoted_at) VALUES(?,?,?)",
            (name, version, utc_now()),
        )
        record_audit_event(c, "admin" if is_admin else "public", "prompt.promoted", "prompt", name, {"version": version})
    return {"name": name, "version": version, "promoted": True}

class EvalCase(BaseModel):
    prompt: str
    expected: str


class EvalDatasetRequest(BaseModel):
    cases: List[EvalCase]


@router.put("/api/eval/datasets/{name}")
def save_eval_dataset(name: str, dataset: EvalDatasetRequest, is_admin: bool = Depends(require_public_app)):
    if not name.strip() or len(name) > 100 or not dataset.cases:
        raise HTTPException(status_code=422, detail="Dataset name and at least one case are required.")
    with db() as c:
        c.execute(
            "INSERT OR REPLACE INTO eval_datasets(name,cases,updated_at) VALUES(?,?,?)",
            (name, json.dumps([case.dict() for case in dataset.cases]), utc_now()),
        )
        record_audit_event(c, "admin" if is_admin else "public", "eval_dataset.saved", "eval_dataset", name, {"case_count": len(dataset.cases)})
    return {"name": name, "cases": len(dataset.cases)}


@router.get("/api/eval/datasets/{name}")
def get_eval_dataset(name: str, _: Any = Depends(require_public_read)):
    with db() as c:
        row = c.execute("SELECT cases,updated_at FROM eval_datasets WHERE name=?", (name,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Evaluation dataset not found.")
    return {"name": name, "cases": json.loads(row["cases"]), "updated_at": row["updated_at"]}


class EvalRun(BaseModel):
    cases: List[EvalCase] = Field(default_factory=list)
    dataset: Optional[str] = None
    models: List[str]
    versions: List[int]
    name: str

async def _call_eval_provider(provider: str, payload: Dict[str, Any]):
    """Retry one transient provider failure without silently switching providers."""
    last_timeout = None
    for attempt in range(2):
        try:
            response, client = await asyncio.wait_for(
                call_provider(provider, payload), timeout=45.0
            )
        except (asyncio.TimeoutError, httpx.TimeoutException) as error:
            last_timeout = error
            if attempt == 0:
                await asyncio.sleep(0.75)
                continue
            model = PROVIDERS[provider].get("model", "configured default")
            raise RuntimeError(
                "Provider " + provider + " (model " + str(model)
                + ") timed out after 2 attempts (45 seconds each)."
            ) from error
        if response.status_code in (408, 425, 429) or response.status_code >= 500:
            if attempt == 0:
                await response.aclose()
                await close_provider_client(client)
                await asyncio.sleep(0.75)
                continue
        return response, client
    model = PROVIDERS[provider].get("model", "configured default")
    raise RuntimeError(
        "Provider " + provider + " (model " + str(model) + ") request timed out."
    ) from last_timeout


async def run_eval(ident: int, run: EvalRun):
    results = []
    try:
        with db() as c:
            c.execute("UPDATE eval_runs SET status='running' WHERE id=? AND status='queued'", (ident,))
        cases = run.cases
        if run.dataset:
            with db() as c:
                dataset = c.execute(
                    "SELECT cases FROM eval_datasets WHERE name=?", (run.dataset,)
                ).fetchone()
            if not dataset:
                raise ValueError("Evaluation dataset not found: " + run.dataset)
            cases = [EvalCase(**case) for case in json.loads(dataset["cases"])]
        with db() as c:
            templates = {
                row["version"]: row["template"]
                for row in c.execute("SELECT version,template FROM prompts WHERE name=?", (run.name,))
            }
        for version in run.versions:
            if version not in templates:
                raise ValueError("Unknown prompt version " + str(version))
            for model in run.models:
                if model not in PROVIDERS:
                    raise ValueError("Provider is not configured: " + model)
                for case in cases:
                    prompt = redact_text(case.prompt)
                    system = templates[version].replace("{input}", prompt)
                    payload = {"model": "auto", "messages": [{"role": "system", "content": system},
                                                              {"role": "user", "content": prompt}]}
                    started = time.monotonic()
                    try:
                        response, client = await _call_eval_provider(model, payload)
                    except Exception as error:
                        detail = redact_text(str(error)).strip()[:240] or error.__class__.__name__
                        raise RuntimeError("Provider " + model + " (model " + str(PROVIDERS[model].get("model", "configured default")) + ") request failed: " + detail) from error
                    try:
                        if response.status_code >= 400:
                            detail = ""
                            try:
                                body = response.json()
                                error_value = body.get("error", body) if isinstance(body, dict) else body
                                detail = error_value.get("message", str(error_value)) if isinstance(error_value, dict) else str(error_value)
                            except Exception:
                                detail = response.text[:240]
                            detail = redact_text(str(detail)).strip()[:240] or "No error detail returned"
                            raise RuntimeError("Provider " + model + " (model " + str(PROVIDERS[model].get("model", "configured default")) + ") returned HTTP " + str(response.status_code) + ": " + detail)
                        data = response.json()
                        answer = data["choices"][0]["message"].get("content") or ""
                        usage = data.get("usage") or {}
                        results.append({
                            "version": version, "provider": model,
                            "correct": case.expected.casefold() in answer.casefold(),
                            "latency_ms": round((time.monotonic() - started) * 1000, 2),
                            "cost_inr": round(provider_cost(model, usage), 8),
                            "usage": usage,
                        })
                        with db() as c:
                            c.execute(
                                "UPDATE eval_runs SET result=? WHERE id=? AND status='running'",
                                (json.dumps(results), ident),
                            )
                    except Exception as error:
                        if str(error).startswith("Provider "):
                            raise
                        detail = redact_text(str(error)).strip()[:240] or error.__class__.__name__
                        raise RuntimeError("Provider " + model + " (model " + str(PROVIDERS[model].get("model", "configured default")) + ") returned an invalid response: " + detail) from error
                    finally:
                        await response.aclose()
                        await close_provider_client(client)
        with db() as c:
            c.execute("UPDATE eval_runs SET status='completed',result=? WHERE id=?",
                      (json.dumps(results), ident))
    except Exception as error:
        detail = redact_text(str(error)).strip()[:500] or error.__class__.__name__
        with db() as c:
            c.execute(
                "UPDATE eval_runs SET status='failed',error=?,result=? WHERE id=?",
                (detail, json.dumps(results), ident),
            )

async def run_eval_with_timeout(ident: int, run: EvalRun):
    try:
        await asyncio.wait_for(run_eval(ident, run), timeout=165.0)
    except asyncio.TimeoutError:
        with db() as c:
            c.execute(
                "UPDATE eval_runs SET status='failed',error=? WHERE id=? AND status IN ('queued','running')",
                ("Evaluation exceeded the server time limit. Completed provider results, if any, are preserved below.", ident),
            )

@router.post("/api/evals")
async def evaluate(run: EvalRun, is_admin: bool = Depends(require_public_app)):
    if (not run.cases and not run.dataset) or not run.models or not run.versions:
        raise HTTPException(status_code=422, detail="Provide cases or a dataset, models, and prompt versions.")
    if run.cases and run.dataset:
        raise HTTPException(status_code=422, detail="Use either inline cases or a saved dataset, not both.")
    if len(run.models) < 2:
        raise HTTPException(status_code=422, detail="An evaluation requires at least two providers.")
    unknown = [name for name in run.models if name not in PROVIDERS]
    if unknown:
        raise HTTPException(status_code=422, detail="Provider(s) not configured: " + ", ".join(unknown))
    if run.dataset:
        with db() as c:
            dataset_row = c.execute("SELECT 1 FROM eval_datasets WHERE name=?", (run.dataset,)).fetchone()
        if not dataset_row:
            raise HTTPException(status_code=404, detail="Evaluation dataset not found: " + run.dataset)
    elif not run.cases:
        raise HTTPException(status_code=422, detail="Add at least one test input and expected answer.")
    preflight = await asyncio.gather(*(probe_provider(name) for name in dict.fromkeys(run.models)))
    unavailable = [item for item in preflight if item["status"] != "healthy"]
    if unavailable:
        details = "; ".join(item["provider"] + " (" + str(PROVIDERS[item["provider"]].get("model", "configured model")) + "): " + item["detail"] for item in unavailable)
        raise HTTPException(status_code=503, detail="Provider pre-flight failed: " + details)
    with db() as c:
        cursor = c.execute(
            "INSERT INTO eval_runs(name,status,result,created_at) VALUES(?,'queued','[]',?)",
            (run.name, utc_now()),
        )
        ident = cursor.lastrowid
        record_audit_event(c, "admin" if is_admin else "public", "evaluation.started", "evaluation", ident, {"prompt": run.name, "providers": sorted(set(run.models)), "versions": run.versions, "dataset": run.dataset})
    eval_tasks[ident] = asyncio.create_task(run_eval_with_timeout(ident, run))
    return {"id": ident, "status": "queued"}

@router.get("/api/evals/{ident}")
def eval_result(ident: int, _: Any = Depends(require_public_read)):
    task = eval_tasks.get(ident)
    with db() as c:
        row = c.execute("SELECT id,name,status,result,error,created_at FROM eval_runs WHERE id=?", (ident,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Evaluation not found.")
        if row["status"] in ("queued", "running") and (task is None or task.done()):
            message = "Evaluation worker is no longer available (the process may have restarted). Start a new comparison."
            c.execute("UPDATE eval_runs SET status='failed',error=? WHERE id=? AND status IN ('queued','running')", (message, ident))
            row = c.execute("SELECT id,name,status,result,error,created_at FROM eval_runs WHERE id=?", (ident,)).fetchone()
    return {**dict(row), "result": json.loads(row["result"])}


@router.delete("/api/evals/{ident}")
def cancel_eval(ident: int, _: Any = Depends(require_public_app)):
    with db() as c:
        row = c.execute("SELECT status FROM eval_runs WHERE id=?", (ident,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Evaluation not found.")
        if row["status"] in ("completed", "failed", "cancelled"):
            return {"id": ident, "status": row["status"]}
        task = eval_tasks.get(ident)
        if task and not task.done():
            task.cancel()
        c.execute("UPDATE eval_runs SET status='cancelled',error='Cancelled by user.' WHERE id=?", (ident,))
    return {"id": ident, "status": "cancelled"}
