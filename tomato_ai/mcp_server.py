import json
import logging
from typing import Any, Dict

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response

from .mcp_tools import TOOLS, TOOL_NAMES, execute_tool
from .security import require_public_app
from .storage import db, record_audit_event
from .time_ranges import parse_time_range

router = APIRouter()
logger = logging.getLogger(__name__)

def _tool_result(value: Dict[str, Any]):
    return {
        "content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}],
        "isError": False,
    }


@router.post("/mcp", include_in_schema=False)
async def mcp_endpoint(request: Request, is_admin: bool = Depends(require_public_app)):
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
        if not isinstance(name, str) or name not in TOOL_NAMES:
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
        try:
            value = execute_tool(name, start_value, end_value)
        except Exception as exc:
            with db() as connection:
                record_audit_event(connection, "admin" if is_admin else "public", "mcp.tool_executed", "mcp_tool", name, {"start_time": start_value, "end_time": end_value, "outcome": "failed", "error_type": type(exc).__name__})
            raise
        with db() as connection:
            record_audit_event(connection, "admin" if is_admin else "public", "mcp.tool_executed", "mcp_tool", name, {"start_time": start_value, "end_time": end_value, "outcome": "success"})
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
