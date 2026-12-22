import re
from typing import Any, Dict

from fastapi import HTTPException

from .storage import db


def expand_registered_prompt(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = dict(payload)
    prompt_spec = result.pop("tomato_prompt", None)
    if prompt_spec is None:
        return result
    if not isinstance(prompt_spec, dict) or not isinstance(prompt_spec.get("name"), str):
        raise HTTPException(status_code=400, detail="tomato_prompt requires a prompt name.")
    variables = prompt_spec.get("variables", {})
    if not isinstance(variables, dict):
        raise HTTPException(status_code=400, detail="tomato_prompt variables must be an object.")
    with db() as c:
        row = c.execute(
            """SELECT p.template FROM active_prompts a
               JOIN prompts p ON p.name=a.name AND p.version=a.version
               WHERE a.name=?""",
            (prompt_spec["name"],),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="No active version for this prompt.")
    template = row["template"]
    placeholders = set(re.findall(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}", template))
    missing = placeholders.difference(variables)
    if missing:
        raise HTTPException(
            status_code=422,
            detail="Missing prompt variables: " + ", ".join(sorted(missing)),
        )
    rendered = re.sub(
        r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}",
        lambda match: str(variables[match.group(1)]),
        template,
    )
    result["messages"] = [{"role": "system", "content": rendered}] + list(result.get("messages", []))
    return result
