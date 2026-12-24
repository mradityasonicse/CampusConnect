"""Unit and contract tests for the free-tier email outbox worker."""

import json
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services.email_service import EmailSendResult, EmailService

_MIGRATION_PATH = (
    Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261224000200_campusconnect_email_outbox_worker.sql"
)


class _FakeResult:
    def __init__(self, rows: list[dict[str, object]]) -> None:
        self._rows = rows

    async def fetchall(self) -> list[dict[str, object]]:
        return self._rows

    async def fetchone(self) -> dict[str, object] | None:
        return self._rows[0] if self._rows else None


class _FakeConn:
    def __init__(self, claims: list[dict[str, object]], outcomes: dict[str, str]) -> None:
        self._claims = claims
        self._outcomes = outcomes
        self.executed: list[tuple[str, tuple[object, ...] | None]] = []

    async def execute(
        self, sql: str, params: tuple[object, ...] | None = None
    ) -> _FakeResult:
        self.executed.append((sql, params))
        if "claim_email_notifications" in sql:
            return _FakeResult(self._claims)
        if "complete_email_notification" in sql and params:
            notif_id = str(params[0])
            return _FakeResult([{"status": self._outcomes[notif_id]}])
        return _FakeResult([])


class _FakeDb:
    def __init__(self, claims: list[dict[str, object]], outcomes: dict[str, str]) -> None:
        self.tx_count = 0
        self.conns: list[_FakeConn] = []
        self._claims = claims
        self._outcomes = outcomes

    @asynccontextmanager
    async def runtime_transaction(self, actor_id):
        assert actor_id is None
        self.tx_count += 1
        conn = _FakeConn(self._claims, self._outcomes)
        self.conns.append(conn)
        yield conn


@pytest.mark.asyncio
async def test_email_service_resend_payload_and_escaping() -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json={"id": "re_12345"})

    service = EmailService(transport=httpx.MockTransport(handler))
    with (
        patch.object(settings, "EMAIL_PROVIDER", "resend"),
        patch.object(settings, "EMAIL_API_KEY", "re_test_key"),
        patch.object(settings, "EMAIL_FROM_ADDRESS", "no-reply@campus.edu"),
        patch.object(settings, "EMAIL_FROM_NAME", "CampusConnect"),
    ):
        res = await service.send(
            to_email="teacher@campus.edu",
            subject="Approved <script>alert(1)</script>",
            body_text="Line 1\n<b>Unsafe</b>",
            idempotency_key="idem-key-1",
        )

    assert res == EmailSendResult(success=True, provider_message_id="re_12345")
    assert len(captured) == 1
    req = captured[0]
    assert str(req.url) == "https://api.resend.com/emails"
    assert req.headers["authorization"] == "Bearer re_test_key"
    assert req.headers["idempotency-key"] == "idem-key-1"
    body = json.loads(req.content)
    assert body["from"] == "CampusConnect <no-reply@campus.edu>"
    assert body["to"] == ["teacher@campus.edu"]
    assert "<script>" not in body["html"]
    assert "&lt;script&gt;" in body["html"]
    assert "&lt;b&gt;Unsafe&lt;/b&gt;" in body["html"]


@pytest.mark.asyncio
async def test_email_service_brevo_payload_and_error() -> None:
    def ok_handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://api.brevo.com/v3/smtp/email"
        assert request.headers["api-key"] == "xkeysib-test"
        return httpx.Response(201, json={"messageId": "<msg-99@brevo>"})

    service = EmailService(transport=httpx.MockTransport(ok_handler))
    with (
        patch.object(settings, "EMAIL_PROVIDER", "brevo"),
        patch.object(settings, "EMAIL_API_KEY", "xkeysib-test"),
        patch.object(settings, "EMAIL_FROM_ADDRESS", "no-reply@campus.edu"),
    ):
        ok_res = await service.send(
            to_email="admin@campus.edu",
            subject="Notice",
            body_text="Hello",
        )
    assert ok_res == EmailSendResult(success=True, provider_message_id="<msg-99@brevo>")

    def err_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    err_service = EmailService(transport=httpx.MockTransport(err_handler))
    with (
        patch.object(settings, "EMAIL_PROVIDER", "brevo"),
        patch.object(settings, "EMAIL_API_KEY", "xkeysib-test"),
    ):
        err_res = await err_service.send(
            to_email="admin@campus.edu",
            subject="Notice",
            body_text="Hello",
        )
    assert err_res.success is False
    assert err_res.error == "brevo_http_429"


def test_dispatch_endpoint_auth_guards(monkeypatch) -> None:
    client = TestClient(app)

    monkeypatch.setattr(settings, "INTERNAL_WORKER_SECRET", None)
    assert client.post("/api/v1/internal/notifications/dispatch").status_code == 503

    monkeypatch.setattr(settings, "INTERNAL_WORKER_SECRET", "super-secret-value")
    assert client.post("/api/v1/internal/notifications/dispatch").status_code == 401
    assert (
        client.post(
            "/api/v1/internal/notifications/dispatch",
            headers={"X-Worker-Secret": "wrong-secret"},
        ).status_code
        == 401
    )


def test_dispatch_endpoint_two_phase_tx_and_counts(monkeypatch) -> None:
    id_sent = uuid4()
    id_retry = uuid4()
    id_fail = uuid4()
    id_no_email = uuid4()
    claims = [
        {
            "id": id_sent,
            "recipient_email": "ok@campus.edu",
            "subject": "Welcome",
            "body_preview": "Approved",
            "idempotency_key": uuid4(),
            "attempt_count": 1,
            "max_attempts": 5,
        },
        {
            "id": id_retry,
            "recipient_email": "retry@campus.edu",
            "subject": "Retry",
            "body_preview": "Try again",
            "idempotency_key": uuid4(),
            "attempt_count": 1,
            "max_attempts": 5,
        },
        {
            "id": id_fail,
            "recipient_email": "fail@campus.edu",
            "subject": "Fail",
            "body_preview": "Final try",
            "idempotency_key": uuid4(),
            "attempt_count": 5,
            "max_attempts": 5,
        },
        {
            "id": id_no_email,
            "recipient_email": None,
            "subject": "Missing",
            "body_preview": "No email",
            "idempotency_key": uuid4(),
            "attempt_count": 1,
            "max_attempts": 5,
        },
    ]
    fake_db = _FakeDb(
        claims,
        {
            str(id_sent): "sent",
            str(id_retry): "queued",
            str(id_fail): "failed",
            str(id_no_email): "failed",
        },
    )

    class _StubEmailService:
        def is_configured(self) -> bool:
            return True

        async def send(self, *, to_email: str, subject: str, body_text: str, idempotency_key: str | None = None):
            if to_email == "ok@campus.edu":
                return EmailSendResult(success=True, provider_message_id="msg-1")
            return EmailSendResult(success=False, error="resend_http_500")

    monkeypatch.setattr(settings, "INTERNAL_WORKER_SECRET", "worker-secret-123")
    app.state.db_manager = fake_db
    app.state.email_service = _StubEmailService()
    try:
        res = TestClient(app).post(
            "/api/v1/internal/notifications/dispatch?batch_size=10",
            headers={"X-Worker-Secret": "worker-secret-123"},
        )
        assert res.status_code == 200
        assert res.json() == {
            "claimed": 4,
            "sent": 1,
            "retried": 1,
            "failed": 2,
            "skipped_no_email": 1,
        }
        # Must use two short transactions (claim, then complete), never holding
        # DB locks open across external HTTP calls.
        assert fake_db.tx_count == 2
        assert any("app.worker_authorized" in sql for sql, _ in fake_db.conns[0].executed)
        assert any("app.worker_authorized" in sql for sql, _ in fake_db.conns[1].executed)
    finally:
        for attr in ("db_manager", "email_service"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_email_outbox_migration_security_contract() -> None:
    sql = _MIGRATION_PATH.read_text(encoding="utf-8")
    assert "SECURITY DEFINER" in sql
    assert "SET search_path = ''" in sql
    assert "FOR UPDATE SKIP LOCKED" in sql
    assert "app.worker_authorized" in sql
    assert "REVOKE ALL ON FUNCTION campus_private.claim_email_notifications" in sql
    assert "GRANT EXECUTE ON FUNCTION campus_private.claim_email_notifications" in sql
    assert "TO campusconnect_runtime;" in sql
