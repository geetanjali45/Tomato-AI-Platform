import threading
from typing import Dict, Optional

from fastapi import HTTPException

from .config import GATEWAY_ENABLED_ENV, SINGLE_INSTANCE_FAST_PATH
from .storage import db

_status_lock = threading.Lock()
_status_cache: Optional[Dict[str, bool]] = None


def gateway_status() -> Dict[str, bool]:
    global _status_cache
    if SINGLE_INSTANCE_FAST_PATH:
        with _status_lock:
            if _status_cache is not None:
                return dict(_status_cache)
    with db() as connection:
        row = connection.execute(
            "SELECT value FROM system_settings WHERE name='gateway_enabled'"
        ).fetchone()
    stored_enabled = row is None or row["value"] == "true"
    status = {
        "enabled": GATEWAY_ENABLED_ENV and stored_enabled,
        "environment_allows": GATEWAY_ENABLED_ENV,
        "stored_enabled": stored_enabled,
    }
    if SINGLE_INSTANCE_FAST_PATH:
        with _status_lock:
            _status_cache = status
    return dict(status)


def set_gateway_enabled(enabled: bool):
    global _status_cache
    if enabled and not GATEWAY_ENABLED_ENV:
        raise HTTPException(
            status_code=409,
            detail="TOMATO_GATEWAY_ENABLED=false is forcing the gateway off.",
        )
    with db() as connection:
        connection.execute(
            "INSERT OR REPLACE INTO system_settings(name,value) VALUES(?,?)",
            ("gateway_enabled", "true" if enabled else "false"),
        )
    with _status_lock:
        _status_cache = None


def key_issuance_enabled() -> bool:
    with db() as connection:
        row = connection.execute(
            "SELECT value FROM system_settings WHERE name='key_issuance_enabled'"
        ).fetchone()
    return row is None or row["value"] == "true"


def set_key_issuance_enabled(enabled: bool):
    with db() as connection:
        connection.execute(
            "INSERT OR REPLACE INTO system_settings(name,value) VALUES(?,?)",
            ("key_issuance_enabled", "true" if enabled else "false"),
        )
