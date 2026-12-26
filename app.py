import asyncio
import re
import time
from html import escape as escape_html
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg_pool import PoolTimeout, TooManyRequests

from tomato_ai.config import (
    DATABASE_URL,
    DB_SCHEMA,
    ENVIRONMENT,
    PUBLIC_APP_ACCESS,
    PROVIDERS,
    SHADOW_PROVIDER,
    SHADOW_SAMPLE_RATE,
    SINGLE_INSTANCE_FAST_PATH,
)
from tomato_ai.control_plane import router as control_plane_router
from tomato_ai.gateway import gateway_completion
from tomato_ai.experiments import stop_shadow_tasks
from tomato_ai.mcp_server import router as mcp_router
from tomato_ai.prompts import expand_registered_prompt
from tomato_ai.providers import close_provider_clients, start_provider_clients
from tomato_ai.reference_agent import router as reference_agent_router
from tomato_ai.security import (
    cached_team_key,
    get_team_key,
    openai_error,
    warm_team_key_cache,
)
from tomato_ai.service_state import gateway_status
from tomato_ai.storage import close_db_pool, init_db
from tomato_ai.telemetry import start_trace_worker, stop_trace_worker

app = FastAPI(title="Tomato AI Gateway", version="1.0.0")


@app.exception_handler(PoolTimeout)
@app.exception_handler(TooManyRequests)
async def database_pool_timeout(request: Request, exc: Exception):
    return JSONResponse(
        status_code=503,
        headers={"Retry-After": "2"},
        content={"detail": "Database is temporarily busy. Please retry shortly."},
    )
app.mount(
    "/static",
    StaticFiles(directory=Path(__file__).parent / "tomato_ai" / "static"),
    name="static",
)
init_db()
if SINGLE_INSTANCE_FAST_PATH:
    gateway_status()
    warm_team_key_cache()
app.add_event_handler("startup", start_trace_worker)
app.add_event_handler("startup", start_provider_clients)
app.add_event_handler("shutdown", stop_trace_worker)
app.add_event_handler("shutdown", stop_shadow_tasks)
app.add_event_handler("shutdown", close_provider_clients)
app.add_event_handler("shutdown", close_db_pool)
app.include_router(control_plane_router)
app.include_router(reference_agent_router)
app.include_router(mcp_router)


ANGULAR_BROWSER_DIR = Path(__file__).parent / "frontend" / "dist" / "tomato-dashboard" / "browser"
ANGULAR_INDEX = ANGULAR_BROWSER_DIR / "index.html"


def angular_index_response() -> HTMLResponse:
    if not ANGULAR_INDEX.is_file():
        raise HTTPException(status_code=503, detail="The Angular dashboard build is unavailable.")
    html = ANGULAR_INDEX.read_text(encoding="utf-8")
    html = re.sub(
        r'data-environment="[^"]*"',
        lambda _: 'data-environment="' + escape_html(ENVIRONMENT, quote=True) + '"',
        html,
    )
    html = re.sub(
        r'data-public-app-access="[^"]*"',
        lambda _: 'data-public-app-access="' + str(PUBLIC_APP_ACCESS).lower() + '"',
        html,
    )
    return HTMLResponse(html)


@app.get("/", response_class=HTMLResponse)
def dashboard():
    return angular_index_response()


@app.get("/healthz")
def health():
    return {
        "status": "ok",
        "configured_providers": list(PROVIDERS),
        "database_backend": "postgresql" if DATABASE_URL else "sqlite",
        "database_schema": DB_SCHEMA if DATABASE_URL else None,
        "single_instance_fast_path": SINGLE_INSTANCE_FAST_PATH,
        "shadow_enabled": bool(SHADOW_PROVIDER and SHADOW_SAMPLE_RATE),
    }


@app.post("/v1/chat/completions")
async def completion(request: Request):
    request_started = time.perf_counter()
    status = gateway_status() if SINGLE_INSTANCE_FAST_PATH else await asyncio.to_thread(gateway_status)
    if not status["enabled"]:
        return openai_error("The Tomato gateway is temporarily disabled.", "gateway_disabled", 503)
    try:
        authorization = request.headers.get("authorization")
        team = cached_team_key(authorization)
        if team is None:
            team = await asyncio.to_thread(get_team_key, authorization)
    except HTTPException as error:
        return openai_error(str(error.detail), "invalid_api_key", error.status_code)
    try:
        payload = await request.json()
    except Exception:
        return openai_error("Request body must be valid JSON.", "invalid_request", 400)
    if not isinstance(payload, dict) or not isinstance(payload.get("messages"), list):
        return openai_error("Request must include a messages array.", "invalid_request", 400)
    try:
        payload = expand_registered_prompt(payload)
    except HTTPException as error:
        return openai_error(str(error.detail), "invalid_prompt", error.status_code)
    chaos = request.headers.get("X-Tomato-Chaos", "")
    return await gateway_completion(
        payload, team, team["key_id"], chaos, request_started
    )


@app.get("/{full_path:path}", include_in_schema=False)
def angular_client_route(full_path: str):
    if full_path == "healthz" or full_path == "api" or full_path.startswith(("api/", "v1/", "mcp")):
        raise HTTPException(status_code=404, detail="Not found.")
    if full_path == "index.html":
        return angular_index_response()

    browser_root = ANGULAR_BROWSER_DIR.resolve()
    requested_file = (browser_root / full_path).resolve()
    if browser_root in requested_file.parents and requested_file.is_file():
        return FileResponse(requested_file)
    if not Path(full_path).suffix:
        return angular_index_response()
    raise HTTPException(status_code=404, detail="Not found.")
