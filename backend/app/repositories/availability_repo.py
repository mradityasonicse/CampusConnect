"""Repository and schemas for live faculty availability status."""

from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor

AvailabilityStatus = Literal[
    "available", "in_class", "busy", "on_leave", "unspecified"
]


class TeacherAvailabilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    status: AvailabilityStatus
    note: str | None = Field(default=None, max_length=160)
    expires_in_hours: int = Field(default=12, ge=1, le=168)


class TeacherAvailabilityOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_id: UUID
    status: AvailabilityStatus = "unspecified"
    note: str | None = None
    expires_at: datetime | None = None
    updated_at: datetime | None = None


class AvailabilityRepository:
    """Reads/updates teacher live status cleanly under FORCE RLS."""

    async def get_public_availability(
        self, conn: AsyncDBConnection, *, teacher_id: UUID
    ) -> TeacherAvailabilityOut:
        cur = await conn.execute(
            """
            SELECT profile_id, status, note, expires_at, updated_at
              FROM campus_private.public_teacher_availability_v
             WHERE profile_id = %s
             LIMIT 1
            """,
            (teacher_id,),
        )
        row = await cur.fetchone()
        if not row:
            return TeacherAvailabilityOut(profile_id=teacher_id, status="unspecified")
        return TeacherAvailabilityOut.model_validate(row)

    async def get_my_availability(
        self, conn: AsyncDBConnection, *, actor: AuthenticatedActor
    ) -> TeacherAvailabilityOut:
        prof_cur = await conn.execute(
            """
            SELECT id FROM campus_private.teacher_profiles
             WHERE user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        prof = await prof_cur.fetchone()
        if not prof:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An approved teacher profile is required.",
            )
        cur = await conn.execute(
            """
            SELECT profile_id, status, note, expires_at, updated_at
              FROM campus_private.teacher_live_availability
             WHERE profile_id = %s
             LIMIT 1
            """,
            (prof["id"],),
        )
        row = await cur.fetchone()
        if not row:
            return TeacherAvailabilityOut(profile_id=prof["id"], status="unspecified")
        expires_at = row.get("expires_at")
        if isinstance(expires_at, datetime) and expires_at <= datetime.now(UTC):
            return TeacherAvailabilityOut(
                profile_id=prof["id"], status="unspecified", updated_at=row.get("updated_at")
            )
        return TeacherAvailabilityOut.model_validate(row)

    async def set_my_availability(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        payload: TeacherAvailabilityUpdate,
    ) -> TeacherAvailabilityOut:
        prof_cur = await conn.execute(
            """
            SELECT id, campus_id, publication_state
              FROM campus_private.teacher_profiles
             WHERE user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        prof = await prof_cur.fetchone()
        if not prof:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An approved teacher profile is required.",
            )
        if prof["publication_state"] in {"suspended", "archived"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Suspended or archived profiles cannot update live availability.",
            )

        clean_note = (payload.note or "").strip() or None
        expires_at = (
            None
            if payload.status == "unspecified"
            else datetime.now(UTC) + timedelta(hours=payload.expires_in_hours)
        )
        cur = await conn.execute(
            """
            INSERT INTO campus_private.teacher_live_availability (
              profile_id, campus_id, status, note, expires_at, updated_at
            ) VALUES (%s, %s, %s, %s, %s, now())
            ON CONFLICT (profile_id) DO UPDATE
               SET status = EXCLUDED.status,
                   note = EXCLUDED.note,
                   expires_at = EXCLUDED.expires_at,
                   updated_at = now()
            RETURNING profile_id, status, note, expires_at, updated_at
            """,
            (
                prof["id"],
                prof["campus_id"],
                payload.status,
                None if payload.status == "unspecified" else clean_note,
                expires_at,
            ),
        )
        row = await cur.fetchone()
        assert row is not None
        return TeacherAvailabilityOut.model_validate(row)
