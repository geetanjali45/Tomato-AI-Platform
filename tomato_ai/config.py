import os
import re
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=False)

PROVIDER_SPECS = {
    "groq": ("GROQ_API_KEY", "https://api.groq.com/openai/v1", "openai/gpt-oss-20b", 0.17, 0.36, 1000),
    "openai": ("OPENAI_API_KEY", "https://api.openai.com/v1", "gpt-4o-mini", 0.15, 0.60, 700),
    "openrouter": ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1", "openrouter/free", 0.15, 0.60, 700),
    "together": ("TOGETHER_API_KEY", "https://api.together.xyz/v1", "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo", 0.88, 0.88, 900),
    "deepseek": ("DEEPSEEK_API_KEY", "https://api.deepseek.com/v1", "deepseek-chat", 0.27, 1.10, 800),
    "cerebras": ("CEREBRAS_API_KEY", "https://api.cerebras.ai/v1", "llama-3.3-70b", 0.60, 0.60, 850),
}

PROVIDERS = {}
for _name, _spec in PROVIDER_SPECS.items():
    _env, _url, _model, _input_price, _output_price, _speed = _spec
    _key = os.getenv("TOMATO_" + _env, os.getenv(_env, ""))
    if _key:
        _model = os.getenv("TOMATO_" + _name.upper() + "_MODEL", _model)
        _free_model = _name == "openrouter" and (
            _model == "openrouter/free" or _model.endswith(":free")
        )
        _input_price = 0.0 if _free_model else _input_price
        _output_price = 0.0 if _free_model else _output_price
        PROVIDERS[_name] = {
            "key": _key,
            "url": os.getenv("TOMATO_" + _name.upper() + "_BASE_URL", _url).rstrip("/"),
            "model": _model,
            "input_price": float(os.getenv("TOMATO_" + _name.upper() + "_INPUT_USD_PER_M", _input_price)),
            "output_price": float(os.getenv("TOMATO_" + _name.upper() + "_OUTPUT_USD_PER_M", _output_price)),
            "speed": _speed,
        }
        if _name == "openrouter":
            PROVIDERS[_name]["http_referer"] = os.getenv(
                "TOMATO_OPENROUTER_HTTP_REFERER",
                "https://tomato-ai-platform-6fw1.onrender.com",
            )
            PROVIDERS[_name]["app_name"] = os.getenv(
                "TOMATO_OPENROUTER_APP_NAME", "Tomato AI Platform"
            )

DATABASE_URL = (
    os.getenv("TOMATO_DATABASE_URL") or os.getenv("SUPABASE_DATABASE_URL") or ""
).strip()
DB_SCHEMA = os.getenv("TOMATO_DB_SCHEMA", "tomato_ai").strip()
if not re.fullmatch(r"[a-z_][a-z0-9_]*", DB_SCHEMA):
    raise ValueError("TOMATO_DB_SCHEMA must be a lowercase PostgreSQL identifier.")
DB_CREATE_SCHEMA = os.getenv("TOMATO_DB_CREATE_SCHEMA", "true").lower() in (
    "1", "true", "yes"
)

_is_render = os.getenv("RENDER", "").lower() == "true"
_default_db_path = (
    Path("/var/data/tomato.sqlite3")
    if _is_render
    else Path(__file__).with_name("tomato.sqlite3")
)
_configured_db_path = os.getenv("TOMATO_DB_PATH")
DB_PATH = Path(_configured_db_path) if _configured_db_path else _default_db_path
if _is_render and not DB_PATH.is_absolute():
    DB_PATH = Path("/var/data") / DB_PATH

if not DATABASE_URL:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

USD_TO_INR = float(os.getenv("TOMATO_USD_TO_INR", "83.0"))

CACHE_TTL_SECONDS = int(os.getenv("TOMATO_CACHE_TTL_SECONDS", "300"))

CACHE_THRESHOLD = float(os.getenv("TOMATO_CACHE_SIMILARITY", "0.96"))

TRACE_QUEUE_LIMIT = int(os.getenv("TOMATO_TRACE_QUEUE_LIMIT", "10000"))

EVAL_HOOKS_ENABLED = os.getenv("TOMATO_EVAL_HOOKS_ENABLED", "false").lower() in ("1", "true", "yes")

ADMIN_TOKEN = os.getenv("TOMATO_ADMIN_TOKEN", "")

_environment = os.getenv("TOMATO_ENVIRONMENT")
ENVIRONMENT = (
    _environment.strip().lower()
    if _environment is not None
    else "production" if os.getenv("RENDER", "").lower() == "true" else "development"
)
if ENVIRONMENT not in {"production", "staging", "development"}:
    raise ValueError("TOMATO_ENVIRONMENT must be production, staging, or development.")

PROVIDER_TIMEOUT = float(os.getenv("TOMATO_PROVIDER_TIMEOUT_SECONDS", "35"))

MAX_RETRIES = max(1, int(os.getenv("TOMATO_PROVIDER_RETRIES", "2")))
