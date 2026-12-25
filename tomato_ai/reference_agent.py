import json
import os
import re
from urllib.parse import quote

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

router = APIRouter()

ORDER_API_BASE_URL = os.getenv("TOMATO_ORDER_API_BASE_URL", "").strip().rstrip("/")
ORDER_API_TOKEN = os.getenv("TOMATO_ORDER_API_TOKEN", "").strip()
ORDER_API_TIMEOUT = max(2.0, min(float(os.getenv("TOMATO_ORDER_API_TIMEOUT_SECONDS", "8")), 20.0))


async def lookup_order(order_id: str) -> dict:
    if not ORDER_API_BASE_URL:
        return {"error": "order_integration_not_configured", "message": "The order system is not connected. Configure TOMATO_ORDER_API_BASE_URL in the deployment environment."}
    if not ORDER_API_BASE_URL.startswith("https://") and not ORDER_API_BASE_URL.startswith("http://127.0.0.1"):
        return {"error": "order_integration_invalid", "message": "The configured order service must use HTTPS."}
    headers = {"Accept": "application/json"}
    if ORDER_API_TOKEN:
        headers["Authorization"] = "Bearer " + ORDER_API_TOKEN
    try:
        async with httpx.AsyncClient(timeout=ORDER_API_TIMEOUT, follow_redirects=False) as client:
            response = await client.get(ORDER_API_BASE_URL + "/orders/" + quote(order_id, safe=""), headers=headers)
        if response.status_code == 404:
            return {"error": "order_not_found", "message": "No matching order was found."}
        response.raise_for_status()
        payload = response.json()
        order = payload.get("order", payload) if isinstance(payload, dict) else {}
        if not isinstance(order, dict):
            return {"error": "order_response_invalid", "message": "The order service returned an unsupported response."}
        return {
            "order_id": str(order.get("order_id") or order.get("id") or order_id),
            "item": str(order.get("item") or order.get("product_name") or order.get("title") or "Order item"),
            "status": str(order.get("status") or order.get("fulfillment_status") or "status unavailable"),
            "amount": order.get("amount") if order.get("amount") is not None else order.get("total_price"),
            "currency": str(order.get("currency") or "INR"),
        }
    except httpx.TimeoutException:
        return {"error": "order_service_timeout", "message": "The connected order service did not respond in time."}
    except (httpx.HTTPError, ValueError):
        return {"error": "order_service_unavailable", "message": "The connected order service is temporarily unavailable."}


REFUND_TOOLS = [{
    "type": "function",
    "function": {
        "name": "lookup_order",
        "description": "Look up order status and amount in configured live order-management service.",
        "parameters": {
            "type": "object", "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"], "additionalProperties": False,
        },
    },
}]


async def _agent_input(request: Request):
    try:
        body = await request.json()
        message = body["message"]
        model = body.get("model", "auto")
        history = body.get("history", [])
    except (ValueError, KeyError, TypeError):
        raise HTTPException(status_code=400, detail="Provide a message.")
    if not isinstance(message, str) or not message.strip():
        raise HTTPException(status_code=400, detail="Provide a non-empty message.")
    if not isinstance(model, str) or not model.strip() or len(model) > 200:
        raise HTTPException(status_code=400, detail="Model must be a non-empty string of at most 200 characters.")
    if not isinstance(history, list) or len(history) > 20:
        raise HTTPException(status_code=400, detail="Conversation history must contain at most 20 messages.")
    conversation = []
    history_characters = 0
    for item in history:
        if (
            not isinstance(item, dict)
            or item.get("role") not in {"user", "assistant"}
            or not isinstance(item.get("content"), str)
            or len(item["content"]) > 12000
        ):
            raise HTTPException(status_code=400, detail="Conversation history contains an invalid message.")
        history_characters += len(item["content"])
        if history_characters > 30000:
            raise HTTPException(status_code=400, detail="Conversation history is too large.")
        conversation.append({"role": item["role"], "content": item["content"]})
    authorization = request.headers.get("authorization")
    if not authorization:
        raise HTTPException(status_code=401, detail="Provide a team API key in the Authorization header.")
    messages = [
        {"role": "system", "content": "Resolve customer refund questions. Use lookup_order for all order facts. "
         "When an order ID is provided, look it up before answering. If the order system is not configured or is unavailable, say so and never invent order information. "
         "Use the currency returned by the order service. Never invent order details. "
         "Never claim a refund has been issued unless the connected system confirms it. Do not request or repeat personal data."},
        *conversation,
        {"role": "user", "content": message},
    ]
    return message, model, authorization, messages


def _sse(value):
    return "data: " + json.dumps(value, ensure_ascii=False) + "\n\n"


@router.post("/api/refund-agent")
async def refund_agent(request: Request):
    message, model, authorization, messages = await _agent_input(request)
    requires_order_lookup = re.search(r"\bT\d{4}\b", message, re.IGNORECASE) is not None
    tool_names = []
    trace_ids = []
    async with httpx.AsyncClient(timeout=90) as client:
        for turn in range(5):
            payload = {"model": model, "messages": messages, "tools": REFUND_TOOLS}
            if requires_order_lookup and turn == 0:
                payload["tool_choice"] = "required"
            response = await client.post(
                str(request.base_url) + "v1/chat/completions",
                headers={"Authorization": authorization},
                json=payload,
            )
            if response.status_code >= 400:
                return JSONResponse(response.json(), status_code=response.status_code)
            trace_id = response.headers.get("x-request-id")
            if trace_id and trace_id not in trace_ids:
                trace_ids.append(trace_id)
            message_data = response.json()["choices"][0]["message"]
            messages.append(message_data)
            calls = message_data.get("tool_calls") or []
            if not calls:
                return {
                    "answer": message_data.get("content"),
                    "tool_calls": tool_names,
                    "trace_ids": trace_ids,
                }
            for call in calls:
                function = call.get("function", {})
                name = function.get("name")
                if name and name not in tool_names:
                    tool_names.append(name)
                if name != "lookup_order":
                    continue
                try:
                    args = json.loads(function["arguments"])
                except (KeyError, json.JSONDecodeError):
                    args = {}
                result = await lookup_order(str(args.get("order_id") or ""))
                messages.append({
                    "role": "tool", "tool_call_id": call["id"], "content": json.dumps(result),
                })
    return JSONResponse({"error": {"message": "Tool turn limit reached.", "code": "tool_turn_limit"}}, status_code=502)


@router.post("/api/refund-agent/stream")
async def refund_agent_stream(request: Request):
    message, model, authorization, messages = await _agent_input(request)
    requires_order_lookup = re.search(r"\bT\d{4}\b", message, re.IGNORECASE) is not None

    async def events():
        tool_names = []
        trace_ids = []
        async with httpx.AsyncClient(timeout=90) as client:
            for turn in range(5):
                tool_turn = requires_order_lookup and turn == 0
                payload = {"model": model, "messages": messages, "stream": not tool_turn}
                if tool_turn:
                    payload["tools"] = REFUND_TOOLS
                    payload["tool_choice"] = "required"
                try:
                    async with client.stream(
                        "POST",
                        str(request.base_url) + "v1/chat/completions",
                        headers={"Authorization": authorization},
                        json=payload,
                    ) as response:
                        if response.status_code >= 400:
                            body = await response.aread()
                            yield _sse({
                                "type": "error",
                                "message": body.decode("utf-8", errors="replace"),
                                "status": response.status_code,
                            })
                            return
                        trace_id = response.headers.get("x-request-id")
                        if trace_id and trace_id not in trace_ids:
                            trace_ids.append(trace_id)
                        yield _sse({
                            "type": "meta",
                            "trace_ids": trace_ids,
                            "provider": response.headers.get("x-tomato-provider"),
                            "model": response.headers.get("x-tomato-model"),
                        })
                        if tool_turn:
                            data = await response.aread()
                            message_data = json.loads(data)["choices"][0]["message"]
                            content = message_data.get("content")
                            if isinstance(content, str) and content:
                                yield _sse({"type": "delta", "content": content})
                        else:
                            content_parts = []
                            calls = {}
                            async for line in response.aiter_lines():
                                if not line.startswith("data: ") or line[6:] == "[DONE]":
                                    continue
                                try:
                                    event = json.loads(line[6:])
                                except json.JSONDecodeError:
                                    continue
                                choices = event.get("choices") or []
                                if not choices:
                                    continue
                                delta = choices[0].get("delta") or {}
                                content = delta.get("content")
                                if isinstance(content, str) and content:
                                    content_parts.append(content)
                                    yield _sse({"type": "delta", "content": content})
                                for call in delta.get("tool_calls") or []:
                                    index = int(call.get("index", 0))
                                    item = calls.setdefault(index, {
                                        "id": "", "type": "function",
                                        "function": {"name": "", "arguments": ""},
                                    })
                                    item["id"] += call.get("id", "")
                                    function = call.get("function") or {}
                                    item["function"]["name"] += function.get("name", "")
                                    item["function"]["arguments"] += function.get("arguments", "")
                            message_data = {
                                "role": "assistant",
                                "content": "".join(content_parts) or None,
                                "tool_calls": [calls[index] for index in sorted(calls)] or None,
                            }
                except (httpx.HTTPError, json.JSONDecodeError, KeyError, TypeError) as error:
                    yield _sse({"type": "error", "message": str(error), "status": 502})
                    return

                messages.append(message_data)
                calls = message_data.get("tool_calls") or []
                if not calls:
                    yield _sse({
                        "type": "done",
                        "tool_calls": tool_names,
                        "trace_ids": trace_ids,
                    })
                    return
                for call in calls:
                    function = call.get("function", {})
                    name = function.get("name")
                    if name and name not in tool_names:
                        tool_names.append(name)
                    if name != "lookup_order":
                        continue
                    try:
                        arguments = json.loads(function.get("arguments", "{}"))
                    except json.JSONDecodeError:
                        arguments = {}
                    result = await lookup_order(str(arguments.get("order_id") or ""))
                    messages.append({
                        "role": "tool",
                        "tool_call_id": call["id"],
                        "content": json.dumps(result),
                    })
                    yield _sse({"type": "tool", "name": name, "result": result})
        yield _sse({"type": "error", "message": "Tool turn limit reached.", "status": 502})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
