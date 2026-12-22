import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Dict, Any

from .config import DB_PATH

@contextmanager
def db():
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA busy_timeout=10000")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

def init_db():
    with db() as c:
        c.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS teams(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, rpm INTEGER NOT NULL DEFAULT 60,
                budget_inr REAL NOT NULL DEFAULT 1000, budget_tokens INTEGER NOT NULL DEFAULT 0,
                routing TEXT NOT NULL DEFAULT 'cheapest', blocked_topics TEXT NOT NULL DEFAULT '[]',
                cache_threshold REAL NOT NULL DEFAULT 0.96, cache_ttl INTEGER NOT NULL DEFAULT 300,
                used_inr REAL NOT NULL DEFAULT 0, used_tokens INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS api_keys(
                id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL, key_hash TEXT NOT NULL UNIQUE,
                label TEXT NOT NULL, rpm INTEGER NOT NULL, created_at TEXT NOT NULL,
                FOREIGN KEY(team_id) REFERENCES teams(id)
            );
            CREATE TABLE IF NOT EXISTS rate_hits(key_id INTEGER NOT NULL, hit_at REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS rate_hits_key_time ON rate_hits(key_id, hit_at);
            CREATE TABLE IF NOT EXISTS prompts(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL,
                template TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(name, version)
            );
            CREATE TABLE IF NOT EXISTS active_prompts(name TEXT PRIMARY KEY, version INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS eval_runs(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL,
                result TEXT NOT NULL DEFAULT '[]', error TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS eval_datasets(
                name TEXT PRIMARY KEY, cases TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS traces(
                id TEXT PRIMARY KEY, team_id INTEGER NOT NULL, route TEXT, provider TEXT,
                input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
                cost_inr REAL NOT NULL DEFAULT 0, latency_ms REAL NOT NULL DEFAULT 0,
                cache_hit INTEGER NOT NULL DEFAULT 0, fallback INTEGER NOT NULL DEFAULT 0,
                error TEXT, created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS traces_created ON traces(created_at);
            CREATE INDEX IF NOT EXISTS traces_team ON traces(team_id, created_at);
            CREATE TABLE IF NOT EXISTS semantic_cache(
                id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL, signature TEXT NOT NULL,
                vector TEXT NOT NULL, query_text TEXT NOT NULL DEFAULT '',
                response TEXT NOT NULL, created_at REAL NOT NULL,
                UNIQUE(team_id, signature)
            );
            CREATE INDEX IF NOT EXISTS cache_team_time ON semantic_cache(team_id, created_at);
            """
        )
        cache_columns = {row["name"] for row in c.execute("PRAGMA table_info(semantic_cache)")}
        if "query_text" not in cache_columns:
            c.execute("ALTER TABLE semantic_cache ADD COLUMN query_text TEXT NOT NULL DEFAULT ''")
        if not c.execute(
            "SELECT 1 FROM prompts WHERE name='refund-resolution' LIMIT 1"
        ).fetchone():
            c.execute(
                "INSERT INTO prompts(name,version,template,created_at) VALUES(?,?,?,?)",
                (
                    "refund-resolution",
                    1,
                    "Resolve customer refund questions. Order context: {input}",
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            c.execute(
                "INSERT OR IGNORE INTO active_prompts(name,version) VALUES(?,?)",
                ("refund-resolution", 1),
            )
