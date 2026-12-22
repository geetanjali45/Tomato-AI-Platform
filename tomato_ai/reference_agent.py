import json
import re

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

router = APIRouter()

ORDERS = {
    "T1001": {"item": "Tomato basket", "status": "delivered", "amount": 249},
    "T1002": {"item": "Cherry tomatoes", "status": "shipped", "amount": 129},
}

REFUND_TOOLS = [{
    "type": "function",
    "function": {
        "name": "lookup_order",
        "description": "Look up order status and amount in Tomato's mock orders database.",
        "parameters": {
            "type": "object", "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"], "additionalProperties": False,
        },
    },
}]

@router.post("/api/refund-agent")
async def refund_agent(request: Request):
    try:
        body = await request.json()
        message = body["message"]
        model = body.get("model", "auto")
    except (ValueError, KeyError, TypeError):
        raise HTTPException(status_code=400, detail="Provide a message.")
    if not isinstance(message, str) or not message.strip():
        raise HTTPException(status_code=400, detail="Provide a non-empty message.")
    if not isinstance(model, str) or not model.strip() or len(model) > 200:
        raise HTTPException(status_code=400, detail="Model must be a non-empty string of at most 200 characters.")
    authorization = request.headers.get("authorization")
    if not authorization:
        raise HTTPException(status_code=401, detail="Provide a team API key in the Authorization header.")
    messages = [
        {"role": "system", "content": "Resolve Tomato refund questions. Use lookup_order for order facts. "
         "When an order ID is provided, look it up before answering and include its item, status, and amount. "
         "Order amounts are in INR; format them with the ₹ symbol. Never invent order details. "
         "Never claim a refund has been issued; explain the next step. Do not request or repeat personal data."},
        {"role": "user", "content": message},
    ]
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
                result = ORDERS.get(args.get("order_id"), {"error": "Order not found"})
                messages.append({
                    "role": "tool", "tool_call_id": call["id"], "content": json.dumps(result),
                })
    return JSONResponse({"error": {"message": "Tool turn limit reached.", "code": "tool_turn_limit"}}, status_code=502)
