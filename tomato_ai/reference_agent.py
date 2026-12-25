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
WOOCOMMERCE_STORE_URL = os.getenv("TOMATO_WOOCOMMERCE_STORE_URL", "").strip().rstrip("/")
WOOCOMMERCE_CONSUMER_KEY = os.getenv("TOMATO_WOOCOMMERCE_CONSUMER_KEY", "").strip()
WOOCOMMERCE_CONSUMER_SECRET = os.getenv("TOMATO_WOOCOMMERCE_CONSUMER_SECRET", "").strip()
ORDER_API_TIMEOUT = max(2.0, min(float(os.getenv("TOMATO_ORDER_API_TIMEOUT_SECONDS", "8")), 20.0))


def order_integration_status() -> dict:
    if ORDER_API_BASE_URL:
        valid = ORDER_API_BASE_URL.startswith("https://") or ORDER_API_BASE_URL.startswith("http://127.0.0.1")
        return {
            "connected": valid,
            "provider": "Custom REST API",
            "message": "Live custom order API is configured." if valid else "The order service URL must use HTTPS.",
        }
    woo_any = bool(WOOCOMMERCE_STORE_URL or WOOCOMMERCE_CONSUMER_KEY or WOOCOMMERCE_CONSUMER_SECRET)
    woo_ready = bool(WOOCOMMERCE_STORE_URL and WOOCOMMERCE_CONSUMER_KEY and WOOCOMMERCE_CONSUMER_SECRET)
    if woo_ready:
        valid = WOOCOMMERCE_STORE_URL.startswith("https://")
        return {
            "connected": valid,
            "provider": "WooCommerce",
            "message": "Live WooCommerce order lookup is configured." if valid else "The WooCommerce store URL must use HTTPS.",
        }
    if woo_any:
        return {
            "connected": False,
            "provider": "WooCommerce",
            "message": "WooCommerce configuration is incomplete. Set the store URL, consumer key, and consumer secret.",
        }
    return {
        "connected": False,
        "provider": None,
        "message": "No live order source is connected. No sample orders are used.",
    }


async def lookup_order(order_id: str) -> dict:
    order_id = str(order_id or "").strip()
    if not order_id:
        return {"error": "order_id_required", "message": "Provide an order ID."}

    headers = {"Accept": "application/json"}
    auth = None
    if ORDER_API_BASE_URL:
        base_url = ORDER_API_BASE_URL
        if not base_url.startswith("https://") and not base_url.startswith("http://127.0.0.1"):
            return {"error": "order_integration_invalid", "message": "The configured order service must use HTTPS."}
        if ORDER_API_TOKEN:
            headers["Authorization"] = "Bearer " + ORDER_API_TOKEN
        url = base_url + "/orders/" + quote(order_id, safe="")
        provider = "custom"
    elif WOOCOMMERCE_STORE_URL and WOOCOMMERCE_CONSUMER_KEY and WOOCOMMERCE_CONSUMER_SECRET:
        if not WOOCOMMERCE_STORE_URL.startswith("https://"):
            return {"error": "order_integration_invalid", "message": "The WooCommerce store URL must use HTTPS."}
        woo_order_id = re.sub(r"^T", "", order_id, flags=re.IGNORECASE)
        if not woo_order_id.isdigit():
            return {"error": "order_id_invalid", "message": "WooCommerce order IDs must be numeric."}
        base_url = WOOCOMMERCE_STORE_URL
        url = base_url + "/wp-json/wc/v3/orders/" + quote(woo_order_id, safe="")
        auth = httpx.BasicAuth(WOOCOMMERCE_CONSUMER_KEY, WOOCOMMERCE_CONSUMER_SECRET)
        provider = "woocommerce"
    else:
        return {
            "error": "order_integration_not_configured",
            "message": "No live order source is connected. Connect a WooCommerce store or configure the custom order API. No sample orders are available.",
        }

    try:
        async with httpx.AsyncClient(timeout=ORDER_API_TIMEOUT, follow_redirects=False) as client:
            response = await client.get(url, headers=headers, auth=auth)
        if response.status_code == 404:
            return {"error": "order_not_found", "message": "No matching order was found in the connected order system."}
        if response.status_code in (401, 403):
            return {"error": "order_integration_auth_failed", "message": "The order service rejected its credentials or the key lacks read access to orders."}
        if response.status_code >= 500:
            return {"error": "order_service_unavailable", "message": "The connected order service is temporarily unavailable."}
        response.raise_for_status()
        payload = response.json()
        order = payload.get("order", payload) if isinstance(payload, dict) else {}
        if not isinstance(order, dict):
            return {"error": "order_response_invalid", "message": "The order service returned an unsupported response."}
        if provider == "woocommerce":
            line_items = order.get("line_items") or []
            item = str((line_items[0] or {}).get("name") or "Order item") if line_items else "Order item"
            amount = order.get("total")
        else:
            item = str(order.get("item") or order.get("product_name") or order.get("title") or "Order item")
            amount = order.get("amount") if order.get("amount") is not None else order.get("total_price")
        return {
            "order_id": str(order.get("order_id") or order.get("id") or order_id),
            "item": item,
            "status": str(order.get("status") or order.get("fulfillment_status") or "status unavailable"),
            "amount": amount,
            "currency": str(order.get("currency") or "INR"),
        }
    except httpx.TimeoutException:
        return {"error": "order_service_timeout", "message": "The connected order service did not respond in time."}
    except (httpx.HTTPError, ValueError):
        return {"error": "order_service_unavailable", "message": "The connected order service is temporarily unavailable."}


def requires_order_lookup(message: str) -> bool:
    has_prefixed_id = re.search(r"\bT\d{4,}\b", message, re.IGNORECASE) is not None
    has_order_number = re.search(r"\b(?:order|shipment|refund)\b.{0,50}\b#?\d{1,}\b", message, re.IGNORECASE) is not None
    return has_prefixed_id or has_order_number


@router.get("/api/refund-agent/status")
async def refund_agent_status():
    return order_integration_status()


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
    order_lookup_required = requires_order_lookup(message)
    tool_names = []
    trace_ids = []
    async with httpx.AsyncClient(timeout=90) as client:
        for turn in range(5):
            payload = {"model": model, "messages": messages, "tools": REFUND_TOOLS}
            if order_lookup_required and turn == 0:
                payload["tool_choice"] = "required"
            try:
                response = await client.post(
                    str(request.base_url) + "v1/chat/completions",
                    headers={"Authorization": authorization},
                    json=payload,
                )
            except httpx.TimeoutException:
                return JSONResponse({"error": {"message": "The gateway timed out while contacting a model provider.", "code": "gateway_timeout"}}, status_code=504)
            except httpx.HTTPError:
                return JSONResponse({"error": {"message": "The gateway could not reach a model provider.", "code": "gateway_connection_error"}}, status_code=502)
            if response.status_code >= 400:
                try:
                    error_body = response.json()
                except ValueError:
                    error_body = {"error": {"message": "The gateway returned an unreadable upstream error.", "code": "gateway_upstream_error"}}
                status = response.status_code if response.status_code < 500 else 502
                return JSONResponse(error_body, status_code=status)
            trace_id = response.headers.get("x-request-id")
            if trace_id and trace_id not in trace_ids:
                trace_ids.append(trace_id)
            try:
                response_body = response.json()
                message_data = response_body["choices"][0]["message"]
                if not isinstance(message_data, dict):
                    raise TypeError("Invalid assistant message.")
            except (ValueError, KeyError, IndexError, TypeError):
                return JSONResponse({"error": {"message": "The gateway returned an invalid assistant response.", "code": "invalid_gateway_response"}}, status_code=502)
            messages.append(message_data)
            calls = message_data.get("tool_calls") or []
            if not calls:
                return {
                    "answer": message_data.get("content"),
                    "tool_calls": tool_names,
                    "trace_ids": trace_ids,
                }
            for call in calls:
                function = call.get("function", {}) if isinstance(call, dict) else {}
                name = function.get("name")
                if name and name not in tool_names:
                    tool_names.append(name)
                if name != "lookup_order":
                    continue
                try:
                    args = json.loads(function.get("arguments", "{}"))
                except (TypeError, json.JSONDecodeError):
                    args = {}
                result = await lookup_order(str(args.get("order_id") or ""))
                call_id = call.get("id")
                if not call_id:
                    return JSONResponse({"error": {"message": "The model returned an invalid order-tool call.", "code": "invalid_tool_call"}}, status_code=502)
                messages.append({
                    "role": "tool", "tool_call_id": call_id, "content": json.dumps(result),
                })
    return JSONResponse({"error": {"message": "Tool turn limit reached.", "code": "tool_turn_limit"}}, status_code=502)


@router.post("/api/refund-agent/stream")
async def refund_agent_stream(request: Request):
    message, model, authorization, messages = await _agent_input(request)
    order_lookup_required = requires_order_lookup(message)

    async def events():
        tool_names = []
        trace_ids = []
        async with httpx.AsyncClient(timeout=90) as client:
            for turn in range(5):
                tool_turn = order_lookup_required and turn == 0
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
                            status = response.status_code
                            message = (
                                "The provider rate-limited this request. Retry Auto after a short pause or use another eligible provider."
                                if status == 429 else
                                "The model gateway is temporarily unavailable. Retry in a moment."
                                if status >= 500 else
                                f"The gateway rejected the request (HTTP {status})."
                            )
                            yield _sse({"type": "error", "message": message, "status": status})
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
                except httpx.TimeoutException:
                    yield _sse({"type": "error", "message": "The gateway timed out while contacting a model provider.", "status": 504})
                    return
                except httpx.HTTPError:
                    yield _sse({"type": "error", "message": "The gateway could not reach a model provider.", "status": 502})
                    return
                except (json.JSONDecodeError, KeyError, TypeError, IndexError):
                    yield _sse({"type": "error", "message": "The gateway returned an invalid assistant response.", "status": 502})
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
