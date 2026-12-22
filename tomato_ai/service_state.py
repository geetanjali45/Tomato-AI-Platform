from typing import Dict

from fastapi import HTTPException

from .config import GATEWAY_ENABLED_ENV
from .storage import db


def gateway_status() -> Dict[str, bool]:
    with db() as connection:
        row = connection.execute(
            "SELECT value FROM system_settings WHERE name='gateway_enabled'"
        ).fetchone()
    stored_enabled = row is None or row["value"] == "true"
    return {
        "enabled": GATEWAY_ENABLED_ENV and stored_enabled,
        "environment_allows": GATEWAY_ENABLED_ENV,
        "stored_enabled": stored_enabled,
    }


def set_gateway_enabled(enabled: bool):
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
