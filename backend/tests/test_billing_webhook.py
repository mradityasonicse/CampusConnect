"""Tests for HMAC-verified Razorpay webhook ledger and migration security."""

import hashlib
import hmac
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

_MIGRATION = (
    Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261224000500_campusconnect_billing_events.sql"
)


class _FakeResult:
    def __init__(self, outcome: str) -> None:
        self._outcome = outcome

    async def fetchone(self) -> dict[str, object]:
        return {"outcome": self._outcome}


class _FakeConn:
    def __init__(self, seen_ids: set[str]) -> None:
        self._seen = seen_ids
        self.calls: list[tuple[str, tuple[object, ...] | None]] = []

    async def execute(self, sql: str, params=None) -> _FakeResult:
        self.calls.append((sql, params))
        if "apply_razorpay_billing_event" in sql and params:
            event_id = str(params[0])
            if event_id in self._seen:
                return _FakeResult("duplicate")
            self._seen.add(event_id)
            return _FakeResult("processed")
        return _FakeResult("ok")


class _FakeDb:
    def __init__(self) -> None:
        self.seen_ids: set[str] = set()
        self.conns: list[_FakeConn] = []

    @asynccontextmanager
    async def runtime_transaction(self, actor_id):
        assert actor_id is None
        conn = _FakeConn(self.seen_ids)
        self.conns.append(conn)
        yield conn


def _sign(body: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


def test_razorpay_webhook_auth_and_size_guards(monkeypatch) -> None:
    client = TestClient(app)

    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", None)
    assert client.post("/api/v1/billing/webhooks/razorpay", content=b"{}").status_code == 503

    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "rzp_secret_test")
    assert client.post("/api/v1/billing/webhooks/razorpay", content=b"{}").status_code == 401
    assert (
        client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=b'{"event":"subscription.charged"}',
            headers={"X-Razorpay-Signature": "bad_sig"},
        ).status_code
        == 401
    )

    oversized = b"x" * 262_145
    assert (
        client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=oversized,
            headers={"X-Razorpay-Signature": _sign(oversized, "rzp_secret_test")},
        ).status_code
        == 413
    )


def test_razorpay_webhook_idempotent_processing_and_transitions(monkeypatch) -> None:
    fake_db = _FakeDb()
    app.state.db_manager = fake_db
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "rzp_secret_test")
    try:
        client = TestClient(app)

        charged_body = json.dumps(
            {
                "event": "subscription.charged",
                "payload": {
                    "payment": {
                        "entity": {
                            "amount": 299900,
                            "currency": "INR",
                            "notes": {"campus_slug": "nit-raipur"},
                        }
                    }
                },
            }
        ).encode("utf-8")
        headers = {
            "X-Razorpay-Signature": _sign(charged_body, "rzp_secret_test"),
            "X-Razorpay-Event-Id": "evt_001",
            "Content-Type": "application/json",
        }
        res1 = client.post("/api/v1/billing/webhooks/razorpay", content=charged_body, headers=headers)
        assert res1.status_code == 200
        assert res1.json() == {
            "status": "processed",
            "event_type": "subscription.charged",
            "target_status": "active",
        }
        assert any("app.billing_webhook_authorized" in sql for sql, _ in fake_db.conns[0].calls)

        # Exact replay returns duplicate (idempotent).
        res2 = client.post("/api/v1/billing/webhooks/razorpay", content=charged_body, headers=headers)
        assert res2.status_code == 200
        assert res2.json()["status"] == "duplicate"

        # Halted subscription moves tenant to grace_readonly (never deletes data).
        halted_body = json.dumps(
            {
                "event": "subscription.halted",
                "payload": {"subscription": {"entity": {"notes": {"campus_slug": "nit-raipur"}}}},
            }
        ).encode("utf-8")
        res3 = client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=halted_body,
            headers={
                "X-Razorpay-Signature": _sign(halted_body, "rzp_secret_test"),
                "X-Razorpay-Event-Id": "evt_002",
            },
        )
        assert res3.status_code == 200
        assert res3.json()["target_status"] == "grace_readonly"
    finally:
        if hasattr(app.state, "db_manager"):
            delattr(app.state, "db_manager")


def test_billing_migration_security_contract() -> None:
    sql = _MIGRATION.read_text(encoding="utf-8")
    assert "FORCE ROW LEVEL SECURITY" in sql
    assert "ON CONFLICT (razorpay_event_id) DO NOTHING" in sql
    assert "SECURITY DEFINER" in sql
    assert "SET search_path = ''" in sql
    assert "app.billing_webhook_authorized" in sql
    assert "grace_readonly" in sql
