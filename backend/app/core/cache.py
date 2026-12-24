"""Bounded async singleflight TTL cache for hot public read endpoints."""

import asyncio
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from typing import Any


class AsyncTTLCache:
    """In-process LRU + TTL cache with singleflight request coalescing.

    When many concurrent students request the same uncached key (e.g. campus
    catalog, directory search, or weekly timetable), only one loader coroutine
    hits PostgreSQL while concurrent waiters share the in-flight result.
    """

    def __init__(self, max_entries: int = 2048) -> None:
        self._max_entries = max(1, max_entries)
        self._entries: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._inflight: dict[str, asyncio.Task[Any]] = {}
        self._hits = 0
        self._misses = 0

    def _evict_expired_and_overflow(self, now: float) -> None:
        expired_keys = [k for k, (exp, _) in self._entries.items() if exp <= now]
        for key in expired_keys:
            self._entries.pop(key, None)
        while len(self._entries) > self._max_entries:
            self._entries.popitem(last=False)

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
                    value = await loader()
                    store_now = time.monotonic()
                    self._entries[key] = (store_now + ttl_seconds, value)
                    self._entries.move_to_end(key)
                    if len(self._entries) > self._max_entries:
                        self._evict_expired_and_overflow(store_now)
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
            "max_entries": self._max_entries,
        }
