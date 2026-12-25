import os
import re
from pathlib import Path

from dotenv import load_dotenv

if os.getenv("TOMATO_LOAD_DOTENV", "true").lower() not in ("0", "false", "no"):
    load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=False)

PROVIDER_SPECS = {
    "groq": ("GROQ_API_KEY", "https://api.groq.com/openai/v1", "openai/gpt-oss-20b", 0.17, 0.36, 700),
    "openai": ("OPENAI_API_KEY", "https://api.openai.com/v1", "gpt-4o-mini", 0.15, 0.60, 700),
    "openrouter": ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1", "openrouter/free", 0.15, 0.60, 1000),
    "together": ("TOGETHER_API_KEY", "https://api.together.xyz/v1", "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo", 0.88, 0.88, 900),
    "deepseek": ("DEEPSEEK_API_KEY", "https://api.deepseek.com/v1", "deepseek-chat", 0.27, 1.10, 800),
    "cerebras": ("CEREBRAS_API_KEY", "https://api.cerebras.ai/v1", "llama-3.3-70b", 0.60, 0.60, 850),
    "gemini": ("GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.5-flash-lite", 1.50, 7.50, 850),
}

PROVIDERS = {}
for _name, _spec in PROVIDER_SPECS.items():
    _env, _url, _model, _input_price, _output_price, _speed = _spec
    _key = os.getenv("TOMATO_" + _env, os.getenv(_env, ""))
    if _key:
        _model = os.getenv("TOMATO_" + _name.upper() + "_MODEL", _model)
        _additional_models = [
            model.strip()
            for model in os.getenv("TOMATO_" + _name.upper() + "_MODELS", "").split(",")
            if model.strip()
        ]
        _models = list(dict.fromkeys([_model] + _additional_models))
        _free_model = _name == "openrouter" and (
            _model == "openrouter/free" or _model.endswith(":free")
        )
        _input_price = 0.0 if _free_model else _input_price
        _output_price = 0.0 if _free_model else _output_price
        PROVIDERS[_name] = {
            "key": _key,
            "url": os.getenv("TOMATO_" + _name.upper() + "_BASE_URL", _url).rstrip("/"),
            "model": _model,
            "models": _models,
            "configured_models": list(_models),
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

MODEL_PROVIDERS = {}
for _provider_name, _provider in PROVIDERS.items():
    for _model_name in _provider["models"]:
        _existing_provider = MODEL_PROVIDERS.get(_model_name)
        if _existing_provider and _existing_provider != _provider_name:
            raise ValueError(
                "Model ID " + _model_name + " is configured for multiple providers."
            )
        MODEL_PROVIDERS[_model_name] = _provider_name

DATABASE_URL = (
    os.getenv("TOMATO_DATABASE_URL") or os.getenv("SUPABASE_DATABASE_URL") or ""
).strip()
DB_SCHEMA = os.getenv("TOMATO_DB_SCHEMA", "tomato_ai").strip()
DB_POOL_MAX_SIZE = max(2, int(os.getenv("TOMATO_DB_POOL_MAX_SIZE", "8")))
DB_POOL_TIMEOUT_SECONDS = max(1.0, float(os.getenv("TOMATO_DB_POOL_TIMEOUT_SECONDS", "10")))
DB_POOL_MAX_WAITING = max(
    1, int(os.getenv("TOMATO_DB_POOL_MAX_WAITING", str(DB_POOL_MAX_SIZE * 2)))
)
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
if CACHE_THRESHOLD < 0.90 or CACHE_THRESHOLD > 1:
    raise ValueError("TOMATO_CACHE_SIMILARITY must be between 0.90 and 1.")

TRACE_QUEUE_LIMIT = int(os.getenv("TOMATO_TRACE_QUEUE_LIMIT", "10000"))

EVAL_HOOKS_ENABLED = os.getenv("TOMATO_EVAL_HOOKS_ENABLED", "false").lower() in ("1", "true", "yes")

ADMIN_TOKEN = os.getenv("TOMATO_ADMIN_TOKEN", "")
_public_app_access = os.getenv("TOMATO_PUBLIC_APP_ACCESS")
if _public_app_access is None:
    _public_app_access = os.getenv("TOMATO_PUBLIC_DEMO_READ_ONLY", "false")
PUBLIC_APP_ACCESS = _public_app_access.lower() in ("1", "true", "yes")
SINGLE_INSTANCE_FAST_PATH = os.getenv("TOMATO_SINGLE_INSTANCE_FAST_PATH", "false").lower() in (
    "1", "true", "yes"
)
GATEWAY_ENABLED_ENV = os.getenv("TOMATO_GATEWAY_ENABLED", "true").lower() in (
    "1", "true", "yes"
)

_default_embedding_model = (
    "nvidia/nemotron-3.5-embed-1b:free" if "openrouter" in PROVIDERS else ""
)
_embedding_model_override = os.getenv("TOMATO_EMBEDDING_MODEL", "").strip()
_configured_embedding_model = _embedding_model_override or _default_embedding_model
EMBEDDING_MODEL = (
    "" if _configured_embedding_model.lower() in {"off", "disabled", "none"}
    else _configured_embedding_model
)
EMBEDDING_PROVIDER = os.getenv("TOMATO_EMBEDDING_PROVIDER", "openrouter").strip()
_embedding_provider = PROVIDERS.get(EMBEDDING_PROVIDER, {})
EMBEDDING_URL = os.getenv(
    "TOMATO_EMBEDDING_URL",
    _embedding_provider.get("url", "") + "/embeddings" if EMBEDDING_MODEL else "",
).strip().rstrip("/") or (
    _embedding_provider.get("url", "") + "/embeddings" if EMBEDDING_MODEL else ""
)
EMBEDDING_API_KEY = os.getenv(
    "TOMATO_EMBEDDING_API_KEY",
    _embedding_provider.get("key", "") if EMBEDDING_MODEL else "",
) or (_embedding_provider.get("key", "") if EMBEDDING_MODEL else "")
EMBEDDING_TIMEOUT = float(os.getenv("TOMATO_EMBEDDING_TIMEOUT_SECONDS", "3"))
if EMBEDDING_MODEL and (not EMBEDDING_URL or not EMBEDDING_API_KEY):
    raise ValueError(
        "TOMATO_EMBEDDING_MODEL requires a configured embedding URL and API key."
    )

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

SHADOW_PROVIDER = os.getenv("TOMATO_SHADOW_PROVIDER", "").strip().lower()
if SHADOW_PROVIDER and SHADOW_PROVIDER not in PROVIDERS:
    raise ValueError("TOMATO_SHADOW_PROVIDER must name a configured provider.")
SHADOW_MODEL = os.getenv("TOMATO_SHADOW_MODEL", "").strip()
if SHADOW_PROVIDER:
    if SHADOW_MODEL and SHADOW_MODEL not in PROVIDERS[SHADOW_PROVIDER]["models"]:
        raise ValueError(
            "TOMATO_SHADOW_MODEL must be a model configured for TOMATO_SHADOW_PROVIDER."
        )
    SHADOW_MODEL = SHADOW_MODEL or PROVIDERS[SHADOW_PROVIDER]["model"]
elif SHADOW_MODEL:
    raise ValueError("TOMATO_SHADOW_MODEL requires TOMATO_SHADOW_PROVIDER.")
SHADOW_SAMPLE_RATE = float(os.getenv("TOMATO_SHADOW_SAMPLE_RATE", "0"))
if not 0 <= SHADOW_SAMPLE_RATE <= 0.1:
    raise ValueError("TOMATO_SHADOW_SAMPLE_RATE must be between 0 and 0.1.")
if SHADOW_SAMPLE_RATE and not SHADOW_PROVIDER:
    raise ValueError("TOMATO_SHADOW_SAMPLE_RATE requires TOMATO_SHADOW_PROVIDER.")
