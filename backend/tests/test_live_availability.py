"""Tests for live faculty availability API, expiry behavior, and RLS contract."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core.security import AuthenticatedActor
from app.repositories.availability_repo import (
    AvailabilityRepository,
    TeacherAvailabilityUpdate,
)

_MIGRATION = (
    Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261224000600_campusconnect_live_availability.sql"
)


class _FakeResult:
    def __init__(self, row: dict[str, object] | None) -> None:
        self._row = row

    async def fetchone(self) -> dict[str, object] | None:
        return self._row


class _FakeConn:
    def __init__(self, rows: list[tuple[str, dict[str, object] | None]]) -> None:
        self._rows = rows

    async def execute(self, sql: str, params=None) -> _FakeResult:
        del params
        for needle, row in self._rows:
            if needle in sql:
                return _FakeResult(row)
        return _FakeResult(None)


def _actor() -> AuthenticatedActor:
    return AuthenticatedActor(
        user_id=uuid4(),
        email_verified=True,
        email_verified_at=None,
        raw_token="tok",
        email="prof@campus.edu",
        mfa_verified=True,
    )


@pytest.mark.asyncio
async def test_set_and_expire_availability() -> None:
    repo = AvailabilityRepository()
    profile_id = uuid4()
    campus_id = uuid4()
    now = datetime.now(UTC)

    # Suspended teacher cannot change live status.
    with pytest.raises(HTTPException) as susp:
        await repo.set_my_availability(
            _FakeConn(
                [
                    (
                        "FROM campus_private.teacher_profiles",
                        {
                            "id": profile_id,
                            "campus_id": campus_id,
                            "publication_state": "suspended",
                        },
                    )
                ]
            ),
            actor=_actor(),
            payload=TeacherAvailabilityUpdate(status="available", note="Hi"),
        )
    assert susp.value.status_code == 409

    # Valid update returns persisted status.
    updated = await repo.set_my_availability(
        _FakeConn(
            [
                (
                    "FROM campus_private.teacher_profiles",
                    {
                        "id": profile_id,
                        "campus_id": campus_id,
                        "publication_state": "published",
                    },
                ),
                (
                    "INSERT INTO campus_private.teacher_live_availability",
                    {
                        "profile_id": profile_id,
                        "status": "on_leave",
                        "note": "Returning Friday",
                        "expires_at": now + timedelta(hours=24),
                        "updated_at": now,
                    },
                ),
            ]
        ),
        actor=_actor(),
        payload=TeacherAvailabilityUpdate(
            status="on_leave", note="Returning Friday", expires_in_hours=24
        ),
    )
    assert updated.status == "on_leave"
    assert updated.note == "Returning Friday"

    # Expired status reads back as unspecified.
    expired = await repo.get_my_availability(
        _FakeConn(
            [
                ("FROM campus_private.teacher_profiles", {"id": profile_id}),
                (
                    "FROM campus_private.teacher_live_availability",
                    {
                        "profile_id": profile_id,
                        "status": "available",
                        "note": "Old note",
                        "expires_at": now - timedelta(minutes=5),
                        "updated_at": now - timedelta(hours=3),
                    },
                ),
            ]
        ),
        actor=_actor(),
    )
    assert expired.status == "unspecified"
    assert expired.note is None


def test_availability_migration_security_contract() -> None:
    sql = _MIGRATION.read_text(encoding="utf-8")
    assert "FORCE ROW LEVEL SECURITY" in sql
    assert "public_teacher_availability_v" in sql
    assert "la.expires_at <= now()" in sql
    assert "publication_state = 'published'" in sql
    assert "campusconnect_directory_reader" in sql
