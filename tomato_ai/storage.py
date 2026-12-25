import asyncio
import json
import re
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict

from .config import (
    DATABASE_URL,
    DB_CREATE_SCHEMA,
    DB_PATH,
    DB_POOL_MAX_SIZE,
    DB_POOL_MAX_WAITING,
    DB_POOL_TIMEOUT_SECONDS,
    DB_SCHEMA,
)

_postgres_pool = None
_postgres_pool_lock = threading.Lock()


async def run_write(function, *args):
    return await asyncio.to_thread(function, *args)


def open_db_pool():
    if not DATABASE_URL:
        return
    global _postgres_pool
    if _postgres_pool is not None:
        return
    with _postgres_pool_lock:
        if _postgres_pool is None:
            from psycopg_pool import ConnectionPool

            _postgres_pool = ConnectionPool(
                DATABASE_URL,
                min_size=1,
                max_size=DB_POOL_MAX_SIZE,
                timeout=DB_POOL_TIMEOUT_SECONDS,
                max_waiting=DB_POOL_MAX_WAITING,
                kwargs={
                    "row_factory": _postgres_row_factory,
                    "prepare_threshold": None,
                    "application_name": "tomato-ai",
                },
                open=False,
            )
            _postgres_pool.open(wait=True)


def close_db_pool():
    global _postgres_pool
    with _postgres_pool_lock:
        pool = _postgres_pool
        _postgres_pool = None
    if pool is not None:
        pool.close()


class _PostgresCursor:
    def __init__(self, cursor, lastrowid=None):
        self._cursor = cursor
        self.lastrowid = lastrowid

    def __getattr__(self, name):
        return getattr(self._cursor, name)


class _PostgresConnection:
    def __init__(self, connection):
        self._connection = connection

    def execute(self, query, parameters=()):
        statement = query.strip().rstrip(";")
        if re.match(r"INSERT OR IGNORE INTO active_prompts\b", statement, re.I):
            statement = re.sub(
                r"INSERT OR IGNORE INTO", "INSERT INTO", statement, count=1, flags=re.I
            ) + " ON CONFLICT(name) DO NOTHING"
        elif re.match(r"INSERT OR REPLACE INTO active_prompts\b", statement, re.I):
            statement = re.sub(
                r"INSERT OR REPLACE INTO", "INSERT INTO", statement, count=1, flags=re.I
            ) + (
                " ON CONFLICT(name) DO UPDATE SET "
                "version=EXCLUDED.version, promoted_at=EXCLUDED.promoted_at"
            )
        elif re.match(r"INSERT OR REPLACE INTO eval_datasets\b", statement, re.I):
            statement = re.sub(
                r"INSERT OR REPLACE INTO", "INSERT INTO", statement, count=1, flags=re.I
            ) + (
                " ON CONFLICT(name) DO UPDATE SET "
                "cases=EXCLUDED.cases, updated_at=EXCLUDED.updated_at"
            )
        elif re.match(r"INSERT OR REPLACE INTO system_settings\b", statement, re.I):
            statement = re.sub(
                r"INSERT OR REPLACE INTO", "INSERT INTO", statement, count=1, flags=re.I
            ) + (
                " ON CONFLICT(name) DO UPDATE SET value=EXCLUDED.value"
            )
        elif re.match(r"INSERT OR REPLACE INTO semantic_cache\b", statement, re.I):
            statement = re.sub(
                r"INSERT OR REPLACE INTO", "INSERT INTO", statement, count=1, flags=re.I
            ) + (
                " ON CONFLICT(team_id,signature) DO UPDATE SET "
                "vector=EXCLUDED.vector, query_text=EXCLUDED.query_text, "
                "response=EXCLUDED.response, created_at=EXCLUDED.created_at"
            )

        statement = statement.replace("?", "%s")
        if re.match(r"INSERT INTO (teams|api_keys|eval_runs)\b", statement, re.I):
            if " RETURNING " not in statement.upper():
                statement += " RETURNING id"
            cursor = self._connection.execute(statement, parameters)
            row = cursor.fetchone()
            return _PostgresCursor(cursor, row["id"] if row else None)
        return self._connection.execute(statement, parameters)


class _PostgresRow(dict):
    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


def _postgres_row_factory(cursor):
    if cursor.description is None:
        return tuple
    columns = [column.name for column in cursor.description]

    def make_row(values):
        return _PostgresRow(zip(columns, values))

    return make_row


@contextmanager
def db():
    if DATABASE_URL:
        open_db_pool()
        with _postgres_pool.connection() as connection:
            try:
                connection.execute('SET LOCAL search_path TO "' + DB_SCHEMA + '"')
                yield _PostgresConnection(connection)
                connection.commit()
            except Exception:
                connection.rollback()
                raise
        return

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


def begin_write(connection):
    if not DATABASE_URL:
        connection.execute("BEGIN IMMEDIATE")


def lock_team_name_writes(connection):
    if DATABASE_URL:
        connection.execute("SELECT pg_advisory_xact_lock(1414487361)")
    else:
        connection.execute("BEGIN IMMEDIATE")


def _deduplicate_team_names(connection):
    rows = connection.execute("SELECT id,name FROM teams ORDER BY id").fetchall()
    occupied = {
        str(row["name"] or "").strip().lower()
        for row in rows
    }
    seen = set()
    for row in rows:
        team_id = int(row["id"])
        original = str(row["name"] or "")
        name = original.strip() or "team"
        normalized = name.lower()
        if normalized not in seen:
            if name != original:
                connection.execute(
                    "UPDATE teams SET name=? WHERE id=?", (name, team_id)
                )
            seen.add(normalized)
            occupied.add(normalized)
            continue

        base_name = f"{name} (team {team_id})"
        candidate = base_name
        suffix = 2
        while candidate.lower() in occupied or candidate.lower() in seen:
            candidate = f"{base_name} {suffix}"
            suffix += 1
        connection.execute(
            "UPDATE teams SET name=? WHERE id=?", (candidate, team_id)
        )
        seen.add(candidate.lower())
        occupied.add(candidate.lower())

    connection.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS teams_name_normalized_unique "
        "ON teams(lower(trim(name)))"
    )


def _seed_defaults(connection):
    timestamp = datetime.now(timezone.utc).isoformat()
    templates = {
        1: "Resolve customer refund questions. Order context: {input}",
        2: (
            "Resolve Tomato refund questions using only the supplied order context. "
            "State verified item, status, amount in INR, and the next step when available. "
            "Do not invent order details or claim a refund has been issued. "
            "Customer question: {input}"
        ),
    }
    for version, template in templates.items():
        if not connection.execute(
            "SELECT 1 FROM prompts WHERE name='refund-resolution' AND version=?",
            (version,),
        ).fetchone():
            connection.execute(
                "INSERT INTO prompts(name,version,template,created_at) VALUES(?,?,?,?)",
                ("refund-resolution", version, template, timestamp),
            )

    if not connection.execute(
        "SELECT 1 FROM active_prompts WHERE name='refund-resolution'"
    ).fetchone():
        connection.execute(
            "INSERT OR IGNORE INTO active_prompts(name,version,promoted_at) VALUES(?,?,?)",
            ("refund-resolution", 1, timestamp),
        )



def _init_postgres():
    schema = f'"{DB_SCHEMA}"'
    statements = [
        """CREATE TABLE IF NOT EXISTS teams(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            name TEXT NOT NULL, rpm INTEGER NOT NULL DEFAULT 60,
            budget_inr DOUBLE PRECISION NOT NULL DEFAULT 1000,
            budget_tokens BIGINT NOT NULL DEFAULT 0,
            routing TEXT NOT NULL DEFAULT 'cheapest', blocked_topics TEXT NOT NULL DEFAULT '[]',
            cache_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.96,
            cache_ttl INTEGER NOT NULL DEFAULT 300,
            ab_provider TEXT, ab_percent INTEGER NOT NULL DEFAULT 0,
            used_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
            used_tokens BIGINT NOT NULL DEFAULT 0, created_at TEXT NOT NULL
        )""",
        """CREATE TABLE IF NOT EXISTS api_keys(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            team_id BIGINT NOT NULL, key_hash TEXT NOT NULL UNIQUE,
            label TEXT NOT NULL, rpm INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            FOREIGN KEY(team_id) REFERENCES teams(id)
        )""",
        "CREATE TABLE IF NOT EXISTS system_settings(name TEXT PRIMARY KEY, value TEXT NOT NULL)",
        """CREATE TABLE IF NOT EXISTS audit_events(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            actor TEXT NOT NULL, action TEXT NOT NULL, resource_type TEXT NOT NULL,
            resource_id TEXT, metadata TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
        )""",
        "CREATE INDEX IF NOT EXISTS audit_events_created ON audit_events(created_at)",
        "CREATE TABLE IF NOT EXISTS rate_hits(key_id BIGINT NOT NULL, hit_at DOUBLE PRECISION NOT NULL)",
        "CREATE INDEX IF NOT EXISTS rate_hits_key_time ON rate_hits(key_id, hit_at)",
        """CREATE TABLE IF NOT EXISTS prompts(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            name TEXT NOT NULL, version INTEGER NOT NULL, template TEXT NOT NULL,
            created_at TEXT NOT NULL, UNIQUE(name, version)
        )""",
        "CREATE TABLE IF NOT EXISTS active_prompts("
        "name TEXT PRIMARY KEY, version INTEGER NOT NULL, promoted_at TEXT NOT NULL DEFAULT '')",
        """CREATE TABLE IF NOT EXISTS eval_runs(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            name TEXT NOT NULL, status TEXT NOT NULL, result TEXT NOT NULL DEFAULT '[]',
            error TEXT, created_at TEXT NOT NULL
        )""",
        "CREATE TABLE IF NOT EXISTS eval_datasets(name TEXT PRIMARY KEY, cases TEXT NOT NULL, updated_at TEXT NOT NULL)",
        """CREATE TABLE IF NOT EXISTS orders(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            team_id BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
            order_id TEXT NOT NULL, item TEXT NOT NULL, status TEXT NOT NULL,
            amount DOUBLE PRECISION, currency TEXT NOT NULL DEFAULT 'INR',
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
            UNIQUE(team_id, order_id)
        )""",
        "CREATE INDEX IF NOT EXISTS orders_team_updated ON orders(team_id, updated_at)",
        """CREATE TABLE IF NOT EXISTS traces(
            id TEXT PRIMARY KEY, team_id BIGINT NOT NULL, route TEXT, provider TEXT,
            input_tokens BIGINT NOT NULL DEFAULT 0, output_tokens BIGINT NOT NULL DEFAULT 0,
            cost_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
            latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
            cache_hit INTEGER NOT NULL DEFAULT 0, fallback INTEGER NOT NULL DEFAULT 0,
            ab_arm TEXT, error TEXT, route_log TEXT, created_at TEXT NOT NULL
        )""",
        """CREATE TABLE IF NOT EXISTS shadow_traces(
            id TEXT PRIMARY KEY, team_id BIGINT NOT NULL, primary_provider TEXT NOT NULL,
            shadow_provider TEXT NOT NULL, shadow_model TEXT NOT NULL DEFAULT '',
            similarity DOUBLE PRECISION,
            latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
            input_tokens BIGINT NOT NULL DEFAULT 0, output_tokens BIGINT NOT NULL DEFAULT 0,
            cost_inr DOUBLE PRECISION NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL
        )""",
        "CREATE INDEX IF NOT EXISTS shadow_traces_created ON shadow_traces(created_at)",
        "CREATE INDEX IF NOT EXISTS traces_created ON traces(created_at)",
        "CREATE INDEX IF NOT EXISTS traces_team ON traces(team_id, created_at)",
        f"""CREATE TABLE IF NOT EXISTS semantic_cache(
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            team_id BIGINT NOT NULL, signature TEXT NOT NULL, vector TEXT NOT NULL,
            query_text TEXT NOT NULL DEFAULT '', response TEXT NOT NULL,
            created_at DOUBLE PRECISION NOT NULL, UNIQUE(team_id, signature)
        )""",
        "CREATE INDEX IF NOT EXISTS cache_team_time ON semantic_cache(team_id, created_at)",
    ]
    with db() as connection:
        if DB_CREATE_SCHEMA:
            connection.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")
        elif not connection.execute(
            "SELECT 1 FROM information_schema.schemata WHERE schema_name=?",
            (DB_SCHEMA,),
        ).fetchone():
            raise RuntimeError(
                f"PostgreSQL schema '{DB_SCHEMA}' must be created before startup."
            )
        for statement in statements:
            connection.execute(statement)
        connection.execute(
            "ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS active INTEGER NOT NULL DEFAULT 1"
        )
        connection.execute(
            "ALTER TABLE semantic_cache ADD COLUMN IF NOT EXISTS "
            "query_text TEXT NOT NULL DEFAULT ''"
        )
        connection.execute(
            "ALTER TABLE active_prompts ADD COLUMN IF NOT EXISTS "
            "promoted_at TEXT NOT NULL DEFAULT ''"
        )
        connection.execute(
            "ALTER TABLE traces ADD COLUMN IF NOT EXISTS route_log TEXT"
        )
        connection.execute(
            "ALTER TABLE teams ADD COLUMN IF NOT EXISTS ab_provider TEXT"
        )
        connection.execute(
            "ALTER TABLE teams ADD COLUMN IF NOT EXISTS ab_percent INTEGER NOT NULL DEFAULT 0"
        )
        connection.execute(
            "ALTER TABLE traces ADD COLUMN IF NOT EXISTS ab_arm TEXT"
        )
        connection.execute(
            "ALTER TABLE shadow_traces ADD COLUMN IF NOT EXISTS "
            "shadow_model TEXT NOT NULL DEFAULT ''"
        )
        _deduplicate_team_names(connection)
        _seed_defaults(connection)


def init_db():
    if DATABASE_URL:
        open_db_pool()
        _init_postgres()
        return

    with db() as connection:
        connection.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS teams(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, rpm INTEGER NOT NULL DEFAULT 60,
                budget_inr REAL NOT NULL DEFAULT 1000, budget_tokens INTEGER NOT NULL DEFAULT 0,
                routing TEXT NOT NULL DEFAULT 'cheapest', blocked_topics TEXT NOT NULL DEFAULT '[]',
                cache_threshold REAL NOT NULL DEFAULT 0.96, cache_ttl INTEGER NOT NULL DEFAULT 300,
                ab_provider TEXT, ab_percent INTEGER NOT NULL DEFAULT 0,
                used_inr REAL NOT NULL DEFAULT 0, used_tokens INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS api_keys(
                id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL, key_hash TEXT NOT NULL UNIQUE,
                label TEXT NOT NULL, rpm INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                FOREIGN KEY(team_id) REFERENCES teams(id)
            );
            CREATE TABLE IF NOT EXISTS system_settings(name TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS audit_events(
                id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
                resource_type TEXT NOT NULL, resource_id TEXT,
                metadata TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS audit_events_created ON audit_events(created_at);
            CREATE TABLE IF NOT EXISTS rate_hits(key_id INTEGER NOT NULL, hit_at REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS rate_hits_key_time ON rate_hits(key_id, hit_at);
            CREATE TABLE IF NOT EXISTS prompts(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL,
                template TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(name, version)
            );
            CREATE TABLE IF NOT EXISTS active_prompts(
                name TEXT PRIMARY KEY, version INTEGER NOT NULL, promoted_at TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS eval_runs(
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL,
                result TEXT NOT NULL DEFAULT '[]', error TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS eval_datasets(
                name TEXT PRIMARY KEY, cases TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS orders(
                id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL,
                order_id TEXT NOT NULL, item TEXT NOT NULL, status TEXT NOT NULL,
                amount REAL, currency TEXT NOT NULL DEFAULT 'INR',
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                UNIQUE(team_id, order_id), FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS orders_team_updated ON orders(team_id, updated_at);
            CREATE TABLE IF NOT EXISTS traces(
                id TEXT PRIMARY KEY, team_id INTEGER NOT NULL, route TEXT, provider TEXT,
                input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
                cost_inr REAL NOT NULL DEFAULT 0, latency_ms REAL NOT NULL DEFAULT 0,
                cache_hit INTEGER NOT NULL DEFAULT 0, fallback INTEGER NOT NULL DEFAULT 0,
                ab_arm TEXT, error TEXT, route_log TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS shadow_traces(
                id TEXT PRIMARY KEY, team_id INTEGER NOT NULL, primary_provider TEXT NOT NULL,
                shadow_provider TEXT NOT NULL, shadow_model TEXT NOT NULL DEFAULT '',
                similarity REAL, latency_ms REAL NOT NULL DEFAULT 0,
                input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
                cost_inr REAL NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS shadow_traces_created ON shadow_traces(created_at);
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
        key_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(api_keys)")
        }
        if "active" not in key_columns:
            connection.execute(
                "ALTER TABLE api_keys ADD COLUMN active INTEGER NOT NULL DEFAULT 1"
            )
        cache_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(semantic_cache)")
        }
        if "query_text" not in cache_columns:
            connection.execute(
                "ALTER TABLE semantic_cache ADD COLUMN query_text TEXT NOT NULL DEFAULT ''"
            )
        prompt_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(active_prompts)")
        }
        if "promoted_at" not in prompt_columns:
            connection.execute(
                "ALTER TABLE active_prompts ADD COLUMN promoted_at TEXT NOT NULL DEFAULT ''"
            )
        trace_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(traces)")
        }
        if "route_log" not in trace_columns:
            connection.execute("ALTER TABLE traces ADD COLUMN route_log TEXT")
        team_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(teams)")
        }
        if "ab_provider" not in team_columns:
            connection.execute("ALTER TABLE teams ADD COLUMN ab_provider TEXT")
        if "ab_percent" not in team_columns:
            connection.execute(
                "ALTER TABLE teams ADD COLUMN ab_percent INTEGER NOT NULL DEFAULT 0"
            )
        _deduplicate_team_names(connection)
        trace_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(traces)")
        }
        if "ab_arm" not in trace_columns:
            connection.execute("ALTER TABLE traces ADD COLUMN ab_arm TEXT")
        shadow_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(shadow_traces)")
        }
        if "shadow_model" not in shadow_columns:
            connection.execute(
                "ALTER TABLE shadow_traces ADD COLUMN shadow_model TEXT NOT NULL DEFAULT ''"
            )
        _seed_defaults(connection)

def record_audit_event(connection, actor, action, resource_type, resource_id=None, metadata=None, created_at=None):
    """Persist a sanitized administrative event; callers must never pass secrets or user payloads."""
    connection.execute(
        "INSERT INTO audit_events(actor,action,resource_type,resource_id,metadata,created_at) VALUES(?,?,?,?,?,?)",
        (
            str(actor or "system")[:40],
            str(action)[:100],
            str(resource_type)[:60],
            str(resource_id)[:120] if resource_id is not None else None,
            json.dumps(metadata or {}, separators=(",", ":"), sort_keys=True),
            created_at or datetime.now(timezone.utc).isoformat(),
        ),
    )
