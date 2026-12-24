"""Tests for Public Timetable, Teacher Timetable Editor, Facilities, and Spec Compliance."""

import re
from contextlib import asynccontextmanager
from datetime import UTC, datetime, time
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.core.security import AuthenticatedActor
from app.main import app
from app.repositories.admin_repo import AdminRepository
from app.repositories.owner_repo import OwnerGovernanceRepository
from app.repositories.timetable_repo import TimetableRepository
from app.schemas.portal import AdminProfileReviewDecisionRequest
from app.schemas.timetable import (
    PublicCampusScheduleSlotOut,
    PublicCampusScheduleTeacherOut,
    PublicCampusTimetableOverviewOut,
    PublicTeacherTimetableOut,
    PublicTimetableSlotOut,
    TimetableEntryUpsertRequest,
)

ROOT = Path(__file__).resolve().parents[2]
M_TT = (
    ROOT
    / "supabase/migrations/20261214000100_campusconnect_public_timetable_and_spec_updates.sql"
)


class _DummyConn:
    async def execute(self, sql: str, params: object = None):
        del sql, params


class _DummyDB:
    async def startup(self) -> None:
        return None

    async def shutdown(self) -> None:
        return None

    @asynccontextmanager
    async def directory_transaction(self):
        yield _DummyConn()

    @asynccontextmanager
    async def runtime_transaction(self, actor_id: UUID | None):
        del actor_id
        yield _DummyConn()


class _FakeTimetableRepo:
    def __init__(self, *, empty: bool = False) -> None:
        self.empty = empty

    async def get_public_teacher_timetable(
        self, conn, *, teacher_id: UUID, week_date=None
    ) -> PublicTeacherTimetableOut:
        del conn, week_date
        slots = (
            []
            if self.empty
            else [
                PublicTimetableSlotOut(
                    entry_id=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
                    day_of_week="mon",
                    start_time=time(9, 0),
                    end_time=time(10, 0),
                    entry_type="lecture",
                    subject_name="Distributed Systems",
                    class_course="B.Tech CSE",
                    class_section="Sec A",
                    building_name="Turing Academic Block",
                    building_code="TAB",
                    room_code="TAB-204",
                    room_public_label="Lecture Hall 204",
                    room_type="classroom",
                    effective_from=None,
                    effective_until=None,
                    needs_location_review=False,
                    exceptions=[],
                    updated_at=datetime.now(UTC),
                )
            ]
        )
        return PublicTeacherTimetableOut(
            teacher_id=teacher_id,
            teacher_full_name="Dr. Asha Rao",
            campus_id=UUID("11111111-1111-1111-1111-111111111111"),
            campus_slug="main-campus",
            campus_name="Main Engineering Campus",
            campus_timezone="Asia/Kolkata",
            operating_days=["mon", "tue", "wed", "thu", "fri", "sat"],
            timetable_version=1 if slots else 0,
            last_updated_at=datetime.now(UTC) if slots else None,
            has_published_timetable=bool(slots),
            slots=slots,
        )

    async def get_public_campus_timetable_overview(
        self, conn, *, campus_slug=None, day_of_week=None, department=None
    ) -> PublicCampusTimetableOverviewOut:
        del conn, campus_slug, department
        selected_day = day_of_week or "mon"
        teacher_id = UUID("22222222-2222-2222-2222-222222222222")
        return PublicCampusTimetableOverviewOut(
            campus_id=UUID("11111111-1111-1111-1111-111111111111"),
            campus_slug="rungta-bhilai",
            campus_name="Rungta International Skills University",
            campus_timezone="Asia/Kolkata",
            operating_days=["mon", "tue", "wed", "thu", "fri", "sat"],
            selected_day=selected_day,
            teachers=[
                PublicCampusScheduleTeacherOut(
                    id=teacher_id,
                    full_name="Dr. Asha Rao",
                    department="B.Tech CSE (AI & ML)",
                    designation="Professor",
                    published_slot_count=2,
                )
            ],
            classes=[
                PublicCampusScheduleSlotOut(
                    entry_id=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
                    teacher_id=teacher_id,
                    teacher_full_name="Dr. Asha Rao",
                    department="B.Tech CSE (AI & ML)",
                    day_of_week=selected_day,
                    start_time=time(9, 0),
                    end_time=time(10, 0),
                    entry_type="lecture",
                    subject_name="Machine Learning",
                    class_course="B.Tech CSE",
                    class_section="Sec A",
                    building_name="Block A",
                    building_code="A",
                    room_code="CSE-301",
                    room_public_label="CSE-301",
                    room_type="classroom",
                )
            ],
            free_slots=[
                PublicCampusScheduleSlotOut(
                    entry_id=UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
                    teacher_id=teacher_id,
                    teacher_full_name="Dr. Asha Rao",
                    department="B.Tech CSE (AI & ML)",
                    day_of_week=selected_day,
                    start_time=time(11, 0),
                    end_time=time(12, 0),
                    entry_type="office_hour",
                    subject_name="Student Advising",
                    building_name="Block A",
                    building_code="A",
                    room_code="CSE-301",
                    room_public_label="CSE-301",
                    room_type="office",
                )
            ],
        )


def test_timetable_migration_enforces_rls_and_public_allowlist() -> None:
    sql = M_TT.read_text(encoding="utf-8")

    for table in (
        "teacher_timetable_entries",
        "teacher_timetable_exceptions",
        "timetable_audit_events",
    ):
        assert f"ALTER TABLE campus_private.{table} ENABLE ROW LEVEL SECURITY" in sql
        assert f"ALTER TABLE campus_private.{table} FORCE ROW LEVEL SECURITY" in sql

    for line in sql.splitlines():
        if re.match(r"^\s*GRANT\b", line, re.IGNORECASE):
            assert not re.search(
                r"\bTO\b.*\b(PUBLIC|anon|authenticated|service_role)\b",
                line,
                re.IGNORECASE,
            ), f"Forbidden grant in timetable migration: {line}"
            if "campusconnect_directory_reader" in line:
                assert (
                    "public_campus_catalog" in line
                    or "public_teacher_timetable_entries" in line
                    or "public_teacher_timetable_exceptions" in line
                ), f"Directory reader granted non-view object: {line}"

    assert "flag_timetable_entries_on_location_deactivation" in sql
    assert "revoke_campus_admin_on_closure" in sql
    assert "timetable_audit_events_append_only" in sql


def test_public_timetable_allows_anonymous_and_sets_no_store_and_allowlist() -> None:
    teacher_id = UUID("22222222-2222-2222-2222-222222222222")
    app.state.db_manager = _DummyDB()
    app.state.timetable_repo = _FakeTimetableRepo(empty=False)
    try:
        client = TestClient(app)
        res = client.get(f"/api/v1/teachers/{teacher_id}/timetable")
        assert res.status_code == 200
        assert (
            res.headers.get("cache-control")
            == "public, max-age=15, s-maxage=30, stale-while-revalidate=60"
        )
        body = res.json()
        assert body["has_published_timetable"] is True
        slot = body["slots"][0]
        assert slot["building_name"] == "Turing Academic Block"
        assert slot["room_code"] == "TAB-204"
        assert "internal_notes" not in slot
        assert "contact_email" not in body
        assert "contact_phone" not in body
    finally:
        for attr in ("db_manager", "timetable_repo"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_public_timetable_empty_state_has_no_fabricated_slots() -> None:
    teacher_id = UUID("22222222-2222-2222-2222-222222222222")
    app.state.db_manager = _DummyDB()
    app.state.timetable_repo = _FakeTimetableRepo(empty=True)
    try:
        client = TestClient(app)
        res = client.get(f"/api/v1/teachers/{teacher_id}/timetable")
        assert res.status_code == 200
        body = res.json()
        assert body["has_published_timetable"] is False
        assert body["slots"] == []
    finally:
        for attr in ("db_manager", "timetable_repo"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_directory_search_min_chars_and_page_size_limits() -> None:
    app.state.db_manager = _DummyDB()
    try:
        client = TestClient(app)
        r_short = client.get("/api/v1/teachers?q=a")
        assert r_short.status_code == 422

        r_page = client.get("/api/v1/teachers?page_size=21")
        assert r_page.status_code == 422
    finally:
        if hasattr(app.state, "db_manager"):
            delattr(app.state, "db_manager")


def test_timetable_protected_endpoints_fail_closed_without_auth() -> None:
    client = TestClient(app)
    uid = uuid4()
    for method, path in (
        ("GET", "/api/v1/teacher/timetable"),
        ("POST", "/api/v1/teacher/timetable/entries"),
        ("PUT", f"/api/v1/teacher/timetable/entries/{uid}"),
        ("DELETE", f"/api/v1/teacher/timetable/entries/{uid}"),
        ("POST", "/api/v1/teacher/timetable/publish"),
        ("POST", f"/api/v1/teacher/timetable/entries/{uid}/exceptions"),
        ("DELETE", f"/api/v1/teacher/timetable/exceptions/{uid}"),
        ("GET", f"/api/v1/admin/campuses/{uid}/timetables"),
        ("PATCH", f"/api/v1/admin/campuses/{uid}/buildings/{uid}"),
        ("PATCH", f"/api/v1/admin/campuses/{uid}/rooms/{uid}"),
    ):
        res = client.request(method, path)
        assert res.status_code == 401
        assert res.json()["error_code"] == "UNAUTHORIZED"


def test_timetable_entry_validation_rules() -> None:
    # End time must be after start time
    with pytest.raises(ValidationError):
        TimetableEntryUpsertRequest.model_validate(
            {
                "day_of_week": "mon",
                "start_time": "10:00:00",
                "end_time": "09:00:00",
                "entry_type": "lecture",
                "subject_label": "Algorithms",
                "class_course": "B.Tech CSE",
                "building_id": str(uuid4()),
                "room_id": str(uuid4()),
            }
        )

    # Scheduled class requires building & room
    with pytest.raises(ValidationError):
        TimetableEntryUpsertRequest.model_validate(
            {
                "day_of_week": "mon",
                "start_time": "09:00:00",
                "end_time": "10:00:00",
                "entry_type": "lecture",
                "subject_label": "Algorithms",
                "class_course": "B.Tech CSE",
            }
        )

    # Free period / break does not require building/room or course
    free = TimetableEntryUpsertRequest.model_validate(
        {
            "day_of_week": "mon",
            "start_time": "13:00:00",
            "end_time": "14:00:00",
            "entry_type": "break",
            "subject_label": "Lunch Break",
        }
    )
    assert free.entry_type == "break"

    # Public slot forbids internal_notes / private fields
    with pytest.raises(ValidationError):
        PublicTimetableSlotOut.model_validate(
            {
                "entry_id": str(uuid4()),
                "day_of_week": "mon",
                "start_time": "09:00:00",
                "end_time": "10:00:00",
                "entry_type": "lecture",
                "internal_notes": "Secret note",
                "updated_at": datetime.now(UTC),
            }
        )


def test_sensitive_review_expected_version_schema() -> None:
    req = AdminProfileReviewDecisionRequest.model_validate(
        {
            "decision": "approved",
            "expected_request_version": 2,
        }
    )
    assert req.expected_request_version == 2


@pytest.mark.asyncio
async def test_privileged_mfa_enforced_when_flag_enabled(monkeypatch) -> None:
    monkeypatch.setattr(settings, "REQUIRE_PRIVILEGED_MFA", True)
    admin_repo = AdminRepository()
    owner_repo = OwnerGovernanceRepository()
    unverified_actor = AuthenticatedActor(
        user_id=uuid4(),
        email_verified=True,
        email_verified_at=datetime.now(UTC),
        raw_token="tok",
        aal="aal1",
        mfa_verified=False,
    )

    with pytest.raises(HTTPException) as admin_exc:
        await admin_repo._assert_campus_admin(
            _DummyConn(),
            actor_id=unverified_actor.user_id,
            campus_id=uuid4(),
            mfa_verified=unverified_actor.mfa_verified,
        )
    assert admin_exc.value.status_code == 403

    with pytest.raises(HTTPException) as owner_exc:
        await owner_repo._require_active_owner(
            _DummyConn(),
            actor_id=unverified_actor.user_id,
            mfa_verified=unverified_actor.mfa_verified,
        )
    assert owner_exc.value.status_code == 403


def test_public_campus_timetable_overview_allows_anonymous_and_excludes_pii() -> None:
    app.state.db_manager = _DummyDB()
    app.state.timetable_repo = _FakeTimetableRepo()
    try:
        client = TestClient(app)
        res = client.get("/api/v1/timetables/overview?day_of_week=tue")
        assert res.status_code == 200
        assert (
            res.headers.get("cache-control")
            == "public, max-age=15, s-maxage=30, stale-while-revalidate=60"
        )
        body = res.json()
        assert body["selected_day"] == "tue"
        assert len(body["teachers"]) == 1
        assert len(body["classes"]) == 1
        assert len(body["free_slots"]) == 1
        assert body["classes"][0]["room_code"] == "CSE-301"
        assert "contact_email" not in body["classes"][0]
        assert "contact_phone" not in body["classes"][0]
        assert "internal_notes" not in body["classes"][0]
    finally:
        for attr in ("db_manager", "timetable_repo"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


@pytest.mark.asyncio
async def test_campus_overview_repo_uses_allowlisted_views_and_real_columns() -> None:
    executed_sql: list[str] = []

    class _MockCursor:
        def __init__(self, row=None, rows=None):
            self._row = row
            self._rows = rows or []

        async def fetchone(self):
            return self._row

        async def fetchall(self):
            return self._rows

    class _RecordingConn:
        async def execute(self, sql: str, params: object = None):
            del params
            executed_sql.append(sql)
            if "public_campus_catalog" in sql:
                return _MockCursor(
                    row={
                        "id": UUID("11111111-1111-1111-1111-111111111111"),
                        "name": "Rungta International Skills University",
                        "slug": "rungta-bhilai",
                        "timezone": "Asia/Kolkata",
                        "operating_days": ["mon", "tue", "wed", "thu", "fri", "sat"],
                    }
                )
            return _MockCursor(rows=[])

    repo = TimetableRepository()
    out = await repo.get_public_campus_timetable_overview(
        _RecordingConn(), day_of_week="wed", department="BCA"
    )
    assert out.selected_day == "wed"
    assert out.teachers == []
    assert out.classes == []
    assert out.free_slots == []
    combined = "\n".join(executed_sql)
    assert "d.department" in combined
    assert "d.designation" in combined
    assert "d.department_name" not in combined
    assert "d.designation_name" not in combined
    assert "contact_email" not in combined
    assert "contact_phone" not in combined
    assert "teacher_private_contacts" not in combined
