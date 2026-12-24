"""Tests for zero-SDK redacted Sentry/webhook error reporting."""

import json
from unittest.mock import patch

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.error_reporting import ErrorReporter, parse_sentry_dsn
from app.middleware.exception_handlers import register_exception_handlers


def test_parse_sentry_dsn() -> None:
    assert parse_sentry_dsn(None) is None
    assert parse_sentry_dsn("not-a-dsn") is None
    assert parse_sentry_dsn("https://o123.ingest.sentry.io/456") is None
    assert parse_sentry_dsn("https://pub123@o123.ingest.sentry.io/45678") == (
        "https://o123.ingest.sentry.io/api/45678/envelope/",
        "pub123",
    )


@pytest.mark.asyncio
async def test_error_reporter_redacts_message_and_deduplicates() -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json={"ok": True})

    reporter = ErrorReporter(transport=httpx.MockTransport(handler))
    secret_exc = RuntimeError("postgresql://admin:SUPER_SECRET_PASSWORD@db/prod")

    with (
        patch.object(settings, "SENTRY_DSN", "https://pub123@sentry.example.com/42"),
        patch.object(settings, "ALERT_WEBHOOK_URL", "https://hooks.example.com/alert"),
    ):
        await reporter.capture_exception(
            secret_exc,
            method="GET",
            path="/api/v1/teachers/11111111-1111-1111-1111-111111111111?token=abc",
            request_id="req-99",
        )
        # Duplicate within 60s should be suppressed.
        await reporter.capture_exception(
            secret_exc,
            method="GET",
            path="/api/v1/teachers/22222222-2222-2222-2222-222222222222?token=xyz",
            request_id="req-100",
        )

    assert len(captured) == 2  # 1 Sentry envelope + 1 webhook
    sentry_body = captured[0].content.decode("utf-8")
    assert "SUPER_SECRET_PASSWORD" not in sentry_body
    assert "token=abc" not in sentry_body
    assert "/api/v1/teachers/{id}" in sentry_body
    assert "message redacted" in sentry_body

    webhook_json = json.loads(captured[1].content)
    assert "SUPER_SECRET_PASSWORD" not in webhook_json["text"]
    assert "/api/v1/teachers/{id}" in webhook_json["text"]


def test_unexpected_exception_handler_survives_reporter_failure() -> None:
    test_app = FastAPI()
    register_exception_handlers(test_app)

    class _BoomReporter:
        async def capture_exception(self, exc, *, method, path, request_id=None) -> None:
            raise RuntimeError("alert downstream failed")

    test_app.state.error_reporter = _BoomReporter()

    @test_app.get("/boom")
    async def boom() -> None:
        raise ValueError("sensitive detail")

    res = TestClient(test_app, raise_server_exceptions=False).get("/boom")
    assert res.status_code == 500
    assert res.json()["error_code"] == "INTERNAL_SERVER_ERROR"
    assert "sensitive detail" not in res.text
