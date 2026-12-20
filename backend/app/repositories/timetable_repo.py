"""Repository for teacher timetable editor, public timetable projection, and admin oversight."""

import json
from datetime import date, timedelta
from uuid import UUID

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor
from app.schemas.directory import TaxonomyItemPublicOut
from app.schemas.portal import RoomOptionOut
from app.schemas.timetable import (
    AdminTeacherTimetableSummary,
    AdminTimetableOverviewOut,
    BuildingOptionOut,
    DayOfWeek,
    PublicCampusScheduleSlotOut,
    PublicCampusScheduleTeacherOut,
    PublicCampusTimetableOverviewOut,
    PublicTeacherTimetableOut,
    PublicTimetableExceptionOut,
    PublicTimetableSlotOut,
    TeacherTimetableEntryOut,
    TeacherTimetablePortalOut,
    TimetableAuditEventOut,
    TimetableConflictWarning,
    TimetableEntryUpsertRequest,
    TimetableExceptionCreateRequest,
)
from app.utils.sql_errors import translate_pg_error

DAY_ORDER_SQL = """
CASE day_of_week
  WHEN 'mon' THEN 1
  WHEN 'tue' THEN 2
  WHEN 'wed' THEN 3
  WHEN 'thu' THEN 4
  WHEN 'fri' THEN 5
  WHEN 'sat' THEN 6
  ELSE 7
END
"""


def _dates_overlap(
    a_from: date | None,
    a_until: date | None,
    b_from: date | None,
    b_until: date | None,
) -> bool:
    left_start = a_from or date.min
    left_end = a_until or date.max
    right_start = b_from or date.min
    right_end = b_until or date.max
    return left_start <= right_end and left_end >= right_start


class TimetableRepository:
    """Data-access layer for public timetables, teacher editor, and admin oversight."""

    async def _require_active_teacher_profile(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor, *, lock: bool = False
    ) -> dict[str, object]:
        lock_clause = "FOR UPDATE OF p" if lock else ""
        cur = await conn.execute(
            f"""
            SELECT p.id AS profile_id, p.campus_id, p.publication_state,
                   p.timetable_version, p.timetable_updated_at,
                   c.name AS campus_name, c.timezone AS campus_timezone,
                   c.operating_days, c.enforce_room_conflict_blocking,
                   u.account_status
              FROM campus_private.teacher_profiles AS p
              JOIN campus_private.campuses AS c ON c.id = p.campus_id
              JOIN campus_private.app_users AS u ON u.id = p.user_id
             WHERE p.user_id = %s
             LIMIT 1
             {lock_clause}
            """,
            (actor.user_id,),
        )
        row = await cur.fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No teacher profile exists for this account.",
            )
        if row["account_status"] != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is suspended or closed.",
            )
        return row

    async def _load_campus_room_conflicts(
        self,
        conn: AsyncDBConnection,
        *,
        campus_id: UUID,
        profile_filter_id: UUID | None = None,
    ) -> list[TimetableConflictWarning]:
        cur = await conn.execute(
            """
            SELECT a.id AS a_id, a.profile_id AS a_profile_id,
                   a.day_of_week, a.start_time AS a_start, a.end_time AS a_end,
                   a.effective_from AS a_from, a.effective_until AS a_until,
                   b.id AS b_id, b.profile_id AS b_profile_id,
                   b.start_time AS b_start, b.end_time AS b_end,
                   b.effective_from AS b_from, b.effective_until AS b_until,
                   bld.name AS building_name, rm.room_code,
                   COALESCE(pub_b.full_name, 'Another Teacher') AS other_teacher_name
              FROM campus_private.teacher_timetable_entries AS a
              JOIN campus_private.teacher_timetable_entries AS b
                ON a.campus_id = b.campus_id
               AND a.room_id = b.room_id
               AND a.day_of_week = b.day_of_week
               AND a.profile_id <> b.profile_id
               AND a.start_time < b.end_time
               AND a.end_time > b.start_time
              JOIN campus_private.buildings AS bld ON bld.id = a.building_id
              JOIN campus_private.rooms AS rm ON rm.id = a.room_id
              JOIN campus_private.teacher_profiles AS pb ON pb.id = b.profile_id
              LEFT JOIN campus_private.teacher_profile_revisions AS pub_b
                ON pub_b.id = pb.published_revision_id
             WHERE a.campus_id = %s
               AND a.room_id IS NOT NULL
               AND (%s::uuid IS NULL OR a.profile_id = %s)
             ORDER BY a.day_of_week ASC, a.start_time ASC
            """,
            (campus_id, profile_filter_id, profile_filter_id),
        )
        warnings: list[TimetableConflictWarning] = []
        seen_pairs: set[tuple[UUID, UUID]] = set()
        for row in await cur.fetchall():
            if not _dates_overlap(
                row["a_from"], row["a_until"], row["b_from"], row["b_until"]
            ):
                continue
            if profile_filter_id is None:
                pair = tuple(sorted((row["a_id"], row["b_id"])))
                if pair in seen_pairs:
                    continue
                seen_pairs.add(pair)  # type: ignore[arg-type]
            warnings.append(
                TimetableConflictWarning(
                    entry_id=row["a_id"],
                    day_of_week=row["day_of_week"],
                    start_time=row["a_start"],
                    end_time=row["a_end"],
                    building_name=row["building_name"],
                    room_code=row["room_code"],
                    other_teacher_name=row["other_teacher_name"],
                    other_entry_id=row["b_id"],
                    message=(
                        f"Room {row['building_name']} · {row['room_code']} overlaps on "
                        f"{row['day_of_week'].upper()} with {row['other_teacher_name']}."
                    ),
                )
            )
        return warnings

    async def get_public_teacher_timetable(
        self,
        conn: AsyncDBConnection,
        *,
        teacher_id: UUID,
        week_date: date | None = None,
    ) -> PublicTeacherTimetableOut:
        teacher_cur = await conn.execute(
            """
            SELECT d.profile_id, d.campus_id, d.campus_slug, d.campus_name, d.full_name,
                   c.timezone AS campus_timezone, c.operating_days
              FROM campus_private.public_teacher_directory AS d
              JOIN campus_private.public_campus_catalog AS c
                ON c.id = d.campus_id
             WHERE d.profile_id = %s
             LIMIT 1
            """,
            (teacher_id,),
        )
        teacher = await teacher_cur.fetchone()
        if not teacher:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Teacher timetable is not available.",
            )

        week_start: date | None = None
        week_end: date | None = None
        if week_date is not None:
            week_start = week_date - timedelta(days=week_date.weekday())
            week_end = week_start + timedelta(days=6)

        slots_cur = await conn.execute(
            f"""
            SELECT entry_id, timetable_version, timetable_updated_at,
                   day_of_week, start_time, end_time, entry_type,
                   subject_name, class_course, class_section,
                   building_name, building_code, room_code, room_public_label, room_type,
                   effective_from, effective_until, needs_location_review, updated_at
              FROM campus_private.public_teacher_timetable_entries
             WHERE profile_id = %s
               AND (%s::date IS NULL OR effective_from IS NULL OR effective_from <= %s)
               AND (%s::date IS NULL OR effective_until IS NULL OR effective_until >= %s)
             ORDER BY {DAY_ORDER_SQL} ASC, start_time ASC, entry_id ASC
            """,
            (teacher_id, week_end, week_end, week_start, week_start),
        )
        slot_rows = await slots_cur.fetchall()

        ex_cur = await conn.execute(
            """
            SELECT exception_id, entry_id, exception_date, exception_type,
                   replacement_building_name, replacement_building_code,
                   replacement_room_code, replacement_room_public_label,
                   replacement_start_time, replacement_end_time, public_note
              FROM campus_private.public_teacher_timetable_exceptions
             WHERE profile_id = %s
               AND (
                 (%s::date IS NOT NULL AND exception_date BETWEEN %s AND %s)
                 OR (%s::date IS NULL AND exception_date >= CURRENT_DATE - INTERVAL '7 days')
               )
             ORDER BY exception_date ASC
            """,
            (teacher_id, week_start, week_start, week_end, week_start),
        )
        exceptions_by_entry: dict[UUID, list[PublicTimetableExceptionOut]] = {}
        for ex in await ex_cur.fetchall():
            exceptions_by_entry.setdefault(ex["entry_id"], []).append(
                PublicTimetableExceptionOut.model_validate(ex)
            )

        slots: list[PublicTimetableSlotOut] = []
        timetable_version = 0
        last_updated_at = None
        for row in slot_rows:
            timetable_version = max(timetable_version, int(row["timetable_version"] or 0))
            if row["timetable_updated_at"] and (
                last_updated_at is None or row["timetable_updated_at"] > last_updated_at
            ):
                last_updated_at = row["timetable_updated_at"]
            slot_data = {
                "entry_id": row["entry_id"],
                "day_of_week": row["day_of_week"],
                "start_time": row["start_time"],
                "end_time": row["end_time"],
                "entry_type": row["entry_type"],
                "subject_name": row["subject_name"],
                "class_course": row["class_course"],
                "class_section": row["class_section"],
                "building_name": row["building_name"],
                "building_code": row["building_code"],
                "room_code": row["room_code"],
                "room_public_label": row["room_public_label"],
                "room_type": row["room_type"],
                "effective_from": row["effective_from"],
                "effective_until": row["effective_until"],
                "needs_location_review": row["needs_location_review"],
                "exceptions": exceptions_by_entry.get(row["entry_id"], []),
                "updated_at": row["updated_at"],
            }
            slots.append(PublicTimetableSlotOut.model_validate(slot_data))

        return PublicTeacherTimetableOut(
            teacher_id=teacher["profile_id"],
            teacher_full_name=teacher["full_name"],
            campus_id=teacher["campus_id"],
            campus_slug=teacher["campus_slug"],
            campus_name=teacher["campus_name"],
            campus_timezone=teacher["campus_timezone"],
            operating_days=list(teacher["operating_days"] or ["mon", "tue", "wed", "thu", "fri", "sat"]),
            timetable_version=timetable_version,
            last_updated_at=last_updated_at,
            has_published_timetable=len(slots) > 0,
            slots=slots,
        )

    async def _load_entries_for_profile(
        self, conn: AsyncDBConnection, *, profile_id: UUID
    ) -> list[TeacherTimetableEntryOut]:
        cur = await conn.execute(
            f"""
            SELECT te.id, te.profile_id, te.campus_id, te.day_of_week,
                   te.start_time, te.end_time, te.entry_type,
                   te.subject_id, COALESCE(s.name, te.subject_label) AS subject_name,
                   te.subject_label, te.class_course, te.class_section,
                   te.building_id, b.name AS building_name, b.code AS building_code,
                   te.room_id, rm.room_code, rm.public_label AS room_public_label,
                   rm.room_type, te.effective_from, te.effective_until,
                   te.status, te.needs_location_review, te.internal_notes,
                   te.entry_version, te.created_at, te.updated_at
              FROM campus_private.teacher_timetable_entries AS te
              LEFT JOIN campus_private.subjects AS s ON s.id = te.subject_id
              LEFT JOIN campus_private.buildings AS b ON b.id = te.building_id
              LEFT JOIN campus_private.rooms AS rm ON rm.id = te.room_id
             WHERE te.profile_id = %s
             ORDER BY {DAY_ORDER_SQL} ASC, te.start_time ASC, te.id ASC
            """,
            (profile_id,),
        )
        entry_rows = await cur.fetchall()

        ex_cur = await conn.execute(
            """
            SELECT ex.id AS exception_id, ex.entry_id, ex.exception_date, ex.exception_type,
                   rb.name AS replacement_building_name, rb.code AS replacement_building_code,
                   rrm.room_code AS replacement_room_code,
                   rrm.public_label AS replacement_room_public_label,
                   ex.replacement_start_time, ex.replacement_end_time, ex.public_note
              FROM campus_private.teacher_timetable_exceptions AS ex
              LEFT JOIN campus_private.buildings AS rb ON rb.id = ex.replacement_building_id
              LEFT JOIN campus_private.rooms AS rrm ON rrm.id = ex.replacement_room_id
             WHERE ex.profile_id = %s
             ORDER BY ex.exception_date ASC
            """,
            (profile_id,),
        )
        ex_map: dict[UUID, list[PublicTimetableExceptionOut]] = {}
        for ex in await ex_cur.fetchall():
            ex_map.setdefault(ex["entry_id"], []).append(
                PublicTimetableExceptionOut.model_validate(ex)
            )

        out: list[TeacherTimetableEntryOut] = []
        for row in entry_rows:
            data = dict(row)
            data["exceptions"] = ex_map.get(row["id"], [])
            out.append(TeacherTimetableEntryOut.model_validate(data))
        return out

    async def get_teacher_timetable_portal(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> TeacherTimetablePortalOut:
        profile = await self._require_active_teacher_profile(conn, actor)
        profile_id = profile["profile_id"]
        campus_id = profile["campus_id"]

        entries = await self._load_entries_for_profile(conn, profile_id=profile_id)
        conflicts = await self._load_campus_room_conflicts(
            conn, campus_id=campus_id, profile_filter_id=profile_id
        )

        bld_cur = await conn.execute(
            """
            SELECT id, name, code, is_active
              FROM campus_private.buildings
             WHERE campus_id = %s AND is_active = true
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus_id,),
        )
        room_cur = await conn.execute(
            """
            SELECT r.id, r.building_id, b.name AS building_name,
                   r.room_code, r.floor_label, r.public_label, r.room_type, r.is_active
              FROM campus_private.rooms AS r
              JOIN campus_private.buildings AS b ON b.id = r.building_id
             WHERE r.campus_id = %s AND r.is_active = true AND b.is_active = true
             ORDER BY lower(btrim(b.name)) ASC, lower(btrim(r.room_code)) ASC
            """,
            (campus_id,),
        )
        subj_cur = await conn.execute(
            """
            SELECT id, campus_id, department_id, name, code
              FROM campus_private.public_taxonomy_subjects
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus_id,),
        )
        audit_cur = await conn.execute(
            """
            SELECT id, actor_user_id, timetable_entry_id, action,
                   timetable_version, before_data, after_data, occurred_at
              FROM campus_private.timetable_audit_events
             WHERE profile_id = %s
             ORDER BY occurred_at DESC
             LIMIT 30
            """,
            (profile_id,),
        )

        return TeacherTimetablePortalOut(
            profile_id=profile_id,
            campus_id=campus_id,
            campus_name=profile["campus_name"],
            campus_timezone=profile["campus_timezone"],
            operating_days=list(
                profile["operating_days"] or ["mon", "tue", "wed", "thu", "fri", "sat"]
            ),
            timetable_version=int(profile["timetable_version"] or 0),
            last_updated_at=profile["timetable_updated_at"],
            entries=entries,
            room_conflicts=conflicts,
            available_buildings=[
                BuildingOptionOut.model_validate(r) for r in await bld_cur.fetchall()
            ],
            available_rooms=[
                RoomOptionOut.model_validate(r) for r in await room_cur.fetchall()
            ],
            available_subjects=[
                TaxonomyItemPublicOut.model_validate(r) for r in await subj_cur.fetchall()
            ],
            audit_history=[
                TimetableAuditEventOut.model_validate(r) for r in await audit_cur.fetchall()
            ],
        )

    async def _validate_slot_rules(
        self,
        conn: AsyncDBConnection,
        *,
        profile: dict[str, object],
        payload: TimetableEntryUpsertRequest,
        exclude_entry_id: UUID | None = None,
    ) -> None:
        if profile["publication_state"] == "archived":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Archived profiles cannot modify timetables.",
            )

        operating_days = list(
            profile["operating_days"] or ["mon", "tue", "wed", "thu", "fri", "sat"]
        )
        if payload.day_of_week not in operating_days:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Day '{payload.day_of_week}' is outside the campus operating days ({', '.join(operating_days)}).",
            )

        if payload.building_id and payload.room_id:
            loc_cur = await conn.execute(
                """
                SELECT r.is_active AS room_active, b.is_active AS bldg_active
                  FROM campus_private.rooms AS r
                  JOIN campus_private.buildings AS b ON b.id = r.building_id
                 WHERE r.id = %s AND r.building_id = %s AND r.campus_id = %s
                """,
                (payload.room_id, payload.building_id, profile["campus_id"]),
            )
            loc = await loc_cur.fetchone()
            if not loc or not loc["room_active"] or not loc["bldg_active"]:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Selected room must be active and belong to the selected active building.",
                )

        # Prevent overlapping slots for the same teacher
        overlap_cur = await conn.execute(
            """
            SELECT id, start_time, end_time, effective_from, effective_until
              FROM campus_private.teacher_timetable_entries
             WHERE profile_id = %s
               AND day_of_week = %s
               AND start_time < %s
               AND end_time > %s
               AND (%s::uuid IS NULL OR id <> %s)
            """,
            (
                profile["profile_id"],
                payload.day_of_week,
                payload.end_time,
                payload.start_time,
                exclude_entry_id,
                exclude_entry_id,
            ),
        )
        for existing in await overlap_cur.fetchall():
            if _dates_overlap(
                existing["effective_from"],
                existing["effective_until"],
                payload.effective_from,
                payload.effective_until,
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This time slot overlaps with an existing entry in your timetable.",
                )

        # Enforce hard room-conflict block only if campus policy enabled it
        if payload.room_id and profile.get("enforce_room_conflict_blocking"):
            room_cur = await conn.execute(
                """
                SELECT id, effective_from, effective_until
                  FROM campus_private.teacher_timetable_entries
                 WHERE campus_id = %s
                   AND room_id = %s
                   AND day_of_week = %s
                   AND profile_id <> %s
                   AND start_time < %s
                   AND end_time > %s
                """,
                (
                    profile["campus_id"],
                    payload.room_id,
                    payload.day_of_week,
                    profile["profile_id"],
                    payload.end_time,
                    payload.start_time,
                ),
            )
            for other in await room_cur.fetchall():
                if _dates_overlap(
                    other["effective_from"],
                    other["effective_until"],
                    payload.effective_from,
                    payload.effective_until,
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This room is already booked at an overlapping time on this campus.",
                    )

    async def create_timetable_entry(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        payload: TimetableEntryUpsertRequest,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            await self._validate_slot_rules(conn, profile=profile, payload=payload)

            next_version = int(profile["timetable_version"] or 0) + 1
            cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_timetable_entries (
                  profile_id, campus_id, day_of_week, start_time, end_time,
                  entry_type, subject_id, subject_label, class_course, class_section,
                  building_id, room_id, effective_from, effective_until, status,
                  internal_notes, created_by
                ) VALUES (
                  %s, %s, %s, %s, %s,
                  %s, %s, %s, %s, %s,
                  %s, %s, %s, %s, %s,
                  %s, %s
                )
                RETURNING id
                """,
                (
                    profile["profile_id"],
                    profile["campus_id"],
                    payload.day_of_week,
                    payload.start_time,
                    payload.end_time,
                    payload.entry_type,
                    payload.subject_id,
                    payload.subject_label,
                    payload.class_course,
                    payload.class_section,
                    payload.building_id,
                    payload.room_id,
                    payload.effective_from,
                    payload.effective_until,
                    payload.status,
                    payload.internal_notes,
                    actor.user_id,
                ),
            )
            row = await cur.fetchone()
            assert row is not None

            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET timetable_version = %s,
                       timetable_updated_at = now(),
                       updated_at = now()
                 WHERE id = %s
                """,
                (next_version, profile["profile_id"]),
            )
            await conn.execute(
                """
                INSERT INTO campus_private.timetable_audit_events (
                  actor_user_id, profile_id, campus_id, timetable_entry_id,
                  action, timetable_version, after_data, request_id
                ) VALUES (%s, %s, %s, %s, 'entry_created', %s, %s::jsonb, %s)
                """,
                (
                    actor.user_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    row["id"],
                    next_version,
                    json.dumps(
                        {
                            "day_of_week": payload.day_of_week,
                            "start_time": payload.start_time.isoformat(),
                            "end_time": payload.end_time.isoformat(),
                            "entry_type": payload.entry_type,
                            "status": payload.status,
                        }
                    ),
                    request_id,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def update_timetable_entry(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        entry_id: UUID,
        payload: TimetableEntryUpsertRequest,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            existing_cur = await conn.execute(
                """
                SELECT id, day_of_week, start_time, end_time, entry_type, status,
                       building_id, room_id, entry_version
                  FROM campus_private.teacher_timetable_entries
                 WHERE id = %s AND profile_id = %s
                   FOR UPDATE
                """,
                (entry_id, profile["profile_id"]),
            )
            existing = await existing_cur.fetchone()
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Timetable entry not found.",
                )

            await self._validate_slot_rules(
                conn, profile=profile, payload=payload, exclude_entry_id=entry_id
            )

            next_version = int(profile["timetable_version"] or 0) + 1
            await conn.execute(
                """
                UPDATE campus_private.teacher_timetable_entries
                   SET day_of_week = %s,
                       start_time = %s,
                       end_time = %s,
                       entry_type = %s,
                       subject_id = %s,
                       subject_label = %s,
                       class_course = %s,
                       class_section = %s,
                       building_id = %s,
                       room_id = %s,
                       effective_from = %s,
                       effective_until = %s,
                       status = %s,
                       internal_notes = %s,
                       entry_version = entry_version + 1,
                       updated_at = now()
                 WHERE id = %s AND profile_id = %s
                """,
                (
                    payload.day_of_week,
                    payload.start_time,
                    payload.end_time,
                    payload.entry_type,
                    payload.subject_id,
                    payload.subject_label,
                    payload.class_course,
                    payload.class_section,
                    payload.building_id,
                    payload.room_id,
                    payload.effective_from,
                    payload.effective_until,
                    payload.status,
                    payload.internal_notes,
                    entry_id,
                    profile["profile_id"],
                ),
            )
            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET timetable_version = %s,
                       timetable_updated_at = now(),
                       updated_at = now()
                 WHERE id = %s
                """,
                (next_version, profile["profile_id"]),
            )
            await conn.execute(
                """
                INSERT INTO campus_private.timetable_audit_events (
                  actor_user_id, profile_id, campus_id, timetable_entry_id,
                  action, timetable_version, before_data, after_data, request_id
                ) VALUES (%s, %s, %s, %s, 'entry_updated', %s, %s::jsonb, %s::jsonb, %s)
                """,
                (
                    actor.user_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    entry_id,
                    next_version,
                    json.dumps(
                        {
                            "day_of_week": existing["day_of_week"],
                            "start_time": existing["start_time"].isoformat(),
                            "end_time": existing["end_time"].isoformat(),
                            "status": existing["status"],
                        }
                    ),
                    json.dumps(
                        {
                            "day_of_week": payload.day_of_week,
                            "start_time": payload.start_time.isoformat(),
                            "end_time": payload.end_time.isoformat(),
                            "status": payload.status,
                        }
                    ),
                    request_id,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def delete_timetable_entry(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        entry_id: UUID,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            cur = await conn.execute(
                """
                DELETE FROM campus_private.teacher_timetable_entries
                 WHERE id = %s AND profile_id = %s
                RETURNING id, day_of_week, start_time, end_time, entry_type
                """,
                (entry_id, profile["profile_id"]),
            )
            deleted = await cur.fetchone()
            if not deleted:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Timetable entry not found.",
                )

            next_version = int(profile["timetable_version"] or 0) + 1
            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET timetable_version = %s,
                       timetable_updated_at = now(),
                       updated_at = now()
                 WHERE id = %s
                """,
                (next_version, profile["profile_id"]),
            )
            await conn.execute(
                """
                INSERT INTO campus_private.timetable_audit_events (
                  actor_user_id, profile_id, campus_id, timetable_entry_id,
                  action, timetable_version, before_data, request_id
                ) VALUES (%s, %s, %s, %s, 'entry_deleted', %s, %s::jsonb, %s)
                """,
                (
                    actor.user_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    entry_id,
                    next_version,
                    json.dumps(
                        {
                            "day_of_week": deleted["day_of_week"],
                            "start_time": deleted["start_time"].isoformat(),
                            "end_time": deleted["end_time"].isoformat(),
                            "entry_type": deleted["entry_type"],
                        }
                    ),
                    request_id,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def publish_all_drafts(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            if profile["publication_state"] == "archived":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Archived profiles cannot publish timetables.",
                )
            cur = await conn.execute(
                """
                UPDATE campus_private.teacher_timetable_entries
                   SET status = 'published',
                       entry_version = entry_version + 1,
                       updated_at = now()
                 WHERE profile_id = %s
                   AND status = 'draft'
                RETURNING id
                """,
                (profile["profile_id"],),
            )
            published_rows = await cur.fetchall()
            if published_rows:
                next_version = int(profile["timetable_version"] or 0) + 1
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET timetable_version = %s,
                           timetable_updated_at = now(),
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (next_version, profile["profile_id"]),
                )
                await conn.execute(
                    """
                    INSERT INTO campus_private.timetable_audit_events (
                      actor_user_id, profile_id, campus_id, action,
                      timetable_version, after_data, request_id
                    ) VALUES (%s, %s, %s, 'timetable_published', %s, %s::jsonb, %s)
                    """,
                    (
                        actor.user_id,
                        profile["profile_id"],
                        profile["campus_id"],
                        next_version,
                        json.dumps({"published_count": len(published_rows)}),
                        request_id,
                    ),
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def create_timetable_exception(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        entry_id: UUID,
        payload: TimetableExceptionCreateRequest,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            entry_cur = await conn.execute(
                """
                SELECT id FROM campus_private.teacher_timetable_entries
                 WHERE id = %s AND profile_id = %s
                """,
                (entry_id, profile["profile_id"]),
            )
            if not await entry_cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Timetable entry not found.",
                )

            cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_timetable_exceptions (
                  entry_id, profile_id, campus_id, exception_date, exception_type,
                  replacement_building_id, replacement_room_id,
                  replacement_start_time, replacement_end_time, public_note, created_by
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (entry_id, exception_date) DO UPDATE
                  SET exception_type = EXCLUDED.exception_type,
                      replacement_building_id = EXCLUDED.replacement_building_id,
                      replacement_room_id = EXCLUDED.replacement_room_id,
                      replacement_start_time = EXCLUDED.replacement_start_time,
                      replacement_end_time = EXCLUDED.replacement_end_time,
                      public_note = EXCLUDED.public_note
                RETURNING id
                """,
                (
                    entry_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    payload.exception_date,
                    payload.exception_type,
                    payload.replacement_building_id,
                    payload.replacement_room_id,
                    payload.replacement_start_time,
                    payload.replacement_end_time,
                    payload.public_note,
                    actor.user_id,
                ),
            )
            ex_row = await cur.fetchone()
            assert ex_row is not None

            next_version = int(profile["timetable_version"] or 0) + 1
            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET timetable_version = %s,
                       timetable_updated_at = now(),
                       updated_at = now()
                 WHERE id = %s
                """,
                (next_version, profile["profile_id"]),
            )
            await conn.execute(
                """
                INSERT INTO campus_private.timetable_audit_events (
                  actor_user_id, profile_id, campus_id, timetable_entry_id,
                  action, timetable_version, after_data, request_id
                ) VALUES (%s, %s, %s, %s, 'exception_created', %s, %s::jsonb, %s)
                """,
                (
                    actor.user_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    entry_id,
                    next_version,
                    json.dumps(
                        {
                            "exception_date": payload.exception_date.isoformat(),
                            "exception_type": payload.exception_type,
                        }
                    ),
                    request_id,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def delete_timetable_exception(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        exception_id: UUID,
        request_id: UUID,
    ) -> TeacherTimetablePortalOut:
        try:
            profile = await self._require_active_teacher_profile(conn, actor, lock=True)
            cur = await conn.execute(
                """
                DELETE FROM campus_private.teacher_timetable_exceptions
                 WHERE id = %s AND profile_id = %s
                RETURNING entry_id, exception_date, exception_type
                """,
                (exception_id, profile["profile_id"]),
            )
            deleted = await cur.fetchone()
            if not deleted:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Timetable exception not found.",
                )

            next_version = int(profile["timetable_version"] or 0) + 1
            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET timetable_version = %s,
                       timetable_updated_at = now(),
                       updated_at = now()
                 WHERE id = %s
                """,
                (next_version, profile["profile_id"]),
            )
            await conn.execute(
                """
                INSERT INTO campus_private.timetable_audit_events (
                  actor_user_id, profile_id, campus_id, timetable_entry_id,
                  action, timetable_version, before_data, request_id
                ) VALUES (%s, %s, %s, %s, 'exception_deleted', %s, %s::jsonb, %s)
                """,
                (
                    actor.user_id,
                    profile["profile_id"],
                    profile["campus_id"],
                    deleted["entry_id"],
                    next_version,
                    json.dumps(
                        {
                            "exception_date": deleted["exception_date"].isoformat(),
                            "exception_type": deleted["exception_type"],
                        }
                    ),
                    request_id,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_timetable_portal(conn, actor)

    async def get_admin_timetable_overview(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> AdminTimetableOverviewOut:
        if settings.REQUIRE_PRIVILEGED_MFA and not actor.mfa_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="MFA verification (AAL2) is required for campus administrator operations.",
            )
        admin_cur = await conn.execute(
            """
            SELECT c.name AS campus_name, c.timezone, c.operating_days
              FROM campus_private.user_role_assignments AS ra
              JOIN campus_private.app_users AS u ON u.id = ra.user_id
              JOIN campus_private.campuses AS c ON c.id = ra.campus_id
             WHERE ra.user_id = %s
               AND ra.campus_id = %s
               AND ra.role_key = 'campus_admin'
               AND ra.revoked_at IS NULL
               AND u.account_status = 'active'
               AND c.is_active = true
             LIMIT 1
            """,
            (actor.user_id, campus_id),
        )
        campus_row = await admin_cur.fetchone()
        if not campus_row:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active campus administrator authority for this campus is required.",
            )

        prof_cur = await conn.execute(
            """
            SELECT p.id AS profile_id,
                   COALESCE(pub.full_name, latest.full_name, 'Unnamed Teacher') AS teacher_full_name,
                   p.publication_state, p.timetable_version, p.timetable_updated_at
              FROM campus_private.teacher_profiles AS p
              LEFT JOIN campus_private.teacher_profile_revisions AS pub
                ON pub.id = p.published_revision_id
              LEFT JOIN LATERAL (
                SELECT r.full_name
                  FROM campus_private.teacher_profile_revisions AS r
                 WHERE r.profile_id = p.id
                   AND r.review_status IN ('approved', 'not_required')
                 ORDER BY r.revision_no DESC
                 LIMIT 1
              ) AS latest ON true
             WHERE p.campus_id = %s
             ORDER BY lower(btrim(COALESCE(pub.full_name, latest.full_name, ''))) ASC
            """,
            (campus_id,),
        )
        summaries: list[AdminTeacherTimetableSummary] = []
        for p_row in await prof_cur.fetchall():
            slots = await self._load_entries_for_profile(conn, profile_id=p_row["profile_id"])
            summaries.append(
                AdminTeacherTimetableSummary(
                    profile_id=p_row["profile_id"],
                    teacher_full_name=p_row["teacher_full_name"],
                    publication_state=p_row["publication_state"],
                    timetable_version=int(p_row["timetable_version"] or 0),
                    last_updated_at=p_row["timetable_updated_at"],
                    published_count=sum(1 for s in slots if s.status == "published"),
                    draft_count=sum(1 for s in slots if s.status == "draft"),
                    needs_location_review_count=sum(
                        1 for s in slots if s.needs_location_review
                    ),
                    slots=slots,
                )
            )

        conflicts = await self._load_campus_room_conflicts(conn, campus_id=campus_id)
        return AdminTimetableOverviewOut(
            campus_id=campus_id,
            campus_name=campus_row["campus_name"],
            campus_timezone=campus_row["timezone"],
            operating_days=list(
                campus_row["operating_days"] or ["mon", "tue", "wed", "thu", "fri", "sat"]
            ),
            teacher_timetables=summaries,
            room_conflicts=conflicts,
        )

    async def get_public_campus_timetable_overview(
        self,
        conn: AsyncDBConnection,
        *,
        campus_slug: str | None = None,
        day_of_week: DayOfWeek | None = None,
        department: str | None = None,
    ) -> PublicCampusTimetableOverviewOut:
        if campus_slug:
            campus_cur = await conn.execute(
                """
                SELECT id, name, slug, timezone, operating_days
                  FROM campus_private.public_campus_catalog
                 WHERE slug = %s
                 LIMIT 1
                """,
                (campus_slug.strip().lower(),),
            )
        else:
            campus_cur = await conn.execute(
                """
                SELECT id, name, slug, timezone, operating_days
                  FROM campus_private.public_campus_catalog
                 ORDER BY lower(name) ASC
                 LIMIT 1
                """
            )
        campus = await campus_cur.fetchone()
        if not campus:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active campus found.",
            )

        operating_days: list[DayOfWeek] = list(
            campus["operating_days"] or ["mon", "tue", "wed", "thu", "fri", "sat"]
        )
        selected_day: DayOfWeek = (
            day_of_week if day_of_week in operating_days else operating_days[0]
        )

        dept_filter = department.strip() if department and department.strip() else None

        teacher_cur = await conn.execute(
            """
            SELECT d.profile_id, d.full_name, d.department, d.designation,
                   COUNT(e.entry_id)::int AS published_slot_count
              FROM campus_private.public_teacher_directory AS d
              LEFT JOIN campus_private.public_teacher_timetable_entries AS e
                ON e.profile_id = d.profile_id
             WHERE d.campus_id = %s
               AND (%s::text IS NULL OR lower(COALESCE(d.department, '')) = lower(%s))
             GROUP BY d.profile_id, d.full_name, d.department, d.designation
             ORDER BY lower(btrim(d.full_name)) ASC
            """,
            (campus["id"], dept_filter, dept_filter),
        )
        teachers = [
            PublicCampusScheduleTeacherOut(
                id=row["profile_id"],
                full_name=row["full_name"],
                department=row["department"],
                designation=row["designation"],
                published_slot_count=int(row["published_slot_count"] or 0),
            )
            for row in await teacher_cur.fetchall()
        ]

        slot_cur = await conn.execute(
            """
            SELECT e.entry_id, d.profile_id AS teacher_id, d.full_name AS teacher_full_name,
                   d.department AS department, e.day_of_week, e.start_time, e.end_time,
                   e.entry_type, e.subject_name, e.class_course, e.class_section,
                   e.building_name, e.building_code, e.room_code, e.room_public_label, e.room_type
              FROM campus_private.public_teacher_timetable_entries AS e
              JOIN campus_private.public_teacher_directory AS d
                ON d.profile_id = e.profile_id
             WHERE d.campus_id = %s
               AND e.day_of_week = %s
               AND (%s::text IS NULL OR lower(COALESCE(d.department, '')) = lower(%s))
             ORDER BY e.start_time ASC, lower(btrim(d.full_name)) ASC, e.entry_id ASC
            """,
            (campus["id"], selected_day, dept_filter, dept_filter),
        )

        classes: list[PublicCampusScheduleSlotOut] = []
        free_slots: list[PublicCampusScheduleSlotOut] = []
        for row in await slot_cur.fetchall():
            slot = PublicCampusScheduleSlotOut.model_validate(row)
            if slot.entry_type in {"free_period", "office_hour"}:
                free_slots.append(slot)
            elif slot.entry_type != "break":
                classes.append(slot)

        return PublicCampusTimetableOverviewOut(
            campus_id=campus["id"],
            campus_slug=campus["slug"],
            campus_name=campus["name"],
            campus_timezone=campus["timezone"],
            operating_days=operating_days,
            selected_day=selected_day,
            teachers=teachers,
            classes=classes,
            free_slots=free_slots,
        )
