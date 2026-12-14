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
