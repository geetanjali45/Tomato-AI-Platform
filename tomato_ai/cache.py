import hashlib
import json
import logging
import math
import re
import time
from difflib import SequenceMatcher
from typing import Any, Dict, Optional

import httpx

from .config import (
    EMBEDDING_API_KEY,
    EMBEDDING_MODEL,
    EMBEDDING_TIMEOUT,
    EMBEDDING_URL,
)
from .security import cosine, feature_embedding
from .storage import db

logger = logging.getLogger(__name__)
_UNSET = object()


def cache_embedding(text: str) -> Optional[Dict[str, Any]]:
    if not text:
        return None
    if not EMBEDDING_MODEL:
        return {"kind": "sparse", "values": feature_embedding(text)}
    try:
        response = httpx.post(
            EMBEDDING_URL,
            headers={
                "Authorization": "Bearer " + EMBEDDING_API_KEY,
                "Content-Type": "application/json",
            },
            json={"model": EMBEDDING_MODEL, "input": text},
            timeout=EMBEDDING_TIMEOUT,
        )
        response.raise_for_status()
        values = response.json()["data"][0]["embedding"]
        if not isinstance(values, list) or not values:
            raise ValueError("Embedding provider returned an empty vector.")
        vector = [float(value) for value in values]
        norm = math.sqrt(sum(value * value for value in vector))
        if not math.isfinite(norm) or norm == 0:
            raise ValueError("Embedding provider returned an invalid vector.")
        return {"kind": "dense", "values": [value / norm for value in vector]}
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError) as error:
        logger.warning("Semantic cache embedding unavailable (%s).", type(error).__name__)
        return None


def _similarity(left: Dict[str, Any], right: Dict[str, Any]) -> float:
    if left.get("kind") != right.get("kind"):
        return 0.0
    if left["kind"] == "dense":
        left_values, right_values = left["values"], right["values"]
        if len(left_values) != len(right_values):
            return 0.0
        return sum(a * b for a, b in zip(left_values, right_values))
    return cosine(left["values"], right["values"])


def _query_markers(text: str):
    identifiers = sorted(
        re.findall(r"\b(?:[A-Z]{1,8}\d{2,}|\d{3,})\b", text, flags=re.IGNORECASE)
    )
    negations = sorted(
        set(re.findall(r"\b(?:no|not|never|cannot|can't|without|don't|doesn't|won't|isn't)\b", text))
    )
    return identifiers, negations


def find_cache(
    team: Dict[str, Any],
    signature: str,
    text: str,
    model_key: str,
    vector: Any = _UNSET,
):
    if not text:
        return None
    if vector is _UNSET:
        vector = cache_embedding(text)
    if vector is None:
        return None
    now = time.time()
    with db() as c:
        rows = c.execute(
            "SELECT signature,vector,query_text,response FROM semantic_cache "
            "WHERE team_id=? AND created_at>=? ORDER BY created_at DESC LIMIT 200",
            (team["id"], now - int(team["cache_ttl"])),
        ).fetchall()
    best = None
    threshold = float(team["cache_threshold"])
    for row in rows:
        if not row["signature"].startswith(signature + ":"):
            continue
        stored_text = row["query_text"]
        if _query_markers(text) != _query_markers(stored_text):
            continue
        try:
            stored_vector = json.loads(row["vector"])
            if not isinstance(stored_vector, dict):
                continue
            score = _similarity(vector, stored_vector)
            text_similarity = (
                1.0
                if vector["kind"] == "dense"
                else SequenceMatcher(None, text, stored_text).ratio()
            )
            minimum_text_similarity = 0.0 if vector["kind"] == "dense" else 0.98
            if (
                score >= threshold
                and text_similarity >= minimum_text_similarity
                and (best is None or score > best[0])
            ):
                best = (score, json.loads(row["response"]))
        except (json.JSONDecodeError, KeyError, TypeError, ValueError):
            logger.warning("Skipping malformed semantic cache entry.")
    return best[1] if best else None


def save_cache(
    team_id: int,
    signature: str,
    text: str,
    response: Dict[str, Any],
    vector: Any = _UNSET,
):
    if vector is _UNSET:
        vector = cache_embedding(text)
    if vector is None:
        return
    query_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    cache_signature = signature + ":" + query_hash
    with db() as c:
        c.execute(
            "DELETE FROM semantic_cache WHERE created_at < ?",
            (time.time() - 86400,),
        )
        c.execute(
            "INSERT OR REPLACE INTO semantic_cache(team_id,signature,vector,query_text,response,created_at) "
            "VALUES(?,?,?,?,?,?)",
            (
                team_id,
                cache_signature,
                json.dumps(vector),
                text,
                json.dumps(response),
                time.time(),
            ),
        )
