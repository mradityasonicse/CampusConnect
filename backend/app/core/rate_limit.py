"""Memory-bounded + optional Upstash Redis distributed rate limiter."""

import ipaddress
import time
from collections import OrderedDict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from app.core.config import settings
from app.core.redis_rest import UpstashRedisRestClient, default_redis_client


def _parse_valid_ip(raw: str | None) -> str | None:
    if not raw:
        return None
    candidate = raw.strip()
    if not candidate:
        return None
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def extract_client_ip(request: Request) -> str:
    """Resolve client IP safely without trusting spoofable headers by default."""
    if settings.TRUST_PROXY_HEADERS:
        cf_ip = _parse_valid_ip(request.headers.get("cf-connecting-ip"))
        if cf_ip:
            return cf_ip
        real_ip = _parse_valid_ip(request.headers.get("x-real-ip"))
        if real_ip:
            return real_ip
        xff = request.headers.get("x-forwarded-for")
        if xff:
            first_hop = _parse_valid_ip(xff.split(",")[0])
            if first_hop:
                return first_hop
    return request.client.host if request.client else "unknown"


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

    @property
    def limit(self) -> int:
        return self._limit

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
    """Apply distributed (Upstash Redis) or local fallback IP rate limiting."""

    limiter: SlidingWindowRateLimiter = getattr(
        request.app.state, "directory_rate_limiter", _directory_limiter
    )
    redis_client: UpstashRedisRestClient = getattr(
        request.app.state, "redis_client", default_redis_client
    )
    client_host = extract_client_ip(request)

    if redis_client.is_configured():
        minute_bucket = int(time.time() // 60)
        count = await redis_client.incr_with_ttl(
            f"cc:rl:dir:{client_host}:{minute_bucket}", window_seconds=65
        )
        if count is not None:
            if count > limiter.limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please slow down and try again.",
                    headers={"Retry-After": "60"},
                )
            return

    limiter.check(client_host)
