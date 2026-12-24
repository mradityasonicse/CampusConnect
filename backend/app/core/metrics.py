"""Lightweight bounded in-process HTTP request telemetry (zero external deps)."""

import re
import time
from threading import Lock

_UUID_RE = re.compile(
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)
_MAX_TRACKED_ROUTES = 120


def _normalize_path(path: str) -> str:
    return _UUID_RE.sub("{id}", path)


class RequestMetricsTracker:
    """Thread-safe bounded per-endpoint latency and error counter."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._started_at = time.monotonic()
        self._buckets: dict[tuple[str, str], list[float]] = {}

    def record(self, method: str, path: str, status_code: int, duration_ms: float) -> None:
        if not path.startswith("/api/v1"):
            return
        key = (method.upper(), _normalize_path(path))
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                if len(self._buckets) >= _MAX_TRACKED_ROUTES:
                    return
                bucket = [0.0, 0.0, 0.0]  # calls, errors, total_ms
                self._buckets[key] = bucket
            bucket[0] += 1.0
            if status_code >= 400:
                bucket[1] += 1.0
            bucket[2] += max(0.0, duration_ms)

    def snapshot(self) -> dict[str, object]:
        with self._lock:
            endpoints: list[dict[str, object]] = []
            total_calls = 0
            total_errors = 0
            for (method, endpoint), (calls, errors, total_ms) in self._buckets.items():
                count = int(calls)
                errs = int(errors)
                total_calls += count
                total_errors += errs
                endpoints.append(
                    {
                        "endpoint": endpoint,
                        "method": method if method in {"GET", "POST", "PUT", "PATCH", "DELETE"} else "GET",
                        "calls_24h": count,
                        "avg_ms": round(total_ms / count, 2) if count else 0.0,
                        "error_pct": round((errs / count) * 100.0, 2) if count else 0.0,
                    }
                )
            endpoints.sort(key=lambda item: int(item["calls_24h"]), reverse=True)
            uptime_seconds = max(1.0, time.monotonic() - self._started_at)
            return {
                "uptime_seconds": round(uptime_seconds, 1),
                "total_calls": total_calls,
                "total_errors": total_errors,
                "error_rate_pct": round((total_errors / total_calls) * 100.0, 2) if total_calls else 0.0,
                "endpoints": endpoints[:25],
            }


request_metrics = RequestMetricsTracker()
