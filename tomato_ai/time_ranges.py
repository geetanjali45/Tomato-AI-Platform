import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple


def parse_time_range(
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
) -> Tuple[datetime, datetime]:
    if start_time is None and end_time is None:
        end = datetime.now(timezone.utc)
        return end - timedelta(hours=24), end
    if not start_time or not end_time:
        raise ValueError("Provide both start_time and end_time, or omit both.")

    def parse(value: str) -> datetime:
        try:
            normalized = value.strip().replace("Z", "+00:00")
            normalized = re.sub(r"(\.\d{6})\d+", r"\1", normalized)
            parsed = datetime.fromisoformat(normalized)
        except (AttributeError, TypeError, ValueError) as exc:
            raise ValueError("Times must be valid ISO-8601 date or datetime values.") from exc
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)

    start, end = parse(start_time), parse(end_time)
    if start >= end:
        raise ValueError("start_time must be earlier than end_time.")
    return start, end
