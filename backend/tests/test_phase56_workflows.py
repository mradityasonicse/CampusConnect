"""Tests for Phase 5.6 full-spec SQL migration, photo staging, closure, and owner governance."""

import re
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app
from app.schemas.portal import PerFieldSensitiveRequestUpsert, PhotoStageRequest

ROOT = Path(__file__).resolve().parents[2]
M_56 = ROOT / "supabase/migrations/20261213000300_campusconnect_phase56_full_spec.sql"


def test_phase56_migration_enforces_rls_and_least_privilege() -> None:
    sql = M_56.read_text(encoding="utf-8")

    for table in (
        "account_closure_requests",
        "project_owners",
        "owner_governance_proposals",
        "owner_governance_votes",
        "notification_events",
    ):
        assert f"ALTER TABLE campus_private.{table} ENABLE ROW LEVEL SECURITY" in sql
        assert f"ALTER TABLE campus_private.{table} FORCE ROW LEVEL SECURITY" in sql

    for line in sql.splitlines():
        if re.match(r"^\s*GRANT\b", line, re.IGNORECASE):
            assert not re.search(
                r"\bTO\b.*\b(PUBLIC|anon|authenticated|service_role|campusconnect_directory_reader)\b",
                line,
                re.IGNORECASE,
            ), f"Forbidden grant in Phase 5.6: {line}"

    assert "account_closure_no_self_approval_ck" in sql
    assert "teacher_profile_one_active_per_field_uq" in sql


def test_phase56_protected_endpoints_require_auth() -> None:
    client = TestClient(app)
    for method, path in (
        ("GET", "/api/v1/owner/overview"),
        ("POST", "/api/v1/owner/proposals"),
        ("GET", "/api/v1/me/closure-requests"),
        ("GET", "/api/v1/me/notifications"),
        ("POST", "/api/v1/teacher/profile/photo-stage"),
    ):
        res = client.request(method, path)
        assert res.status_code == 401
        assert res.json()["error_code"] == "UNAUTHORIZED"


def test_photo_staging_rejects_invalid_mime_and_oversize() -> None:
    with pytest.raises(ValidationError):
        PhotoStageRequest.model_validate(
            {
                "filename": "avatar.svg",
                "content_type": "image/svg+xml",
                "size_bytes": 1024,
            }
        )
    with pytest.raises(ValidationError):
        PhotoStageRequest.model_validate(
            {
                "filename": "avatar.png",
                "content_type": "image/png",
                "size_bytes": 3_000_000,
            }
        )


def test_per_field_sensitive_request_rejects_non_sensitive_field() -> None:
    with pytest.raises(ValidationError):
        PerFieldSensitiveRequestUpsert.model_validate(
            {
                "field_name": "biography",
                "base_published_revision_id": str(uuid4()),
                "proposed_value": "Updated bio",
            }
        )


def test_production_settings_fail_closed_without_required_config() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, ENVIRONMENT="production", DEBUG=True)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, ENVIRONMENT="production", DEBUG=False)


class _FakeResult:
    def __init__(self, rows: list[dict[str, object]]) -> None:
        self._rows = rows

    async def fetchone(self) -> dict[str, object] | None:
        return self._rows[0] if self._rows else None

    async def fetchall(self) -> list[dict[str, object]]:
        return self._rows


class _FakeConn:
    def __init__(self, *, user_id, is_owner: bool) -> None:
        self._user_id = user_id
        self._is_owner = is_owner

    async def execute(self, sql: str, params=None) -> _FakeResult:
        if "INSERT INTO campus_private.app_users" in sql:
            return _FakeResult([])
        if "FROM campus_private.app_users" in sql:
            return _FakeResult(
                [{"id": self._user_id, "display_name": "Owner", "account_status": "active"}]
            )
        if "is_active_project_owner" in sql:
            return _FakeResult([{"is_owner": self._is_owner}])
        return _FakeResult([])


@pytest.mark.parametrize("expected_owner", [True, False])
def test_ensure_user_and_get_me_populates_is_owner(expected_owner: bool) -> None:
    import asyncio
    from datetime import UTC, datetime

    from app.core.security import AuthenticatedActor
    from app.repositories.portal_repo import PortalRepository

    uid = uuid4()
    actor = AuthenticatedActor(
        user_id=uid,
        email_verified=True,
        email_verified_at=datetime.now(UTC),
        raw_token="",
        mfa_verified=False,
        aal="aal1",
    )
    repo = PortalRepository()
    me = asyncio.run(repo.ensure_user_and_get_me(_FakeConn(user_id=uid, is_owner=expected_owner), actor))
    assert me.is_owner is expected_owner
