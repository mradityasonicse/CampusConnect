"""Bounded async singleflight L1 memory + optional L2 Upstash Redis TTL cache."""

import asyncio
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi.encoders import jsonable_encoder

from app.core.redis_rest import UpstashRedisRestClient, default_redis_client


class AsyncTTLCache:
    """In-process LRU + TTL cache with singleflight coalescing and optional L2 Redis.

    Checks fast L1 RAM first (0ms, conserves Upstash free-tier commands), then
    L2 Redis on miss so cold serverless instances share hot public reads.
    """

    def __init__(
        self,
        max_entries: int = 2048,
        *,
        namespace: str = "cc:pub",
        redis_client: UpstashRedisRestClient | None = None,
    ) -> None:
        self._max_entries = max(1, max_entries)
        self._namespace = namespace
        self._redis = redis_client if redis_client is not None else default_redis_client
        self._entries: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._inflight: dict[str, asyncio.Task[Any]] = {}
        self._hits = 0
        self._misses = 0
        self._l2_hits = 0
        self._l2_misses = 0

    def _evict_expired_and_overflow(self, now: float) -> None:
        expired_keys = [k for k, (exp, _) in self._entries.items() if exp <= now]
        for key in expired_keys:
            self._entries.pop(key, None)
        while len(self._entries) > self._max_entries:
            self._entries.popitem(last=False)

    def _store_l1(self, key: str, value: Any, ttl_seconds: float) -> None:
        store_now = time.monotonic()
        self._entries[key] = (store_now + ttl_seconds, value)
        self._entries.move_to_end(key)
        if len(self._entries) > self._max_entries:
            self._evict_expired_and_overflow(store_now)

    async def get_or_load(
        self,
        key: str,
        ttl_seconds: float,
        loader: Callable[[], Awaitable[Any]],
    ) -> Any:
        if ttl_seconds <= 0:
            return await loader()

        now = time.monotonic()
        cached = self._entries.get(key)
        if cached is not None:
            expires_at, value = cached
            if expires_at > now:
                self._entries.move_to_end(key)
                self._hits += 1
                return value
            self._entries.pop(key, None)

        task = self._inflight.get(key)
        if task is None:
            self._misses += 1

            async def _run_and_store() -> Any:
                try:
                    redis_key = f"{self._namespace}:{key}"
                    if self._redis.is_configured():
                        hit, l2_val = await self._redis.get_json(redis_key)
                        if hit:
                            self._l2_hits += 1
                            self._store_l1(key, l2_val, ttl_seconds)
                            return l2_val
                        self._l2_misses += 1

                    value = await loader()
                    self._store_l1(key, value, ttl_seconds)
                    if self._redis.is_configured():
                        await self._redis.set_json(
                            redis_key, jsonable_encoder(value), ttl_seconds
                        )
                    return value
                finally:
                    self._inflight.pop(key, None)

            task = asyncio.create_task(_run_and_store())
            self._inflight[key] = task

        return await asyncio.shield(task)

    def clear(self) -> None:
        self._entries.clear()

    def stats(self) -> dict[str, int]:
        return {
            "entries": len(self._entries),
            "inflight": len(self._inflight),
            "hits": self._hits,
            "misses": self._misses,
            "l2_hits": self._l2_hits,
            "l2_misses": self._l2_misses,
            "max_entries": self._max_entries,
        }
