"""Tests for bulk CSV faculty invitation dry-run and atomic import."""

import hashlib
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core.security import AuthenticatedActor
from app.repositories.admin_repo import AdminRepository
from app.schemas.portal import BulkInvitationImportRequest


class _FakeResult:
    def __init__(self, row: dict[str, object] | None) -> None:
        self._row = row

    async def fetchone(self) -> dict[str, object] | None:
        return self._row


class _FakeConn:
    def __init__(self) -> None:
        self.inserts: list[tuple[str, tuple[object, ...] | None]] = []
        self.audits: int = 0

    async def execute(self, sql: str, params=None) -> _FakeResult:
        if "FROM campus_private.user_role_assignments" in sql:
            return _FakeResult({"ok": 1})
        if "INSERT INTO campus_private.teacher_invitations" in sql:
            self.inserts.append((sql, params))
            return _FakeResult({"id": uuid4()})
        if "INSERT INTO campus_private.admin_audit_events" in sql:
            self.audits += 1
            return _FakeResult(None)
        return _FakeResult(None)


def _admin() -> AuthenticatedActor:
    return AuthenticatedActor(
        user_id=uuid4(),
        email_verified=True,
        email_verified_at=None,
        raw_token="tok",
        email="admin@campus.edu",
        mfa_verified=True,
    )


@pytest.mark.asyncio
async def test_bulk_import_dry_run_validates_without_db_writes() -> None:
    conn = _FakeConn()
    repo = AdminRepository()
    csv_text = (
        "email,full_name,notes\n"
        "dr.a@college.edu,Dr. A,CSE\n"
        "bad-email,Bad User,Oops\n"
        "DR.A@college.edu,Dr. A Dup,Duplicate\n"
        "prof.b@college.edu,Prof. B,AI\n"
    )
    res = await repo.bulk_create_teacher_invitations(
        conn,
        actor=_admin(),
        campus_id=uuid4(),
        payload=BulkInvitationImportRequest(csv_text=csv_text, dry_run=True),
        request_id=uuid4(),
    )
    assert res.dry_run is True
    assert res.total_rows == 4
    assert res.valid_count == 2
    assert res.duplicate_count == 1
    assert res.invalid_count == 1
    assert res.created_count == 0
    assert len(conn.inserts) == 0


@pytest.mark.asyncio
async def test_bulk_import_creates_hashed_tokens_and_audits() -> None:
    conn = _FakeConn()
    repo = AdminRepository()
    csv_text = "email,full_name,notes\nprof.one@college.edu,Prof One,CS\nprof.two@college.edu,Prof Two,ME\n"
    res = await repo.bulk_create_teacher_invitations(
        conn,
        actor=_admin(),
        campus_id=uuid4(),
        payload=BulkInvitationImportRequest(
            csv_text=csv_text, expires_in_days=14, dry_run=False
        ),
        request_id=uuid4(),
    )
    assert res.dry_run is False
    assert res.created_count == 2
    assert conn.audits == 2
    assert len(conn.inserts) == 2

    # Ensure raw token is never persisted (only SHA-256 hash stored in DB).
    for row, (_, params) in zip(res.rows, conn.inserts, strict=True):
        assert row.status == "created"
        assert row.invite_token is not None
        assert params is not None
        expected_hash = hashlib.sha256(row.invite_token.encode("utf-8")).hexdigest()
        assert params[3] == expected_hash
        assert params[3] != row.invite_token


@pytest.mark.asyncio
async def test_bulk_import_rejects_missing_email_column_and_oversized_batch() -> None:
    repo = AdminRepository()
    with pytest.raises(HTTPException) as exc:
        await repo.bulk_create_teacher_invitations(
            _FakeConn(),
            actor=_admin(),
            campus_id=uuid4(),
            payload=BulkInvitationImportRequest(csv_text="name,dept\nA,CS\n"),
            request_id=uuid4(),
        )
    assert exc.value.status_code == 400

    big_csv = "email\n" + "\n".join(f"p{i}@college.edu" for i in range(251))
    with pytest.raises(HTTPException) as big_exc:
        await repo.bulk_create_teacher_invitations(
            _FakeConn(),
            actor=_admin(),
            campus_id=uuid4(),
            payload=BulkInvitationImportRequest(csv_text=big_csv),
            request_id=uuid4(),
        )
    assert big_exc.value.status_code == 400
