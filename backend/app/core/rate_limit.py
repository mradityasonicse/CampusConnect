"""Memory-bounded sliding-window rate limiter for public directory routes."""

import time
from collections import OrderedDict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from app.core.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe, memory-bounded per-client sliding-window rate limiter."""

    def __init__(
        self,
        limit_per_minute: int,
        *,
        max_keys: int | None = None,
    ) -> None:
        self._limit = limit_per_minute
        self._window_seconds = 60.0
        self._max_keys = max_keys if max_keys is not None else settings.RATE_LIMIT_MAX_KEYS
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()
        self._last_sweep = time.monotonic()

    def _sweep_expired(self, cutoff: float, now: float) -> None:
        stale_keys = [
            key
            for key, bucket in self._hits.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for key in stale_keys:
            self._hits.pop(key, None)
        self._last_sweep = now

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            # Periodic cleanup prevents unbounded memory growth over long uptimes.
            if now - self._last_sweep >= 60.0 or len(self._hits) > self._max_keys:
                self._sweep_expired(cutoff, now)

            bucket = self._hits.get(key)
            if bucket is None:
                while len(self._hits) >= self._max_keys:
                    self._hits.popitem(last=False)
                bucket = deque()
                self._hits[key] = bucket
            else:
                self._hits.move_to_end(key)

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self._limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please slow down and try again.",
                    headers={"Retry-After": "60"},
                )
            bucket.append(now)

    def key_count(self) -> int:
        with self._lock:
            return len(self._hits)


_directory_limiter = SlidingWindowRateLimiter(
    settings.RATE_LIMIT_DIRECTORY_PER_MINUTE,
    max_keys=settings.RATE_LIMIT_MAX_KEYS,
)


async def enforce_directory_rate_limit(request: Request) -> None:
    """Apply per-IP rate limiting on public unauthenticated directory endpoints."""

    limiter: SlidingWindowRateLimiter = getattr(
        request.app.state, "directory_rate_limiter", _directory_limiter
    )
    client_host = request.client.host if request.client else "unknown"
    limiter.check(client_host)
