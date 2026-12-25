import json
import os
import re
from urllib.parse import quote

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from .config import PROVIDERS
from .security import get_team_key
from .storage import db

router = APIRouter()

def extract_order_id(message: str):
    match = re.search(r"\bT\d{4,}\b", message, re.IGNORECASE)
    if match:
        return match.group(0)
    match = re.search(r"\bORD(?:[-_][A-Z0-9-]{3,}|\d{3,})\b", message, re.IGNORECASE)
    if match:
        return match.group(0)
    standalone = message.strip()
    if re.fullmatch(r"(?:\d{4,}|ORD[-_][A-Z0-9-]{3,})", standalone, re.IGNORECASE):
        return standalone
    match = re.search(r"\b(?:order|shipment|refund)\s*(?:id|number|no\.?|#)\s*[:#-]?\s*([A-Z0-9-]{3,})\b", message, re.IGNORECASE)
    if match:
        return match.group(1)
    match = re.search(r"\b(?:order|shipment|refund)\s+(\d{3,})\b", message, re.IGNORECASE)
    return match.group(1) if match else None


def lookup_order(order_id: str, team_id: int) -> dict:
    order_id = str(order_id or "").strip()
    if not order_id:
        return {"error": "order_id_required", "message": "Provide an order ID."}
    with db() as connection:
        row = connection.execute(
            """SELECT order_id,item,status,amount,currency,updated_at
               FROM orders WHERE team_id=? AND lower(order_id)=lower(?)""",
            (int(team_id), order_id),
        ).fetchone()
    if not row:
        return {"error": "order_not_found", "message": "No matching order was found in this team’s imported order records."}
    return {
        "order_id": str(row["order_id"]), "item": str(row["item"]),
        "status": str(row["status"]), "amount": row["amount"],
        "currency": str(row["currency"] or "INR"), "last_updated": row["updated_at"],
    }

REFUND_TOOLS = [{
    "type": "function",
    "function": {
        "name": "lookup_order",
        "description": "Look up order status and amount in the authenticated team’s private imported orders database.",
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
    team = get_team_key(authorization)
    messages = [
        {"role": "system", "content": "You are the customer-support AI for this store. Understand the customer’s question and respond conversationally; do not use a canned deterministic answer when an AI provider is configured. "
         "For order or refund questions, use only verified records in the authenticated team’s private imported orders database. When an order ID is available in the current message or conversation, call lookup_order before stating any order facts. If the ID is missing, ask for it naturally. If no matching record exists, explain that no matching imported order was found and ask the customer to verify the ID. "
         "Use only the item, status, amount, currency, and last-updated value returned by lookup_order. Explain what the recorded status means in plain language, but do not invent delivery dates, refund eligibility, store policy, or order facts. You may explain a refund process only when the relevant policy is provided in the conversation; otherwise say the store must confirm its policy. Never claim a refund was submitted, approved, or issued because this assistant has read-only order access. Do not request or repeat personal data."},
        *conversation,
        {"role": "user", "content": message},
    ]
    return message, model, authorization, messages, int(team["id"])


def _sse(value):
    return "data: " + json.dumps(value, ensure_ascii=False) + "\n\n"

def _gateway_error_message(response):
    try:
        error = (response.json() or {}).get("error") or {}
        code = error.get("code")
    except (ValueError, TypeError, AttributeError):
        code = None
    if code == "provider_unavailable":
        return (
            "AI chat is not configured: no upstream model provider is connected to this deployment. "
            "An administrator needs to connect OpenRouter or another provider. "
            "Order status checks can still use your team’s private order records."
        )
    if response.status_code == 429:
        return "The selected provider rate-limited this request. Retry Auto after a short pause."
    if response.status_code >= 500:
        return "The AI provider network is unavailable right now. Order status checks remain available."
    return f"The gateway rejected the request (HTTP {response.status_code})."


def _local_refund_answer(message: str, team_id: int):
    """Serve order/refund intents from verified team data without requiring an LLM."""
    lowered = message.lower()
    refund_intent = any(word in lowered for word in ("refund", "return", "money back", "reimbursement"))
    order_id = extract_order_id(message)
    order_intent = order_id is not None or refund_intent or any(
        phrase in lowered
        for phrase in ("order", "shipment", "tracking", "delivery", "where is my")
    )
    if not order_intent:
        return None

    if not order_id:
        if refund_intent:
            return (
                "I can help check the order and its recorded status. Please share your order ID. "
                "I can’t submit or approve a refund from this assistant, and I won’t claim one has been issued."
            )
        return "Please share your order ID and I’ll check it against your team’s private order records."

    result = lookup_order(order_id, team_id)
    if result.get("error") == "order_not_found":
        return (
            f"I couldn’t find order {order_id} in this team’s imported order records. "
            "Please check the ID or ask your team administrator to import the order."
        )
    if result.get("error"):
        return result.get("message", "I couldn’t look up that order.")

    amount = result.get("amount")
    amount_text = (
        f"{amount} {result.get('currency', 'INR')}"
        if amount is not None else "not recorded"
    )
    answer = (
        f"Order {result['order_id']} ({result['item']}) is currently marked "
        f"“{result['status']}”. Amount: {amount_text}."
    )
    if result.get("last_updated"):
        answer += f" Last updated: {result['last_updated']}."
    if refund_intent:
        answer += (
            " I can confirm the recorded order details, but this assistant cannot submit or approve "
            "a refund. Please contact the store’s support team for the refund decision."
        )
    return answer


def _local_refund_response(answer: str):
    return {
        "answer": answer,
        "tool_calls": ["lookup_order"] if answer.startswith("Order ") else [],
        "trace_ids": [],
        "provider": "team-orders-db",
        "model": "local-order-lookup",
    }



@router.post("/api/refund-agent")
async def refund_agent(request: Request):
    message, model, authorization, messages, team_id = await _agent_input(request)
    local_answer = _local_refund_answer(message, team_id) if not PROVIDERS else None
    if local_answer is not None:
        return _local_refund_response(local_answer)
    order_id = extract_order_id(message) or next((candidate for item in reversed(messages[1:-1]) if item.get("role") == "user" and (candidate := extract_order_id(item.get("content", "")))), None)
    tool_names = []
    trace_ids = []
    async with httpx.AsyncClient(timeout=90) as client:
        for turn in range(5):
            payload = {"model": model, "messages": messages, "tools": REFUND_TOOLS}
            if order_id and turn == 0:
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
                status = response.status_code
                message_text = _gateway_error_message(response)
                return JSONResponse(
                    {"error": {"message": message_text, "code": "gateway_request_failed"}},
                    status_code=502 if status >= 500 else status,
                )
            trace_id = response.headers.get("x-request-id")
            if trace_id and trace_id not in trace_ids:
                trace_ids.append(trace_id)
            try:
                response_body = response.json()
                message_data = response_body["choices"][0]["message"]
                if not isinstance(message_data, dict):
                    raise TypeError
            except (ValueError, KeyError, IndexError, TypeError):
                return JSONResponse({"error": {"message": "The gateway returned an invalid assistant response.", "code": "invalid_gateway_response"}}, status_code=502)
            messages.append(message_data)
            calls = message_data.get("tool_calls") or []
            if not calls:
                return {
                    "answer": message_data.get("content"),
                    "tool_calls": tool_names,
                    "trace_ids": trace_ids,
                    "provider": response.headers.get("x-tomato-provider"),
                    "model": response_body.get("model") or response.headers.get("x-tomato-model"),
                }
            for call in calls:
                function = call.get("function", {}) if isinstance(call, dict) else {}
                if not isinstance(function, dict):
                    return JSONResponse({"error": {"message": "The model returned an invalid tool call.", "code": "invalid_tool_call"}}, status_code=502)
                name = function.get("name")
                if name and name not in tool_names:
                    tool_names.append(name)
                if name != "lookup_order":
                    continue
                try:
                    args = json.loads(function.get("arguments", "{}"))
                except (TypeError, json.JSONDecodeError):
                    args = {}
                call_id = call.get("id")
                if not call_id:
                    return JSONResponse({"error": {"message": "The model returned an invalid tool-call ID.", "code": "invalid_tool_call"}}, status_code=502)
                result = lookup_order(str(args.get("order_id") or ""), team_id)
                messages.append({
                    "role": "tool", "tool_call_id": call_id, "content": json.dumps(result),
                })
    return JSONResponse({"error": {"message": "Tool turn limit reached.", "code": "tool_turn_limit"}}, status_code=502)


@router.post("/api/refund-agent/stream")
async def refund_agent_stream(request: Request):
    message, model, authorization, messages, team_id = await _agent_input(request)
    local_answer = _local_refund_answer(message, team_id) if not PROVIDERS else None

    async def events():
        if local_answer is not None:
            yield _sse({"type": "meta", "trace_ids": [], "provider": "team-orders-db", "model": "local-order-lookup"})
            yield _sse({"type": "delta", "content": local_answer})
            yield _sse({
                "type": "done",
                "tool_calls": ["lookup_order"] if local_answer.startswith("Order ") else [],
                "trace_ids": [],
                "provider": "team-orders-db",
                "model": "local-order-lookup",
            })
            return
        order_id = extract_order_id(message) or next((candidate for item in reversed(messages[1:-1]) if item.get("role") == "user" and (candidate := extract_order_id(item.get("content", "")))), None)
        tool_names = []
        trace_ids = []
        async with httpx.AsyncClient(timeout=90) as client:
            for turn in range(5):
                tool_turn = bool(order_id) and turn == 0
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
                            await response.aread()
                            message_text = _gateway_error_message(response)
                            yield _sse({"type": "error", "message": message_text, "status": status})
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
                            body = json.loads(await response.aread())
                            message_data = body["choices"][0]["message"]
                            actual_model = body.get("model") or response.headers.get("x-tomato-model")
                            if actual_model:
                                yield _sse({"type": "meta", "provider": response.headers.get("x-tomato-provider"), "model": actual_model})
                            content = message_data.get("content")
                            if isinstance(content, str) and content:
                                yield _sse({"type": "delta", "content": content})
                        else:
                            content_parts = []
                            calls = {}
                            actual_model = response.headers.get("x-tomato-model")
                            async for line in response.aiter_lines():
                                if not line.startswith("data: ") or line[6:] == "[DONE]":
                                    continue
                                try:
                                    event = json.loads(line[6:])
                                except json.JSONDecodeError:
                                    continue
                                if event.get("model"):
                                    actual_model = str(event["model"])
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
                            if actual_model:
                                yield _sse({"type": "meta", "provider": response.headers.get("x-tomato-provider"), "model": actual_model})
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
                        "provider": response.headers.get("x-tomato-provider"),
                        "model": actual_model,
                    })
                    return
                for call in calls:
                    function = call.get("function", {}) if isinstance(call, dict) else {}
                    if not isinstance(function, dict):
                        yield _sse({"type": "error", "message": "The model returned an invalid tool call.", "status": 502})
                        return
                    name = function.get("name")
                    if name and name not in tool_names:
                        tool_names.append(name)
                    if name != "lookup_order":
                        continue
                    try:
                        arguments = json.loads(function.get("arguments", "{}"))
                    except json.JSONDecodeError:
                        arguments = {}
                    call_id = call.get("id")
                    if not call_id:
                        yield _sse({"type": "error", "message": "The model returned an invalid tool-call ID.", "status": 502})
                        return
                    result = lookup_order(str(arguments.get("order_id") or ""), team_id)
                    messages.append({
                        "role": "tool",
                        "tool_call_id": call_id,
                        "content": json.dumps(result),
                    })
                    yield _sse({"type": "tool", "name": name, "result": result})
        yield _sse({"type": "error", "message": "Tool turn limit reached.", "status": 502})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
