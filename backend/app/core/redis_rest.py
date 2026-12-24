"""Zero-SDK async Upstash Redis REST client for serverless shared state."""

import json
import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger("campusconnect.redis")


class UpstashRedisRestClient:
    """Pooled HTTP/REST client for Upstash Redis free tier.

    Uses atomic `/pipeline` requests (1 HTTP round-trip per operation) and
    fails softly on network errors so a cache/Redis blip never takes down the
    public campus directory.
    """

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    def is_configured(self) -> bool:
        return bool(
            settings.UPSTASH_REDIS_REST_URL and settings.UPSTASH_REDIS_REST_TOKEN
        )

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(connect=1.5, read=2.0, write=2.0, pool=1.5),
                limits=httpx.Limits(
                    max_connections=32,
                    max_keepalive_connections=10,
                    keepalive_expiry=30.0,
                ),
                transport=self._transport,
            )
        return self._client

    async def shutdown(self) -> None:
        if self._client is not None and not self._client.is_closed:
            await self._client.aclose()
        self._client = None

    async def pipeline(self, commands: list[list[Any]]) -> list[dict[str, Any]] | None:
        if not self.is_configured():
            return None
        url = f"{settings.UPSTASH_REDIS_REST_URL.rstrip('/')}/pipeline"  # type: ignore[union-attr]
        headers = {
            "Authorization": f"Bearer {settings.UPSTASH_REDIS_REST_TOKEN}",
            "Content-Type": "application/json",
        }
        try:
            res = await self._get_client().post(url, headers=headers, json=commands)
            if res.status_code != 200:
                logger.warning("Upstash Redis pipeline returned HTTP %d", res.status_code)
                return None
            payload = res.json()
            return payload if isinstance(payload, list) else None
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Upstash Redis unavailable (%s); falling back locally.", type(exc).__name__)
            return None

    async def incr_with_ttl(self, key: str, window_seconds: int) -> int | None:
        """Atomically increment a fixed-window counter and set TTL once."""
        results = await self.pipeline(
            [
                ["INCR", key],
                ["EXPIRE", key, int(max(1, window_seconds)), "NX"],
            ]
        )
        if not results or "result" not in results[0]:
            return None
        raw = results[0]["result"]
        if isinstance(raw, int):
            return raw
        return None

    async def get_json(self, key: str) -> tuple[bool, Any]:
        """Return ``(hit, value)`` from Redis L2 cache."""
        results = await self.pipeline([["GET", key]])
        if not results or "result" not in results[0]:
            return False, None
        raw = results[0]["result"]
        if not isinstance(raw, str):
            return False, None
        try:
            return True, json.loads(raw)
        except ValueError:
            return False, None

    async def set_json(self, key: str, value: Any, ttl_seconds: float) -> bool:
        """Persist a JSON-encoded entry in Redis with integer second TTL."""
        ttl_int = max(1, int(round(ttl_seconds)))
        try:
            serialized = json.dumps(value, separators=(",", ":"))
        except (TypeError, ValueError):
            return False
        results = await self.pipeline([["SET", key, serialized, "EX", ttl_int]])
        return bool(results and results[0].get("result") == "OK")


default_redis_client = UpstashRedisRestClient()
