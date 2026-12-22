from pathlib import Path

from .config import ENVIRONMENT

DASHBOARD_HTML = (
    (Path(__file__).parent / "templates" / "dashboard.html")
    .read_text(encoding="utf-8")
    .replace("__TOMATO_ENVIRONMENT__", ENVIRONMENT)
)
