"""Lightweight sliding-window rate limiter for public directory routes."""

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from app.core.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe per-client sliding-window rate limiter."""

    def __init__(self, limit_per_minute: int) -> None:
        self._limit = limit_per_minute
        self._window_seconds = 60.0
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self._limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please slow down and try again.",
                    headers={"Retry-After": "60"},
                )
            bucket.append(now)


_directory_limiter = SlidingWindowRateLimiter(settings.RATE_LIMIT_DIRECTORY_PER_MINUTE)


async def enforce_directory_rate_limit(request: Request) -> None:
    """Apply per-IP rate limiting on public unauthenticated directory endpoints."""

    limiter: SlidingWindowRateLimiter = getattr(
        request.app.state, "directory_rate_limiter", _directory_limiter
    )
    client_host = request.client.host if request.client else "unknown"
    limiter.check(client_host)
