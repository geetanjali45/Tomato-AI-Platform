import base64
import binascii
import hashlib
import hmac
import json
import math
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import Header, HTTPException
from fastapi.responses import JSONResponse

from .config import ADMIN_TOKEN, DATABASE_URL
from .storage import begin_write, db

def utc_now():
    return datetime.now(timezone.utc).isoformat()

def key_digest(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()

def openai_error(message: str, code: str, status: int) -> JSONResponse:
    return JSONResponse(
        {"error": {"message": message, "type": "tomato_error", "code": code}},
        status_code=status,
    )

def require_admin(authorization: Optional[str] = Header(default=None)):
    if not ADMIN_TOKEN:
        raise HTTPException(status_code=503, detail="Admin API is disabled; set TOMATO_ADMIN_TOKEN.")
    supplied = ""
    if authorization and authorization.startswith("Bearer "):
        supplied = authorization[7:]
    elif authorization and authorization.startswith("Basic "):
        try:
            credentials = base64.b64decode(authorization[6:], validate=True).decode("utf-8")
            username, supplied = credentials.split(":", 1)
            if username != "admin":
                supplied = ""
        except (binascii.Error, UnicodeDecodeError, ValueError):
            supplied = ""
    if not hmac.compare_digest(supplied, ADMIN_TOKEN):
        raise HTTPException(
            status_code=401,
            detail="Invalid admin credentials.",
            headers={"WWW-Authenticate": 'Basic realm="Tomato Admin", charset="UTF-8"'},
        )

def redact_text(value: str) -> str:
    value = re.sub(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", "[REDACTED_PAN]", value, flags=re.I)
    value = re.sub(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b", "[REDACTED_AADHAAR]", value)
    value = re.sub(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", "[REDACTED_EMAIL]", value, flags=re.I)
    value = re.sub(r"(?<!\w)(?:\+?91[\s.-]?)?[6-9]\d{9}(?!\w)", "[REDACTED_PHONE]", value)
    return value

def scrub_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = json.loads(json.dumps(payload))
    for message in result.get("messages", []):
        content = message.get("content")
        if isinstance(content, str):
            message["content"] = redact_text(content)
        elif isinstance(content, list):
            for part in content:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    part["text"] = redact_text(part["text"])
    return result

def searchable_text(payload: Dict[str, Any]) -> str:
    chunks = []
    for message in payload.get("messages", []):
        content = message.get("content")
        if isinstance(content, str):
            chunks.append(content.lower())
        elif isinstance(content, list):
            chunks.extend(str(part.get("text", "")).lower() for part in content if isinstance(part, dict))
    return "\n".join(chunks)

def user_query_text(payload: Dict[str, Any]) -> str:
    parts = []
    for message in payload.get("messages", []):
        if message.get("role") != "user":
            continue
        content = message.get("content")
        if isinstance(content, str):
            parts.append(content.lower())
        elif isinstance(content, list):
            parts.extend(
                str(part.get("text", "")).lower()
                for part in content if isinstance(part, dict)
            )
    return "\n".join(parts)

def feature_embedding(text: str) -> Dict[str, float]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    features: Dict[str, float] = {}
    for token in tokens:
        features["w:" + token] = features.get("w:" + token, 0.0) + 1.0
    for left, right in zip(tokens, tokens[1:]):
        feature = "b:" + left + "_" + right
        features[feature] = features.get(feature, 0.0) + 1.25
    norm = math.sqrt(sum(weight * weight for weight in features.values())) or 1.0
    return {feature: weight / norm for feature, weight in features.items()}

def cosine(left: Dict[str, float], right: Dict[str, float]) -> float:
    if len(left) > len(right):
        left, right = right, left
    return sum(weight * right.get(key, 0.0) for key, weight in left.items())

def request_signature(payload: Dict[str, Any], model_key: str) -> str:
    relevant = {
        key: value for key, value in payload.items()
        if key not in ("messages", "stream", "stream_options")
    }
    relevant["context_messages"] = [
        message for message in payload.get("messages", [])
        if message.get("role") != "user"
    ]
    material = json.dumps([model_key, relevant], sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(material.encode("utf-8")).hexdigest()

def get_team_key(authorization: Optional[str] = Header(default=None)):
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Provide an API key in Authorization: Bearer <key>.")
    with db() as c:
        row = c.execute(
            "SELECT k.id AS key_id, k.rpm AS key_rpm, t.* FROM api_keys k JOIN teams t ON t.id=k.team_id WHERE k.key_hash=? AND k.active=1",
            (key_digest(token),),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Invalid API key.")
    return dict(row)

def check_rate_limit(team: Dict[str, Any], key_id: int):
    now = time.time()
    with db() as c:
        begin_write(c)
        if DATABASE_URL:
            c.execute(
                "SELECT id FROM api_keys WHERE id=? FOR UPDATE", (key_id,)
            ).fetchone()
        c.execute(
            "DELETE FROM rate_hits WHERE key_id=? AND hit_at < ?",
            (key_id, now - 60),
        )
        count = c.execute("SELECT COUNT(*) FROM rate_hits WHERE key_id=?", (key_id,)).fetchone()[0]
        limit = min(int(team["rpm"]), int(team["key_rpm"]))
        if count >= limit:
            return False, limit
        c.execute("INSERT INTO rate_hits(key_id,hit_at) VALUES(?,?)", (key_id, now))
    return True, limit

def blocked_topic(team: Dict[str, Any], payload: Dict[str, Any]) -> Optional[str]:
    text = searchable_text(payload).casefold()
    try:
        topics = json.loads(team["blocked_topics"])
    except (TypeError, json.JSONDecodeError):
        topics = []
    return next((str(topic) for topic in topics if str(topic).strip().casefold() in text), None)

def json_output_schema(payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    response_format = payload.get("response_format") or {}
    if not isinstance(response_format, dict) or response_format.get("type") != "json_schema":
        return None
    definition = response_format.get("json_schema")
    if not isinstance(definition, dict) or not isinstance(definition.get("schema"), dict):
        raise ValueError("JSON Schema response_format must include an object schema.")
    return definition["schema"]
