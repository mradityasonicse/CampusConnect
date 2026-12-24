"""Zero-install concurrent HTTP benchmark for CampusConnect (uses httpx already installed)."""

import argparse
import asyncio
import math
import time
from collections import Counter

import httpx


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, math.ceil((p / 100.0) * len(ordered)) - 1))
    return ordered[idx]


async def run_benchmark(base_url: str, concurrency: int, total_requests: int) -> None:
    base = base_url.rstrip("/")
    paths = [
        "/campuses",
        "/catalog/taxonomy",
        "/teachers?page=1&page_size=20",
        "/timetables/overview",
        "/health/ready",
    ]
    latencies_ms: list[float] = []
    statuses: Counter[str] = Counter()
    sem = asyncio.Semaphore(concurrency)
    started = time.perf_counter()

    async with httpx.AsyncClient(
        timeout=httpx.Timeout(connect=5.0, read=15.0, write=5.0, pool=5.0),
        limits=httpx.Limits(max_connections=concurrency * 2, max_keepalive_connections=concurrency),
    ) as client:
        async def hit(i: int) -> None:
            path = paths[i % len(paths)]
            async with sem:
                t0 = time.perf_counter()
                try:
                    res = await client.get(f"{base}{path}")
                    statuses[str(res.status_code)] += 1
                except httpx.HTTPError as exc:
                    statuses[type(exc).__name__] += 1
                finally:
                    latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        await asyncio.gather(*(hit(i) for i in range(total_requests)))

    elapsed = max(0.001, time.perf_counter() - started)
    rps = total_requests / elapsed
    errors = sum(v for k, v in statuses.items() if k not in {"200", "201", "204"})
    print(f"Base URL:    {base}")
    print(f"Requests:    {total_requests} (concurrency={concurrency})")
    print(f"Duration:    {elapsed:.2f}s ({rps:.1f} req/s)")
    print(f"Statuses:    {dict(statuses)}")
    print(f"Error rate:  {(errors / total_requests) * 100:.2f}%")
    print(
        f"Latency ms:  p50={percentile(latencies_ms, 50):.1f} "
        f"p95={percentile(latencies_ms, 95):.1f} "
        f"p99={percentile(latencies_ms, 99):.1f} "
        f"max={max(latencies_ms, default=0.0):.1f}"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000/api/v1")
    parser.add_argument("--concurrency", type=int, default=10)
    parser.add_argument("--requests", type=int, default=25)
    args = parser.parse_args()
    asyncio.run(run_benchmark(args.base_url, args.concurrency, args.requests))


if __name__ == "__main__":
    main()
