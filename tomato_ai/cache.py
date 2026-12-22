import json
import time
from difflib import SequenceMatcher
from typing import Any, Dict

from .security import cosine, feature_embedding
from .storage import db

def find_cache(team: Dict[str, Any], signature: str, text: str, model_key: str):
    if not text:
        return None
    vector = feature_embedding(text)
    now = time.time()
    with db() as c:
        c.execute("DELETE FROM semantic_cache WHERE created_at < ?", (now - int(team["cache_ttl"]),))
        rows = c.execute(
            "SELECT signature,vector,query_text,response FROM semantic_cache "
            "WHERE team_id=? ORDER BY created_at DESC LIMIT 200",
            (team["id"],),
        ).fetchall()
    best = None
    threshold = float(team["cache_threshold"])
    for row in rows:
        if row["signature"] != signature:
            continue
        score = cosine(vector, json.loads(row["vector"]))
        text_similarity = SequenceMatcher(None, text, row["query_text"]).ratio()
        if score >= threshold and text_similarity >= 0.98 and (best is None or score > best[0]):
            best = (score, json.loads(row["response"]))
    return best[1] if best else None

def save_cache(team_id: int, signature: str, text: str, response: Dict[str, Any]):
    vector = feature_embedding(text)
    with db() as c:
        c.execute(
            "INSERT OR REPLACE INTO semantic_cache(team_id,signature,vector,query_text,response,created_at) "
            "VALUES(?,?,?,?,?,?)",
            (team_id, signature, json.dumps(vector), text, json.dumps(response), time.time()),
        )
