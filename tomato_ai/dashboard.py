from pathlib import Path

from .config import ENVIRONMENT, PUBLIC_APP_ACCESS

DASHBOARD_HTML = (
    (Path(__file__).parent / "templates" / "dashboard.html")
    .read_text(encoding="utf-8")
    .replace("__TOMATO_ENVIRONMENT__", ENVIRONMENT)
    .replace("__TOMATO_PUBLIC_APP_ACCESS__", str(PUBLIC_APP_ACCESS).lower())
)
