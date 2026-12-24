"""Tests for SaaS multi-tenant campus onboarding, quotas, and RLS contract."""

from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.security import AuthenticatedActor
from app.repositories.owner_tenants_repo import OwnerTenantsRepository
from app.schemas.owner_tenants import (
    OwnerCampusCreateRequest,
    OwnerCampusPatchRequest,
)

_MIGRATION_PATH = (
    Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261224000400_campusconnect_saas_tenants_and_quotas.sql"
)


class _FakeResult:
    def __init__(self, row: dict[str, object] | None) -> None:
        self._row = row

    async def fetchone(self) -> dict[str, object] | None:
        return self._row


class _FakeConn:
    def __init__(self) -> None:
        self.audits: list[str] = []

    async def execute(self, sql: str, params=None) -> _FakeResult:
        del params
        if "FROM campus_private.project_owners" in sql:
            return _FakeResult(
                {
                    "id": uuid4(),
                    "user_id": uuid4(),
                    "display_name": "Owner",
                    "mfa_verified_at": None,
                    "status": "active",
                }
            )
        if "INSERT INTO campus_private.campuses" in sql:
            return _FakeResult(
                {
                    "id": uuid4(),
                    "name": "NIT Raipur",
                    "slug": "nit-raipur",
                    "timezone": "Asia/Kolkata",
                    "is_active": True,
                    "plan_tier": "starter",
                    "subscription_status": "trialing",
                    "max_teachers": 150,
                    "max_admins": 5,
                    "trial_ends_at": None,
                    "brand_color": "#173f32",
                    "billing_contact_email": "billing@nitrr.ac.in",
                    "created_at": "2026-12-24T00:00:00Z",
                }
            )
        if "INSERT INTO campus_private.admin_audit_events" in sql:
            self.audits.append(sql)
            return _FakeResult(None)
        return _FakeResult(None)


def test_campus_schema_validates_slug_and_brand_color() -> None:
    ok = OwnerCampusCreateRequest(
        name="NIT Raipur",
        slug="NIT-Raipur",
        brand_color="#1A2B3C",
    )
    assert ok.slug == "nit-raipur"
    assert ok.brand_color == "#1a2b3c"

    with pytest.raises(ValidationError):
        OwnerCampusCreateRequest(name="Bad", slug="bad slug!")
    with pytest.raises(ValidationError):
        OwnerCampusCreateRequest(name="Bad", slug="valid-slug", brand_color="red")
    with pytest.raises(ValidationError):
        OwnerCampusPatchRequest(brand_color="#GGG")


@pytest.mark.asyncio
async def test_owner_create_campus_records_audit() -> None:
    conn = _FakeConn()
    repo = OwnerTenantsRepository()
    actor = AuthenticatedActor(
        user_id=uuid4(),
        email_verified=True,
        email_verified_at=None,
        raw_token="tok",
        email="owner@campus.edu",
        mfa_verified=True,
    )
    created = await repo.create_campus(
        conn,
        actor=actor,
        payload=OwnerCampusCreateRequest(
            name="NIT Raipur",
            slug="nit-raipur",
            plan_tier="starter",
            subscription_status="trialing",
            billing_contact_email="billing@nitrr.ac.in",
        ),
        request_id=uuid4(),
    )
    assert created.slug == "nit-raipur"
    assert created.teacher_count == 0
    assert len(conn.audits) == 1


def test_saas_tenants_migration_security_contract() -> None:
    sql = _MIGRATION_PATH.read_text(encoding="utf-8")
    assert "plan_tier" in sql
    assert "subscription_status" in sql
    assert "grace_readonly" in sql
    assert "campus_private.is_active_project_owner()" in sql
    assert "campus_has_teacher_capacity" in sql
    assert "SET search_path = ''" in sql
