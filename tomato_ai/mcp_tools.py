from typing import Any, Callable, Dict

from .storage import db


_RANGE_SCHEMA = {
    "type": "object",
    "properties": {
        "start_time": {"type": "string", "format": "date-time"},
        "end_time": {"type": "string", "format": "date-time"},
    },
    "additionalProperties": False,
}

TOOLS = [
    {
        "name": "tomato_top_spending_team",
        "description": "Find the team with the highest recorded provider spend in a UTC time range.",
        "inputSchema": _RANGE_SCHEMA,
    },
    {
        "name": "tomato_platform_summary",
        "description": "Summarize requests, errors, provider spend, and cache hits in a UTC time range.",
        "inputSchema": _RANGE_SCHEMA,
    },
    {
        "name": "tomato_cache_activity",
        "description": "Report semantic-cache hits, misses, request count, and hit rate in a UTC time range.",
        "inputSchema": _RANGE_SCHEMA,
    },
    {
        "name": "tomato_provider_usage",
        "description": "Break down requests, errors, tokens, spend, and latency by provider in a UTC time range.",
        "inputSchema": _RANGE_SCHEMA,
    },
    {
        "name": "tomato_error_summary",
        "description": "Summarize request errors and error counts by provider in a UTC time range.",
        "inputSchema": _RANGE_SCHEMA,
    },
]

TOOL_NAMES = frozenset(tool["name"] for tool in TOOLS)


def _window(start_time: str, end_time: str) -> Dict[str, str]:
    return {"start_time": start_time, "end_time": end_time}


def _top_spending_team(start_time: str, end_time: str) -> Dict[str, Any]:
    with db() as connection:
        row = connection.execute(
            """SELECT t.id,t.name,COALESCE(SUM(r.cost_inr),0) AS spend_inr
               FROM teams t LEFT JOIN traces r
                 ON r.team_id=t.id AND r.created_at>=? AND r.created_at<?
               GROUP BY t.id,t.name HAVING COALESCE(SUM(r.cost_inr),0)>0
               ORDER BY spend_inr DESC,t.id LIMIT 1""",
            (start_time, end_time),
        ).fetchone()
    return {
        "window": _window(start_time, end_time),
        "team": {"id": row["id"], "name": row["name"]} if row else None,
        "spend_inr": round(float(row["spend_inr"]), 6) if row else 0,
    }


def _platform_summary(start_time: str, end_time: str) -> Dict[str, Any]:
    with db() as connection:
        row = connection.execute(
            """SELECT COUNT(*) AS requests,
                      SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END) AS errors,
                      COALESCE(SUM(cost_inr),0) AS spend_inr,
                      SUM(CASE WHEN cache_hit=1 THEN 1 ELSE 0 END) AS cache_hits
               FROM traces WHERE created_at>=? AND created_at<?""",
            (start_time, end_time),
        ).fetchone()
    requests = int(row["requests"] or 0)
    errors = int(row["errors"] or 0)
    return {
        "window": _window(start_time, end_time),
        "requests": requests,
        "errors": errors,
        "error_rate": round(errors / requests, 4) if requests else 0,
        "spend_inr": round(float(row["spend_inr"] or 0), 6),
        "cache_hits": int(row["cache_hits"] or 0),
    }


def _cache_activity(start_time: str, end_time: str) -> Dict[str, Any]:
    with db() as connection:
        row = connection.execute(
            """SELECT COUNT(*) AS requests,
                      SUM(CASE WHEN cache_hit=1 THEN 1 ELSE 0 END) AS cache_hits
               FROM traces WHERE created_at>=? AND created_at<?""",
            (start_time, end_time),
        ).fetchone()
    requests = int(row["requests"] or 0)
    hits = int(row["cache_hits"] or 0)
    return {
        "window": _window(start_time, end_time),
        "requests": requests,
        "cache_hits": hits,
        "cache_misses": requests - hits,
        "hit_rate": round(hits / requests, 4) if requests else 0,
    }


def _provider_usage(start_time: str, end_time: str) -> Dict[str, Any]:
    with db() as connection:
        rows = connection.execute(
            """SELECT COALESCE(provider,'unknown') AS provider,
                      COUNT(*) AS requests,
                      SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END) AS errors,
                      COALESCE(SUM(input_tokens+output_tokens),0) AS tokens,
                      COALESCE(SUM(cost_inr),0) AS spend_inr,
                      AVG(latency_ms) AS avg_latency_ms
               FROM traces WHERE created_at>=? AND created_at<?
               GROUP BY COALESCE(provider,'unknown')
               ORDER BY spend_inr DESC,requests DESC,provider ASC""",
            (start_time, end_time),
        ).fetchall()
    providers = [
        {
            "provider": str(row["provider"]),
            "requests": int(row["requests"] or 0),
            "errors": int(row["errors"] or 0),
            "tokens": int(row["tokens"] or 0),
            "spend_inr": round(float(row["spend_inr"] or 0), 6),
            "avg_latency_ms": round(float(row["avg_latency_ms"] or 0), 2),
        }
        for row in rows
    ]
    return {"window": _window(start_time, end_time), "providers": providers}


def _error_summary(start_time: str, end_time: str) -> Dict[str, Any]:
    with db() as connection:
        totals = connection.execute(
            """SELECT COUNT(*) AS requests,
                      SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END) AS errors
               FROM traces WHERE created_at>=? AND created_at<?""",
            (start_time, end_time),
        ).fetchone()
        rows = connection.execute(
            """SELECT COALESCE(provider,'unknown') AS provider,COUNT(*) AS errors
               FROM traces WHERE created_at>=? AND created_at<? AND error IS NOT NULL
               GROUP BY COALESCE(provider,'unknown')
               ORDER BY errors DESC,provider ASC""",
            (start_time, end_time),
        ).fetchall()
    requests = int(totals["requests"] or 0)
    errors = int(totals["errors"] or 0)
    return {
        "window": _window(start_time, end_time),
        "requests": requests,
        "errors": errors,
        "error_rate": round(errors / requests, 4) if requests else 0,
        "providers": [
            {"provider": str(row["provider"]), "errors": int(row["errors"])}
            for row in rows
        ],
    }


_HANDLERS: Dict[str, Callable[[str, str], Dict[str, Any]]] = {
    "tomato_top_spending_team": _top_spending_team,
    "tomato_platform_summary": _platform_summary,
    "tomato_cache_activity": _cache_activity,
    "tomato_provider_usage": _provider_usage,
    "tomato_error_summary": _error_summary,
}


def execute_tool(name: str, start_time: str, end_time: str) -> Dict[str, Any]:
    handler = _HANDLERS.get(name)
    if handler is None:
        raise ValueError(f"Unknown MCP tool: {name}")
    return handler(start_time, end_time)
