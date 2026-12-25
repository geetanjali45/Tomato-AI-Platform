import asyncio
from typing import Any, Dict, Optional

from .security import utc_now
from .storage import db, run_write
from .config import TRACE_QUEUE_LIMIT

trace_queue: Optional[asyncio.Queue] = None
trace_worker_task = None
trace_drops = 0

async def enqueue_trace(trace: Dict[str, Any]):
    global trace_drops, trace_queue
    if trace_queue is None:
        trace_queue = asyncio.Queue(maxsize=TRACE_QUEUE_LIMIT)
    try:
        trace_queue.put_nowait(trace)
    except asyncio.QueueFull:
        trace_drops += 1

async def trace_writer(queue: asyncio.Queue):
    while True:
        item = await queue.get()
        if item is None:
            queue.task_done()
            return
        try:
            await run_write(persist_trace, item)
        finally:
            queue.task_done()

def persist_trace(item: Dict[str, Any]):
    with db() as c:
        c.execute(
            """INSERT INTO traces(id,team_id,route,provider,input_tokens,output_tokens,cost_inr,
               latency_ms,cache_hit,fallback,ab_arm,error,route_log,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                item["id"], item["team_id"], item["route"], item["provider"],
                item["input_tokens"], item["output_tokens"], item["cost_inr"],
                item["latency_ms"], int(item["cache_hit"]), int(item["fallback"]),
                item.get("ab_arm"), item["error"], item.get("route_log"), item["created_at"],
            ),
        )


async def start_trace_worker():
    global trace_worker_task, trace_queue
    trace_queue = asyncio.Queue(maxsize=TRACE_QUEUE_LIMIT)
    trace_worker_task = asyncio.create_task(trace_writer(trace_queue))


async def stop_trace_worker():
    if trace_worker_task and trace_queue:
        try:
            await asyncio.wait_for(trace_queue.join(), timeout=2.0)
            trace_queue.put_nowait(None)
            await asyncio.wait_for(trace_worker_task, timeout=2.0)
        except (asyncio.QueueFull, asyncio.TimeoutError):
            trace_worker_task.cancel()
