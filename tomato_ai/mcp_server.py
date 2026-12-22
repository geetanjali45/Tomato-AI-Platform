import json
import logging
from typing import Any, Dict

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response

from .security import require_public_app
from .storage import db
from .time_ranges import parse_time_range

router = APIRouter()
logger = logging.getLogger(__name__)

TOOLS = [
    {
        "name": "tomato_top_spending_team",
        "description": (
            "Return the team with the highest recorded LLM spend in a UTC time range. "
            "Provide both start_time and end_time as ISO-8601 values, or omit both for "
            "the last 24 hours. The end time is exclusive."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "start_time": {"type": "string", "format": "date-time"},
                "end_time": {"type": "string", "format": "date-time"},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "tomato_platform_summary",
        "description": (
            "Summarize request count, failures, spend, and cache hits in a UTC time range. "
            "Provide both start_time and end_time as ISO-8601 values, or omit both for "
            "the last 24 hours. The end time is exclusive."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "start_time": {"type": "string", "format": "date-time"},
                "end_time": {"type": "string", "format": "date-time"},
            },
            "additionalProperties": False,
        },
    },
]


def _tool_result(value: Dict[str, Any]):
    return {
        "content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}],
        "isError": False,
    }


def _top_spending_team(start_time: str, end_time: str):
    with db() as connection:
        row = connection.execute(
            """SELECT t.id,t.name,COALESCE(SUM(r.cost_inr),0) AS spend_inr
               FROM teams t LEFT JOIN traces r
                 ON r.team_id=t.id AND r.created_at>=? AND r.created_at<?
               GROUP BY t.id,t.name HAVING COALESCE(SUM(r.cost_inr),0)>0
               ORDER BY spend_inr DESC,t.id LIMIT 1""",
            (start_time, end_time),
        ).fetchone()
    if not row:
        return {
            "window": {"start_time": start_time, "end_time": end_time},
            "team": None,
            "spend_inr": 0,
        }
    return {
        "window": {"start_time": start_time, "end_time": end_time},
        "team": {"id": row["id"], "name": row["name"]},
        "spend_inr": round(float(row["spend_inr"]), 6),
    }


def _platform_summary(start_time: str, end_time: str):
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
    return {
        "window": {"start_time": start_time, "end_time": end_time},
        "requests": requests,
        "errors": int(row["errors"] or 0),
        "error_rate": round(float(row["errors"] or 0) / requests, 4) if requests else 0,
        "spend_inr": round(float(row["spend_inr"] or 0), 6),
        "cache_hits": int(row["cache_hits"] or 0),
    }


@router.post("/mcp", include_in_schema=False)
async def mcp_endpoint(request: Request, _: Any = Depends(require_public_app)):
    try:
        message = await request.json()
    except (ValueError, json.JSONDecodeError):
        return JSONResponse(
            {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
            status_code=400,
        )
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return JSONResponse(
            {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request"}},
            status_code=400,
        )
    method = message.get("method")
    request_id = message.get("id")
    if method == "notifications/initialized":
        return Response(status_code=202)
    if method == "initialize":
        params = message.get("params") or {}
        if not isinstance(params, dict):
            params = {}
        version = params.get("protocolVersion")
        supported = {"2025-03-26", "2024-11-05"}
        protocol_version = version if version in supported else "2025-03-26"
        result = {
            "protocolVersion": protocol_version,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "tomato-ai-platform", "version": "1.0.0"},
        }
        return JSONResponse({"jsonrpc": "2.0", "id": request_id, "result": result})
    if method == "tools/list":
        return JSONResponse({
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {"tools": TOOLS},
        })
    if method == "tools/call":
        params = message.get("params") or {}
        if not isinstance(params, dict):
            return JSONResponse({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {"code": -32602, "message": "Tool parameters must be an object"},
            })
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if not isinstance(arguments, dict):
            return JSONResponse({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {"code": -32602, "message": "Tool arguments must be an object"},
            })
        if name not in {"tomato_top_spending_team", "tomato_platform_summary"}:
            return JSONResponse({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {"code": -32602, "message": "Unknown tool"},
            })
        if set(arguments) - {"start_time", "end_time"}:
            return JSONResponse({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {"code": -32602, "message": "Only start_time and end_time are accepted."},
            })
        try:
            start, end = parse_time_range(
                arguments.get("start_time"), arguments.get("end_time")
            )
        except ValueError as exc:
            return JSONResponse({
                "jsonrpc": "2.0",
                "id": request_id,
                "error": {"code": -32602, "message": str(exc)},
            })
        start_value, end_value = start.isoformat(), end.isoformat()
        if name == "tomato_top_spending_team":
            value = _top_spending_team(start_value, end_value)
        else:
            value = _platform_summary(start_value, end_value)
        return JSONResponse({
            "jsonrpc": "2.0",
            "id": request_id,
            "result": _tool_result(value),
        })
    logger.info("MCP request used unsupported method %r.", method)
    return JSONResponse({
        "jsonrpc": "2.0",
        "id": request_id,
        "error": {"code": -32601, "message": "Method not found"},
    })
