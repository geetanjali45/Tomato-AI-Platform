import base64
import binascii
import hashlib
import hmac
import json
import math
import re
import threading
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse

from .config import ADMIN_TOKEN, DATABASE_URL, PUBLIC_APP_ACCESS, SINGLE_INSTANCE_FAST_PATH
from .storage import begin_write, db

_team_key_cache: Dict[str, Dict[str, Any]] = {}
_team_key_locks: Dict[str, threading.Lock] = {}
_team_key_guard = threading.Lock()
_rate_windows: Dict[int, deque] = {}
_rate_locks: Dict[int, threading.Lock] = {}
_rate_guard = threading.Lock()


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
        raise HTTPException(status_code=401, detail="Invalid admin credentials.")
    return True


def require_public_read(
    request: Request, authorization: Optional[str] = Header(default=None)
):
    if PUBLIC_APP_ACCESS and request.method == "GET" and not authorization:
        return False
    require_admin(authorization)
    return True


def require_public_app(authorization: Optional[str] = Header(default=None)):
    if PUBLIC_APP_ACCESS and not authorization:
        return False
    return require_admin(authorization)

def require_team_access(
    team_id: int, authorization: Optional[str] = Header(default=None)
):
    """Allow an admin or a valid API key scoped to the requested team."""
    if authorization and ADMIN_TOKEN:
        try:
            require_admin(authorization)
            return True
        except HTTPException:
            pass
    if PUBLIC_APP_ACCESS:
        team = get_team_key(authorization)
        if int(team["id"]) != int(team_id):
            raise HTTPException(status_code=403, detail="This API key cannot manage another team.")
        return False
    return require_admin(authorization)


def invalidate_team_key_cache(team_id: Optional[int] = None, key_id: Optional[int] = None):
    with _team_key_guard:
        stale = [
            digest
            for digest, team in _team_key_cache.items()
            if (team_id is None and key_id is None)
            or (team_id is not None and int(team["id"]) == team_id)
            or (key_id is not None and int(team["key_id"]) == key_id)
        ]
        for digest in stale:
            _team_key_cache.pop(digest, None)


def clear_rate_limit(key_id: Optional[int] = None):
    with _rate_guard:
        if key_id is None:
            _rate_windows.clear()
            _rate_locks.clear()
        else:
            _rate_windows.pop(key_id, None)
            _rate_locks.pop(key_id, None)


def cached_team_key(authorization: Optional[str]) -> Optional[Dict[str, Any]]:
    if not SINGLE_INSTANCE_FAST_PATH or not authorization or not authorization.startswith("Bearer "):
        return None
    digest = key_digest(authorization[7:])
    with _team_key_guard:
        cached = _team_key_cache.get(digest)
    return dict(cached) if cached is not None else None


def warm_team_key_cache():
    if not SINGLE_INSTANCE_FAST_PATH:
        return
    with db() as connection:
        rows = connection.execute(
            """SELECT k.key_hash,k.id AS key_id,k.rpm AS key_rpm,t.*
               FROM api_keys k JOIN teams t ON t.id=k.team_id WHERE k.active=1"""
        ).fetchall()
    warmed = {}
    for row in rows:
        team = dict(row)
        digest = team.pop("key_hash")
        warmed[digest] = team
    with _team_key_guard:
        _team_key_cache.update(warmed)


def redact_text(value: str) -> str:
    value = re.sub(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", "[REDACTED_PAN]", value, flags=re.I)
    aadhaar = r"(?<![\w०-९])(?:[0-9०-९]{4}[\s-]?){2}[0-9०-९]{4}(?![\w०-९])"
    value = re.sub(aadhaar, "[REDACTED_AADHAAR]", value)
    email = r"(?<![\w.+-])[\w.%+-]+@[\w.-]+\.[A-Z]{2,}(?![\w.-])"
    value = re.sub(email, "[REDACTED_EMAIL]", value, flags=re.I)
    phone = r"(?<![\w०-९])(?:\+?(?:91|९१)[\s().-]*)?[6-9६-९](?:[\s.-]?[0-9०-९]){9}(?![\w०-९])"

    def redact_phone(match):
        digits = "".join(char for char in match.group(0) if char.isdigit())
        normalized = digits.translate(str.maketrans("०१२३४५६७८९", "0123456789"))
        national = normalized[2:] if len(normalized) == 12 and normalized.startswith("91") else normalized
        return "[REDACTED_PHONE]" if len(national) == 10 and national[0] in "6789" else match.group(0)

    value = re.sub(phone, redact_phone, value)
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
    digest = key_digest(token)
    if SINGLE_INSTANCE_FAST_PATH:
        cached = cached_team_key(authorization)
        if cached is not None:
            return cached
        with _team_key_guard:
            key_lock = _team_key_locks.setdefault(digest, threading.Lock())
        with key_lock:
            cached = cached_team_key(authorization)
            if cached is not None:
                return cached
            with db() as c:
                row = c.execute(
                    "SELECT k.id AS key_id, k.rpm AS key_rpm, t.* FROM api_keys k JOIN teams t ON t.id=k.team_id WHERE k.key_hash=? AND k.active=1",
                    (digest,),
                ).fetchone()
            if not row:
                raise HTTPException(status_code=401, detail="Invalid API key.")
            team = dict(row)
            with _team_key_guard:
                _team_key_cache[digest] = team
            return dict(team)
    with db() as c:
        row = c.execute(
            "SELECT k.id AS key_id, k.rpm AS key_rpm, t.* FROM api_keys k JOIN teams t ON t.id=k.team_id WHERE k.key_hash=? AND k.active=1",
            (digest,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Invalid API key.")
    return dict(row)

def check_rate_limit(team: Dict[str, Any], key_id: int):
    limit = min(int(team["rpm"]), int(team["key_rpm"]))
    if SINGLE_INSTANCE_FAST_PATH:
        with _rate_guard:
            key_lock = _rate_locks.setdefault(key_id, threading.Lock())
        with key_lock:
            now = time.time()
            hits = _rate_windows.setdefault(key_id, deque())
            while hits and hits[0] <= now - 60:
                hits.popleft()
            if len(hits) >= limit:
                return False, limit
            hits.append(now)
        return True, limit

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
