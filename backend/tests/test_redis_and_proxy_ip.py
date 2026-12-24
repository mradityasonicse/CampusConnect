"""Tests for Upstash Redis REST client, L2 cache, and trusted proxy IP parsing."""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
from fastapi import HTTPException

from app.core.cache import AsyncTTLCache
from app.core.config import settings
from app.core.rate_limit import (
    SlidingWindowRateLimiter,
    enforce_directory_rate_limit,
    extract_client_ip,
)
from app.core.redis_rest import UpstashRedisRestClient


def _make_request(
    headers: dict[str, str] | None = None,
    host: str = "10.0.0.1",
    *,
    limiter: SlidingWindowRateLimiter | None = None,
    redis_client: UpstashRedisRestClient | None = None,
):
    state = SimpleNamespace()
    if limiter is not None:
        state.directory_rate_limiter = limiter
    if redis_client is not None:
        state.redis_client = redis_client
    return SimpleNamespace(
        headers={k.lower(): v for k, v in (headers or {}).items()},
        client=SimpleNamespace(host=host),
        app=SimpleNamespace(state=state),
    )


def test_extract_client_ip_trust_and_validation(monkeypatch) -> None:
    req = _make_request(
        {
            "cf-connecting-ip": "203.0.113.5",
            "x-real-ip": "198.51.100.7",
            "x-forwarded-for": "192.0.2.9, 10.0.0.2",
        },
        host="127.0.0.1",
    )
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", False)
    assert extract_client_ip(req) == "127.0.0.1"

    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    assert extract_client_ip(req) == "203.0.113.5"

    req_no_cf = _make_request(
        {"x-real-ip": "not-an-ip", "x-forwarded-for": "192.0.2.9, 10.0.0.2"},
        host="127.0.0.1",
    )
    assert extract_client_ip(req_no_cf) == "192.0.2.9"

    req_bad = _make_request({"x-forwarded-for": "garbage;drop"}, host="10.0.0.9")
    assert extract_client_ip(req_bad) == "10.0.0.9"


@pytest.mark.asyncio
async def test_upstash_redis_pipeline_and_soft_failure() -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        body = json.loads(request.content)
        if body[0][0] == "INCR":
            return httpx.Response(200, json=[{"result": 3}, {"result": 1}])
        if body[0][0] == "SET":
            return httpx.Response(200, json=[{"result": "OK"}])
        return httpx.Response(200, json=[{"result": json.dumps({"ok": True})}])

    client = UpstashRedisRestClient(transport=httpx.MockTransport(handler))
    with (
        patch.object(settings, "UPSTASH_REDIS_REST_URL", "https://redis.upstash.io"),
        patch.object(settings, "UPSTASH_REDIS_REST_TOKEN", "tok-123"),
    ):
        assert await client.incr_with_ttl("cc:rl:dir:1.2.3.4:1", 65) == 3
        assert await client.set_json("cc:pub:campuses", {"ok": True}, 60.0) is True
        assert await client.get_json("cc:pub:campuses") == (True, {"ok": True})
    await client.shutdown()

    assert str(captured[0].url) == "https://redis.upstash.io/pipeline"
    assert captured[0].headers["authorization"] == "Bearer tok-123"

    # Soft failure on HTTP 500 never raises.
    failing = UpstashRedisRestClient(
        transport=httpx.MockTransport(lambda _: httpx.Response(500, text="err"))
    )
    with (
        patch.object(settings, "UPSTASH_REDIS_REST_URL", "https://redis.upstash.io"),
        patch.object(settings, "UPSTASH_REDIS_REST_TOKEN", "tok-123"),
    ):
        assert await failing.incr_with_ttl("k", 60) is None
        assert await failing.get_json("k") == (False, None)
    await failing.shutdown()


@pytest.mark.asyncio
async def test_enforce_directory_rate_limit_redis_and_fallback() -> None:
    redis_over = UpstashRedisRestClient(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(200, json=[{"result": 11}, {"result": 0}])
        )
    )
    limiter = SlidingWindowRateLimiter(limit_per_minute=10, max_keys=100)
    req = _make_request(limiter=limiter, redis_client=redis_over)
    with (
        patch.object(settings, "UPSTASH_REDIS_REST_URL", "https://redis.upstash.io"),
        patch.object(settings, "UPSTASH_REDIS_REST_TOKEN", "tok-123"),
    ):
        with pytest.raises(HTTPException) as exc:
            await enforce_directory_rate_limit(req)
        assert exc.value.status_code == 429
    await redis_over.shutdown()

    # Fallback to local limiter when Redis is unavailable.
    redis_down = UpstashRedisRestClient(
        transport=httpx.MockTransport(lambda _: httpx.Response(503))
    )
    small_limiter = SlidingWindowRateLimiter(limit_per_minute=1, max_keys=10)
    req_fb = _make_request(limiter=small_limiter, redis_client=redis_down)
    with (
        patch.object(settings, "UPSTASH_REDIS_REST_URL", "https://redis.upstash.io"),
        patch.object(settings, "UPSTASH_REDIS_REST_TOKEN", "tok-123"),
    ):
        await enforce_directory_rate_limit(req_fb)
        with pytest.raises(HTTPException) as fb_exc:
            await enforce_directory_rate_limit(req_fb)
        assert fb_exc.value.status_code == 429
    await redis_down.shutdown()


@pytest.mark.asyncio
async def test_ttl_cache_l1_l2_singleflight() -> None:
    store: dict[str, str] = {"cc:pub:warm": json.dumps([{"slug": "risu"}])}
    loads = 0

    def handler(request: httpx.Request) -> httpx.Response:
        cmd = json.loads(request.content)[0]
        if cmd[0] == "GET":
            return httpx.Response(200, json=[{"result": store.get(cmd[1])}])
        if cmd[0] == "SET":
            store[cmd[1]] = cmd[2]
            return httpx.Response(200, json=[{"result": "OK"}])
        return httpx.Response(200, json=[{"result": None}])

    redis = UpstashRedisRestClient(transport=httpx.MockTransport(handler))
    cache = AsyncTTLCache(max_entries=16, namespace="cc:pub", redis_client=redis)

    async def loader():
        nonlocal loads
        loads += 1
        await asyncio.sleep(0.02)
        return {"fresh": True}

    with (
        patch.object(settings, "UPSTASH_REDIS_REST_URL", "https://redis.upstash.io"),
        patch.object(settings, "UPSTASH_REDIS_REST_TOKEN", "tok-123"),
    ):
        # L2 hit skips DB loader and populates L1.
        val = await cache.get_or_load("warm", 30.0, loader)
        assert val == [{"slug": "risu"}]
        assert loads == 0

        # Concurrent miss coalesces into 1 loader call and writes L2.
        res1, res2 = await asyncio.gather(
            cache.get_or_load("cold", 30.0, loader),
            cache.get_or_load("cold", 30.0, loader),
        )
        assert res1 == res2 == {"fresh": True}
        assert loads == 1
        assert json.loads(store["cc:pub:cold"]) == {"fresh": True}

    stats = cache.stats()
    assert stats["l2_hits"] == 1
    assert stats["l2_misses"] == 1
    await redis.shutdown()
