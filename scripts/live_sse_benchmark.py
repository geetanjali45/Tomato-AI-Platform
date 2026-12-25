import argparse
import asyncio
import json
import os
import time
from collections import Counter

import httpx


def percentile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    return round(ordered[min(len(ordered) - 1, int((len(ordered) - 1) * fraction))], 2)


def parse_server_timing(value):
    timings = {}
    for segment in value.split(","):
        name, separator, duration = segment.strip().partition(";dur=")
        if separator:
            try:
                timings[name] = float(duration)
            except ValueError:
                continue
    return timings


async def benchmark(endpoint, api_key, requests, concurrency):
    limits = httpx.Limits(
        max_connections=concurrency,
        max_keepalive_connections=concurrency,
    )
    timeout = httpx.Timeout(90.0, connect=15.0)
    payload = {
        "model": "auto",
        "messages": [{"role": "user", "content": "Reply OK."}],
        "max_tokens": 1,
        "stream": True,
        "stream_options": {"include_usage": True},
    }
    async with httpx.AsyncClient(limits=limits, timeout=timeout) as client:
        semaphore = asyncio.Semaphore(concurrency)

        async def send():
            async with semaphore:
                started = time.perf_counter()
                try:
                    async with client.stream(
                        "POST",
                        endpoint,
                        headers={"Authorization": "Bearer " + api_key},
                        json=payload,
                    ) as response:
                        overhead = response.headers.get("x-tomato-gateway-overhead-ms")
                        provider = response.headers.get("x-tomato-provider", "unknown")
                        server_timing = parse_server_timing(
                            response.headers.get("server-timing", "")
                        )
                        body = await response.aread()
                        return {
                            "status": str(response.status_code),
                            "error_body": body[:500].decode("utf-8", errors="replace") if response.status_code != 200 else None,
                            "overhead_ms": float(overhead) if overhead is not None else None,
                            "provider": provider,
                            "server_timing": server_timing,
                            "elapsed_ms": (time.perf_counter() - started) * 1000,
                        }
                except httpx.HTTPError as error:
                    return {
                        "status": "transport:" + type(error).__name__,
                        "error_body": str(error)[:500],
                        "overhead_ms": None,
                        "provider": "unknown",
                        "server_timing": {},
                        "elapsed_ms": (time.perf_counter() - started) * 1000,
                    }

        return await asyncio.gather(*(send() for _ in range(requests)))


def main():
    parser = argparse.ArgumentParser(
        description="Measure gateway-reported overhead for concurrent live SSE requests."
    )
    parser.add_argument("--url", required=True, help="Base URL of the deployed Tomato service.")
    parser.add_argument("--requests", type=int, default=50)
    parser.add_argument("--concurrency", type=int, default=50)
    args = parser.parse_args()
    api_key = os.environ.get("TOMATO_API_KEY", "")
    if not api_key:
        parser.error("Set TOMATO_API_KEY in the environment; the key is never printed.")
    if not 1 <= args.requests <= 50 or not 1 <= args.concurrency <= 50:
        parser.error("requests and concurrency must each be between 1 and 50.")

    endpoint = args.url.rstrip("/") + "/v1/chat/completions"
    results = asyncio.run(benchmark(endpoint, api_key, args.requests, args.concurrency))
    successful = [item for item in results if item["status"] == "200"]
    measured = [item for item in successful if item["overhead_ms"] is not None]
    timing_names = sorted({
        name for item in measured for name in item["server_timing"]
    })
    print(json.dumps({
        "requested": len(results),
        "http_200": len(successful),
        "with_gateway_timing": len(measured),
        "status_counts": dict(Counter(item["status"] for item in results)),
        "errors": dict(Counter(
            item["error_body"] for item in results if item.get("error_body")
        )),
        "providers": dict(Counter(item["provider"] for item in measured)),
        "gateway_overhead_p50_ms": percentile(
            [item["overhead_ms"] for item in measured], 0.50
        ),
        "gateway_overhead_p95_ms": percentile(
            [item["overhead_ms"] for item in measured], 0.95
        ),
        "server_timing_ms": {
            name: {
                "p50": percentile(
                    [item["server_timing"][name] for item in measured if name in item["server_timing"]],
                    0.50,
                ),
                "p95": percentile(
                    [item["server_timing"][name] for item in measured if name in item["server_timing"]],
                    0.95,
                ),
            }
            for name in timing_names
        },
        "total_latency_p50_ms": percentile(
            [item["elapsed_ms"] for item in results], 0.50
        ),
        "total_latency_p95_ms": percentile(
            [item["elapsed_ms"] for item in results], 0.95
        ),
    }, sort_keys=True))


if __name__ == "__main__":
    main()
