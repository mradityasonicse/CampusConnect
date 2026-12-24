"""Tests for scoped faculty photo staging, ownership checks, and Storage RLS."""

from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.core.security import AuthenticatedActor
from app.repositories.directory_repo import _resolve_photo_url
from app.repositories.portal_repo import PortalRepository
from app.schemas.portal import DirectPublicationRequest, PhotoStageRequest

_STORAGE_MIGRATION = (
    Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261224000300_campusconnect_faculty_photos_storage.sql"
)


class _FakeResult:
    def __init__(self, row: dict[str, object] | None) -> None:
        self._row = row

    async def fetchone(self) -> dict[str, object] | None:
        return self._row


class _FakeConn:
    def __init__(self, rows_by_substring: list[tuple[str, dict[str, object] | None]]) -> None:
        self._rows = rows_by_substring

    async def execute(self, sql: str, params=None) -> _FakeResult:
        del params
        for needle, row in self._rows:
            if needle in sql:
                return _FakeResult(row)
        return _FakeResult(None)


def _actor(user_id=None) -> AuthenticatedActor:
    return AuthenticatedActor(
        user_id=user_id or uuid4(),
        email_verified=True,
        email_verified_at=None,
        raw_token="tok",
        email="prof@campus.edu",
        mfa_verified=True,
    )


@pytest.mark.asyncio
async def test_stage_photo_scopes_key_and_returns_public_url() -> None:
    actor = _actor()
    profile_id = uuid4()
    campus_id = uuid4()
    conn = _FakeConn(
        [
            (
                "FROM campus_private.teacher_profiles",
                {
                    "id": profile_id,
                    "campus_id": campus_id,
                    "publication_state": "published",
                },
            )
        ]
    )
    repo = PortalRepository()
    with (
        patch.object(settings, "STORAGE_PUBLIC_BASE_URL", None),
        patch.object(settings, "SUPABASE_URL", "https://abc.supabase.co"),
        patch.object(settings, "STORAGE_PHOTOS_BUCKET", "faculty-photos"),
    ):
        staged = await repo.stage_photo(
            conn,
            actor,
            PhotoStageRequest(
                filename="avatar.png", content_type="image/png", size_bytes=12345
            ),
        )

    assert staged.bucket == "faculty-photos"
    assert staged.object_key.startswith(f"{actor.user_id}/{profile_id}/")
    assert staged.object_key.endswith(".png")
    assert (
        staged.public_url
        == f"https://abc.supabase.co/storage/v1/object/public/faculty-photos/{staged.object_key}"
    )


@pytest.mark.asyncio
async def test_stage_photo_rejects_missing_or_suspended_profile() -> None:
    repo = PortalRepository()
    req = PhotoStageRequest(filename="a.jpg", content_type="image/jpeg", size_bytes=1024)

    with pytest.raises(HTTPException) as missing_exc:
        await repo.stage_photo(
            _FakeConn([("FROM campus_private.teacher_profiles", None)]),
            _actor(),
            req,
        )
    assert missing_exc.value.status_code == 403

    with pytest.raises(HTTPException) as susp_exc:
        await repo.stage_photo(
            _FakeConn(
                [
                    (
                        "FROM campus_private.teacher_profiles",
                        {
                            "id": uuid4(),
                            "campus_id": uuid4(),
                            "publication_state": "suspended",
                        },
                    )
                ]
            ),
            _actor(),
            req,
        )
    assert susp_exc.value.status_code == 409


@pytest.mark.asyncio
async def test_publish_direct_blocks_foreign_or_traversal_photo_keys() -> None:
    actor = _actor()
    profile_id = uuid4()
    campus_id = uuid4()
    base_rev_id = uuid4()
    conn = _FakeConn(
        [
            (
                "FROM campus_private.teacher_profiles",
                {
                    "id": profile_id,
                    "campus_id": campus_id,
                    "publication_state": "published",
                    "published_revision_id": base_rev_id,
                    "current_revision_no": 1,
                },
            ),
            (
                "FROM campus_private.teacher_profile_revisions",
                {
                    "id": base_rev_id,
                    "full_name": "Dr. Test",
                    "educational_qualifications": "PhD",
                    "profile_photo_object_key": None,
                },
            ),
        ]
    )
    repo = PortalRepository()
    for bad_key in (
        f"{uuid4()}/{profile_id}/stolen.jpg",
        f"{actor.user_id}/{profile_id}/../escape.jpg",
        "https://evil.example/tracker.png",
        f"{actor.user_id}/{profile_id}/script.svg",
    ):
        with pytest.raises(HTTPException) as exc:
            await repo.publish_direct_changes(
                conn,
                actor,
                DirectPublicationRequest(
                    base_published_revision_id=base_rev_id,
                    biography=None,
                    employment_information=None,
                    teaching_interests=None,
                    profile_photo_object_key=bad_key,
                    office_room_id=None,
                    department_id=None,
                    designation_id=None,
                    subject_ids=[],
                    primary_subject_id=None,
                ),
            )
        assert exc.value.status_code == 400, f"Expected 400 for {bad_key}"


def test_resolve_photo_url_blocks_traversal_and_external_urls() -> None:
    with (
        patch.object(settings, "STORAGE_PUBLIC_BASE_URL", None),
        patch.object(settings, "SUPABASE_URL", "https://xyz.supabase.co"),
        patch.object(settings, "STORAGE_PHOTOS_BUCKET", "faculty-photos"),
    ):
        assert (
            _resolve_photo_url("u1/p1/abc.jpg")
            == "https://xyz.supabase.co/storage/v1/object/public/faculty-photos/u1/p1/abc.jpg"
        )
        assert _resolve_photo_url("https://evil.example/x.jpg") is None
        assert _resolve_photo_url("http://evil.example/x.jpg") is None
        assert _resolve_photo_url("u1/../secret.jpg") is None
        assert _resolve_photo_url("/etc/passwd") is None
        assert _resolve_photo_url(None) is None


def test_storage_migration_enforces_owner_prefix_rls() -> None:
    sql = _STORAGE_MIGRATION.read_text(encoding="utf-8")
    assert "'faculty-photos'" in sql
    assert "2097152" in sql
    assert "ARRAY['image/jpeg', 'image/png', 'image/webp']" in sql
    assert "(storage.foldername(name))[1] = (SELECT auth.uid()::text)" in sql
    assert "FOR INSERT" in sql
    assert "FOR UPDATE" in sql
    assert "FOR DELETE" in sql
