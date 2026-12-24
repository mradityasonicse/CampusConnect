"""Tests for bounded DB pooling, auth caching/fail-closed checks, singleflight cache, and rate limits."""

import asyncio
import time
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.cache import AsyncTTLCache
from app.core.db import _BoundedPgPool
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import SupabaseTokenVerifier
from app.main import app


def test_async_ttl_cache_coalesces_concurrent_requests_singleflight() -> None:
    cache = AsyncTTLCache(max_entries=10)
    calls = 0

    async def loader() -> dict[str, int]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.03)
        return {"count": calls}

    async def run() -> list[dict[str, int]]:
        return await asyncio.gather(
            *(cache.get_or_load("hot-key", 10.0, loader) for _ in range(100))
        )

    results = asyncio.run(run())
    assert calls == 1
    assert len(results) == 100
    assert all(r == {"count": 1} for r in results)
    assert cache.stats()["misses"] == 1


def test_async_ttl_cache_bounds_entries_and_does_not_cache_errors() -> None:
    cache = AsyncTTLCache(max_entries=2)

    async def run() -> None:
        for i in range(5):
            await cache.get_or_load(f"k{i}", 60.0, lambda i=i: asyncio.sleep(0, result=i))
        assert cache.stats()["entries"] == 2

        with pytest.raises(RuntimeError, match="boom"):
            async def fail() -> int:
                raise RuntimeError("boom")

            await cache.get_or_load("err-key", 60.0, fail)
        assert await cache.get_or_load("err-key", 60.0, lambda: asyncio.sleep(0, result=42)) == 42

    asyncio.run(run())


def test_rate_limiter_bounds_keys_and_enforces_limit() -> None:
    limiter = SlidingWindowRateLimiter(limit_per_minute=2, max_keys=5)
    for i in range(20):
        limiter.check(f"ip-{i}")
    assert limiter.key_count() <= 5

    limiter.check("hot-ip")
    limiter.check("hot-ip")
    with pytest.raises(HTTPException) as exc:
        limiter.check("hot-ip")
    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "60"


def test_bounded_pg_pool_enforces_max_size_and_releases_on_broken() -> None:
    created = 0

    class FakeConn:
        def __init__(self) -> None:
            self.closed = False

        def close(self) -> None:
            self.closed = True

    def fake_connect(_dsn: str) -> FakeConn:
        nonlocal created
        created += 1
        return FakeConn()

    with patch("app.core.db._connect_pg8000", side_effect=fake_connect):
        pool = _BoundedPgPool("test", "postgresql://u:p@localhost/db", min_size=1, max_size=2, acquire_timeout=0.05)
        pool.warm()
        c1 = pool.acquire()
        c2 = pool.acquire()
        assert created == 2
        with pytest.raises(HTTPException) as exc:
            pool.acquire()
        assert exc.value.status_code == 503
        assert exc.value.headers["Retry-After"] == "1"

        pool.release(c1, broken=True)
        assert c1.closed is True
        c3 = pool.acquire()
        assert pool.stats()["in_use"] == 2
        pool.release(c2)
        pool.release(c3)
        assert pool.stats()["in_use"] == 0
        pool.close_all()


def test_token_verifier_caches_by_hash_and_fails_closed_on_auth_errors() -> None:
    verifier = SupabaseTokenVerifier()
    raw_token = "fake.jwt.token"
    payload = {"email": "owner@example.com", "exp": time.time() + 120}
    calls = 0

    class FakeResp:
        def __init__(self, status_code: int, body: dict[str, object] | None = None) -> None:
            self.status_code = status_code
            self._body = body or {}

        def json(self) -> dict[str, object]:
            return self._body

    responses: list[FakeResp] = [
        FakeResp(200, {"email": "owner@example.com", "email_confirmed_at": "2026-12-24T00:00:00+00:00"}),
        FakeResp(401),
        FakeResp(429),
        FakeResp(500),
    ]

    class FakeClient:
        is_closed = False

        async def get(self, url: str, headers: dict[str, str]) -> FakeResp:
            nonlocal calls
            idx = min(calls, len(responses) - 1)
            calls += 1
            return responses[idx]

        async def aclose(self) -> None:
            self.is_closed = True

    fake_settings = SimpleNamespace(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_ANON_KEY="anon",
        AUTH_USER_CACHE_TTL_SECONDS=30,
        AUTH_USER_CACHE_MAX_ENTRIES=100,
    )

    async def run() -> None:
        with (
            patch("app.core.security.settings", fake_settings),
            patch.object(verifier, "_get_http_client", return_value=FakeClient()),
        ):
            first = await verifier._fetch_auth_verification(raw_token, payload)
            second = await verifier._fetch_auth_verification(raw_token, payload)
            assert first[0] is True
            assert second == first
            assert calls == 1
            # Never store raw JWT strings as cache keys.
            assert raw_token not in verifier._auth_cache

            # Bypass cache with a different token to test fail-closed status codes.
            with pytest.raises(HTTPException) as e401:
                await verifier._fetch_auth_verification("revoked.jwt", payload)
            assert e401.value.status_code == 401

            with pytest.raises(HTTPException) as e429:
                await verifier._fetch_auth_verification("ratelimited.jwt", payload)
            assert e429.value.status_code == 503
            assert e429.value.headers["Retry-After"] == "2"

            with pytest.raises(HTTPException) as e500:
                await verifier._fetch_auth_verification("upstreamerr.jwt", payload)
            assert e500.value.status_code == 503

        await verifier.shutdown()

    asyncio.run(run())


def test_private_me_endpoint_sets_no_store_header() -> None:
    res = TestClient(app).get("/api/v1/me")
    assert res.status_code == 401
    assert "no-store" in (res.headers.get("cache-control") or "")


def test_owner_console_endpoints_require_auth() -> None:
    client = TestClient(app)
    for method, path in (
        ("GET", "/api/v1/owner/console"),
        ("POST", "/api/v1/owner/system-changes/11111111-1111-1111-1111-111111111111/decision"),
        ("PATCH", "/api/v1/owner/settings"),
    ):
        res = client.request(method, path)
        assert res.status_code == 401
        assert "no-store" in (res.headers.get("cache-control") or "")


def test_request_metrics_normalizes_uuids_and_computes_avg() -> None:
    from app.core.metrics import RequestMetricsTracker

    tracker = RequestMetricsTracker()
    tracker.record("GET", "/api/v1/teachers/11111111-1111-1111-1111-111111111111", 200, 10.0)
    tracker.record("GET", "/api/v1/teachers/22222222-2222-2222-2222-222222222222", 500, 30.0)
    snap = tracker.snapshot()
    assert snap["total_calls"] == 2
    assert snap["total_errors"] == 1
    assert snap["endpoints"][0]["endpoint"] == "/api/v1/teachers/{id}"
    assert snap["endpoints"][0]["avg_ms"] == 20.0
    assert snap["endpoints"][0]["error_pct"] == 50.0


@pytest.mark.parametrize(
    ("amr", "expected_mfa", "expected_email_otp"),
    [
        ([{"method": "password"}], False, False),
        ([{"method": "otp"}], False, True),
        ([{"method": "totp"}], True, False),
        ([{"method": "webauthn"}], True, False),
    ],
)
def test_token_verifier_separates_strong_mfa_from_email_otp(
    amr: list[dict[str, str]], expected_mfa: bool, expected_email_otp: bool
) -> None:
    from uuid import uuid4

    verifier = SupabaseTokenVerifier()
    fake_settings = SimpleNamespace(
        SUPABASE_JWKS_URL="https://example.supabase.co/auth/v1/.well-known/jwks.json",
        SUPABASE_JWT_ISSUER="https://example.supabase.co/auth/v1",
        SUPABASE_URL=None,
        SUPABASE_ANON_KEY=None,
    )
    payload = {
        "sub": str(uuid4()),
        "email": "owner@example.com",
        "email_verified": True,
        "aal": "aal1",
        "amr": amr,
    }

    async def run() -> None:
        with (
            patch("app.core.security.settings", fake_settings),
            patch.object(verifier, "_decode_jwt_sync", return_value=payload),
        ):
            actor = await verifier.verify("dummy.jwt")
            assert actor.mfa_verified is expected_mfa
            assert actor.email_otp_verified is expected_email_otp

    asyncio.run(run())


def test_production_defaults_require_privileged_mfa_true() -> None:
    from app.core.config import Settings

    cfg = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DEBUG=False,
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_DATABASE_URL="postgresql://user:pass@localhost:5432/postgres",
    )
    assert cfg.REQUIRE_PRIVILEGED_MFA is True

    override = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DEBUG=False,
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_DATABASE_URL="postgresql://user:pass@localhost:5432/postgres",
        REQUIRE_PRIVILEGED_MFA=False,
    )
    assert override.REQUIRE_PRIVILEGED_MFA is False
