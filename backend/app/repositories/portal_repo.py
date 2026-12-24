"""Repository for authenticated user context, teacher registration, and teacher portal."""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor
from app.schemas.portal import (
    ClosureRequestCreate,
    ClosureRequestOut,
    DirectPublicationRequest,
    MeResponse,
    MeUpdateRequest,
    NotificationEventOut,
    PerFieldSensitiveRequestUpsert,
    PhotoStageRequest,
    PhotoStageResponse,
    PrivateContactOut,
    PrivateContactUpdate,
    ProfileReviewTeacherOut,
    RegistrationApplicationCreate,
    RegistrationApplicationOut,
    RevisionSnapshotOut,
    RoleAssignmentOut,
    RoomOptionOut,
    SensitiveChangeRequestUpsert,
    SubjectLinkOut,
    TeacherInvitationVerifyOut,
    TeacherPortalStateOut,
)
from app.utils.notifications import record_notification
from app.utils.sql_errors import translate_pg_error


class PortalRepository:
    """Data-access layer for user accounts, registrations, and teacher profiles."""

    async def ensure_user_and_get_me(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> MeResponse:
        default_name = f"User {str(actor.user_id)[:8]}"
        await conn.execute(
            """
            INSERT INTO campus_private.app_users (id, display_name, account_status)
            VALUES (%s, %s, 'active')
            ON CONFLICT (id) DO NOTHING
            """,
            (actor.user_id, default_name),
        )
        user_cur = await conn.execute(
            """
            SELECT id, display_name, account_status
              FROM campus_private.app_users
             WHERE id = %s
            """,
            (actor.user_id,),
        )
        user_row = await user_cur.fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User account record not found.",
            )

        roles_cur = await conn.execute(
            """
            SELECT ra.id, ra.role_key, ra.campus_id, c.name AS campus_name,
                   c.slug AS campus_slug, ra.assigned_at
              FROM campus_private.user_role_assignments AS ra
              JOIN campus_private.campuses AS c ON c.id = ra.campus_id
             WHERE ra.user_id = %s
               AND ra.revoked_at IS NULL
               AND ra.role_key IN ('teacher', 'campus_admin')
             ORDER BY ra.assigned_at ASC
            """,
            (actor.user_id,),
        )
        roles = [RoleAssignmentOut.model_validate(r) for r in await roles_cur.fetchall()]

        profile_cur = await conn.execute(
            """
            SELECT id
              FROM campus_private.teacher_profiles
             WHERE user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        profile_row = await profile_cur.fetchone()
        teacher_profile_id = profile_row["id"] if profile_row else None

        reg_cur = await conn.execute(
            """
            SELECT a.id, a.user_id, a.campus_id, c.name AS campus_name,
                   a.status, a.email_verified_at, a.submitted_at,
                   a.initial_full_name, a.initial_educational_qualifications,
                   a.supersedes_application_id,
                   e.decision, e.teacher_message, e.reviewed_at,
                   a.created_at, a.updated_at
              FROM campus_private.teacher_registration_applications AS a
              JOIN campus_private.campuses AS c ON c.id = a.campus_id
              LEFT JOIN campus_private.teacher_registration_review_events AS e
                ON e.application_id = a.id
             WHERE a.user_id = %s
             ORDER BY a.created_at DESC
             LIMIT 1
            """,
            (actor.user_id,),
        )
        reg_row = await reg_cur.fetchone()
        latest_reg = (
            RegistrationApplicationOut.model_validate(reg_row) if reg_row else None
        )

        owner_cur = await conn.execute(
            "SELECT campus_private.is_active_project_owner() AS is_owner"
        )
        owner_row = await owner_cur.fetchone()
        is_owner = bool(owner_row["is_owner"]) if owner_row else False

        return MeResponse(
            user_id=user_row["id"],
            display_name=user_row["display_name"],
            account_status=user_row["account_status"],
            email_verified=actor.email_verified,
            mfa_verified=actor.mfa_verified,
            email_otp_verified=actor.email_otp_verified,
            aal=actor.aal,
            is_owner=is_owner,
            roles=roles,
            teacher_profile_id=teacher_profile_id,
            latest_registration=latest_reg,
        )

    async def _assert_active_user(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> None:
        cur = await conn.execute(
            "SELECT account_status FROM campus_private.app_users WHERE id = %s",
            (actor.user_id,),
        )
        row = await cur.fetchone()
        if row and row["account_status"] != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is suspended or closed.",
            )

    async def update_display_name(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: MeUpdateRequest,
    ) -> MeResponse:
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.app_users
                   SET display_name = %s,
                       updated_at = now()
                 WHERE id = %s
                   AND account_status = 'active'
                RETURNING id
                """,
                (payload.display_name, actor.user_id),
            )
            if not await cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Active account is required to update display name.",
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.ensure_user_and_get_me(conn, actor)

    async def deactivate_account(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> MeResponse:
        """Close and anonymize account, clear private contacts, and unpublish profile."""

        try:
            profile_cur = await conn.execute(
                """
                SELECT id, publication_state
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                   FOR UPDATE
                """,
                (actor.user_id,),
            )
            profile_row = await profile_cur.fetchone()
            if profile_row:
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_private_contacts
                       SET contact_email = NULL,
                           contact_phone = NULL,
                           updated_at = now()
                     WHERE profile_id = %s
                    """,
                    (profile_row["id"],),
                )
                if profile_row["publication_state"] == "published":
                    await conn.execute(
                        """
                        UPDATE campus_private.teacher_profiles
                           SET publication_state = 'unpublished',
                               published_revision_id = NULL,
                               updated_at = now()
                         WHERE id = %s
                        """,
                        (profile_row["id"],),
                    )

            cur = await conn.execute(
                """
                UPDATE campus_private.app_users
                   SET account_status = 'closed',
                       display_name = 'Closed account',
                       closed_at = now(),
                       anonymized_at = now(),
                       updated_at = now()
                 WHERE id = %s
                   AND account_status = 'active'
                RETURNING id
                """,
                (actor.user_id,),
            )
            if not await cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Account is already closed or inactive.",
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.ensure_user_and_get_me(conn, actor)

    async def list_my_registrations(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> list[RegistrationApplicationOut]:
        cur = await conn.execute(
            """
            SELECT a.id, a.user_id, a.campus_id, c.name AS campus_name,
                   a.status, a.email_verified_at, a.submitted_at,
                   a.initial_full_name, a.initial_educational_qualifications,
                   a.supersedes_application_id,
                   e.decision, e.teacher_message, e.reviewed_at,
                   a.created_at, a.updated_at
              FROM campus_private.teacher_registration_applications AS a
              JOIN campus_private.campuses AS c ON c.id = a.campus_id
              LEFT JOIN campus_private.teacher_registration_review_events AS e
                ON e.application_id = a.id
             WHERE a.user_id = %s
             ORDER BY a.created_at DESC
            """,
            (actor.user_id,),
        )
        return [
            RegistrationApplicationOut.model_validate(row)
            for row in await cur.fetchall()
        ]

    async def verify_teacher_invitation(
        self, conn: AsyncDBConnection, raw_token: str
    ) -> TeacherInvitationVerifyOut:
        cleaned = raw_token.strip()
        if len(cleaned) < 16 or len(cleaned) > 256:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Teacher invitation not found.",
            )
        token_hash = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        cur = await conn.execute(
            """
            SELECT id, campus_id, campus_name, campus_slug, invited_email,
                   invited_full_name, status, expires_at
              FROM campus_private.verify_teacher_invitation(%s)
            """,
            (token_hash,),
        )
        row = await cur.fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Teacher invitation not found or campus inactive.",
            )
        return TeacherInvitationVerifyOut.model_validate(row)

    async def submit_registration(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: RegistrationApplicationCreate,
        request_id: UUID | None = None,
    ) -> RegistrationApplicationOut:
        if not actor.email_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Verified email address is required before submitting a teacher registration.",
            )

        await self.ensure_user_and_get_me(conn, actor)

        campus_cur = await conn.execute(
            """
            SELECT id, name, teacher_invites_only
              FROM campus_private.campuses
             WHERE id = %s AND is_active = true
            """,
            (payload.campus_id,),
        )
        campus_row = await campus_cur.fetchone()
        if not campus_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Active campus not found.",
            )

        invite_token_hash: str | None = None
        if payload.invite_token:
            invite = await self.verify_teacher_invitation(conn, payload.invite_token)
            if invite.campus_id != payload.campus_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This invitation belongs to a different campus.",
                )
            if invite.status == "revoked":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This teacher invitation has been revoked by an administrator.",
                )
            if invite.status == "expired":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This teacher invitation has expired. Ask your campus administrator for a new invite.",
                )
            if invite.status == "accepted":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This teacher invitation has already been claimed.",
                )
            if not actor.email or actor.email.strip().lower() != invite.invited_email.strip().lower():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Sign in with the invited email ({invite.invited_email}) to use this invitation.",
                )
            invite_token_hash = hashlib.sha256(
                payload.invite_token.strip().encode("utf-8")
            ).hexdigest()
        elif campus_row.get("teacher_invites_only", True):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An administrator invitation is required to apply as a teacher for this campus.",
            )

        existing_profile = await conn.execute(
            "SELECT id FROM campus_private.teacher_profiles WHERE user_id = %s",
            (actor.user_id,),
        )
        if await existing_profile.fetchone():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A teacher profile already exists for this account.",
            )

        verified_at = actor.email_verified_at or datetime.now(UTC)
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_registration_applications (
                  user_id, campus_id, status, email_verified_at, submitted_at,
                  initial_full_name, initial_educational_qualifications,
                  supersedes_application_id
                ) VALUES (
                  %s, %s, 'pending_approval', %s, now(),
                  %s, %s, %s
                )
                RETURNING id, user_id, campus_id, status, email_verified_at,
                          submitted_at, initial_full_name,
                          initial_educational_qualifications,
                          supersedes_application_id, created_at, updated_at
                """,
                (
                    actor.user_id,
                    payload.campus_id,
                    verified_at,
                    payload.initial_full_name,
                    payload.initial_educational_qualifications,
                    payload.supersedes_application_id,
                ),
            )
            row = await cur.fetchone()
            assert row is not None
            if invite_token_hash is not None:
                consume_cur = await conn.execute(
                    """
                    SELECT campus_private.consume_teacher_invitation(
                      %s, %s, %s, %s, %s
                    ) AS invitation_id
                    """,
                    (
                        invite_token_hash,
                        payload.campus_id,
                        actor.user_id,
                        actor.email,
                        row["id"],
                    ),
                )
                consumed = await consume_cur.fetchone()
                invitation_id = consumed["invitation_id"] if consumed else None
                await conn.execute(
                    """
                    INSERT INTO campus_private.admin_audit_events (
                      actor_user_id, campus_id, action, entity_type, entity_id,
                      request_id, after_data
                    ) VALUES (
                      %s, %s, 'teacher_invitation_accepted', 'teacher_invitation',
                      %s, %s, %s::jsonb
                    )
                    """,
                    (
                        actor.user_id,
                        payload.campus_id,
                        invitation_id,
                        request_id or uuid4(),
                        json.dumps({"application_id": str(row["id"])}),
                    ),
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        row_dict = dict(row)
        row_dict["campus_name"] = campus_row["name"]
        return RegistrationApplicationOut.model_validate(row_dict)

    async def _load_revision_snapshot(
        self, conn: AsyncDBConnection, revision_id: UUID
    ) -> RevisionSnapshotOut | None:
        rev_cur = await conn.execute(
            """
            SELECT id, profile_id, campus_id, revision_no, revision_kind,
                   review_status, base_published_revision_id,
                   changed_sensitive_fields, request_version, full_name, educational_qualifications,
                   biography, employment_information, teaching_interests,
                   profile_photo_object_key, office_room_id, department_id,
                   designation_id, submitted_at, created_at
              FROM campus_private.teacher_profile_revisions
             WHERE id = %s
            """,
            (revision_id,),
        )
        rev_row = await rev_cur.fetchone()
        if not rev_row:
            return None

        subj_cur = await conn.execute(
            """
            SELECT rs.subject_id, s.name, rs.is_primary
              FROM campus_private.teacher_revision_subjects AS rs
              JOIN campus_private.subjects AS s ON s.id = rs.subject_id
             WHERE rs.revision_id = %s
             ORDER BY rs.is_primary DESC, lower(btrim(s.name)) ASC
            """,
            (revision_id,),
        )
        subjects = [SubjectLinkOut.model_validate(r) for r in await subj_cur.fetchall()]
        data = dict(rev_row)
        data["subjects"] = subjects
        return RevisionSnapshotOut.model_validate(data)

    async def get_teacher_portal_state(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> TeacherPortalStateOut:
        await self._assert_active_user(conn, actor)
        profile_cur = await conn.execute(
            """
            SELECT p.id AS profile_id, p.campus_id, c.name AS campus_name,
                   p.publication_state, p.published_revision_id,
                   p.current_revision_no, p.suspension_reason, p.archive_reason
              FROM campus_private.teacher_profiles AS p
              JOIN campus_private.campuses AS c ON c.id = p.campus_id
             WHERE p.user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        profile = await profile_cur.fetchone()
        if not profile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No teacher profile exists for this account yet.",
            )

        published_rev = None
        if profile["published_revision_id"]:
            published_rev = await self._load_revision_snapshot(
                conn, profile["published_revision_id"]
            )
        if published_rev is None:
            latest_approved_cur = await conn.execute(
                """
                SELECT id
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND review_status IN ('approved', 'not_required')
                 ORDER BY revision_no DESC
                 LIMIT 1
                """,
                (profile["profile_id"],),
            )
            latest_approved = await latest_approved_cur.fetchone()
            if latest_approved:
                published_rev = await self._load_revision_snapshot(
                    conn, latest_approved["id"]
                )

        active_req_cur = await conn.execute(
            """
            SELECT id
              FROM campus_private.teacher_profile_revisions
             WHERE profile_id = %s
               AND revision_kind = 'sensitive_change_request'
               AND review_status IN ('draft', 'pending_review')
             ORDER BY created_at DESC
            """,
            (profile["profile_id"],),
        )
        active_req_rows = await active_req_cur.fetchall()
        active_sensitive_requests: list[RevisionSnapshotOut] = []
        for req_row in active_req_rows:
            loaded = await self._load_revision_snapshot(conn, req_row["id"])
            if loaded is not None:
                active_sensitive_requests.append(loaded)
        active_sensitive_request = (
            active_sensitive_requests[0] if active_sensitive_requests else None
        )

        history_cur = await conn.execute(
            """
            SELECT id
              FROM campus_private.teacher_profile_revisions
             WHERE profile_id = %s
               AND revision_kind = 'sensitive_change_request'
             ORDER BY created_at DESC
             LIMIT 25
            """,
            (profile["profile_id"],),
        )
        sensitive_request_history: list[RevisionSnapshotOut] = []
        for h_row in await history_cur.fetchall():
            loaded = await self._load_revision_snapshot(conn, h_row["id"])
            if loaded is not None:
                sensitive_request_history.append(loaded)

        reviews_cur = await conn.execute(
            """
            SELECT id, revision_id, decision, teacher_message, reviewed_at
              FROM campus_private.profile_review_events
             WHERE profile_id = %s
             ORDER BY reviewed_at DESC
             LIMIT 10
            """,
            (profile["profile_id"],),
        )
        recent_reviews = [
            ProfileReviewTeacherOut.model_validate(r)
            for r in await reviews_cur.fetchall()
        ]

        contact_cur = await conn.execute(
            """
            SELECT contact_email, contact_phone, updated_at
              FROM campus_private.teacher_private_contacts
             WHERE profile_id = %s
            """,
            (profile["profile_id"],),
        )
        contact_row = await contact_cur.fetchone()
        private_contact = (
            PrivateContactOut.model_validate(contact_row)
            if contact_row
            else PrivateContactOut()
        )

        rooms_cur = await conn.execute(
            """
            SELECT r.id, r.building_id, b.name AS building_name,
                   r.room_code, r.floor_label, r.public_label, r.room_type, r.is_active
              FROM campus_private.rooms AS r
              JOIN campus_private.buildings AS b ON b.id = r.building_id
             WHERE r.campus_id = %s
               AND r.is_active = true
               AND b.is_active = true
             ORDER BY lower(btrim(b.name)) ASC, lower(btrim(r.room_code)) ASC
            """,
            (profile["campus_id"],),
        )
        available_rooms = [
            RoomOptionOut.model_validate(r) for r in await rooms_cur.fetchall()
        ]

        return TeacherPortalStateOut(
            profile_id=profile["profile_id"],
            campus_id=profile["campus_id"],
            campus_name=profile["campus_name"],
            publication_state=profile["publication_state"],
            published_revision_id=profile["published_revision_id"],
            current_revision_no=profile["current_revision_no"],
            suspension_reason=profile["suspension_reason"],
            archive_reason=profile["archive_reason"],
            published_revision=published_rev,
            active_sensitive_request=active_sensitive_request,
            active_sensitive_requests=active_sensitive_requests,
            sensitive_request_history=sensitive_request_history,
            recent_reviews=recent_reviews,
            private_contact=private_contact,
            available_rooms=available_rooms,
        )

    async def publish_direct_changes(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: DirectPublicationRequest,
    ) -> TeacherPortalStateOut:
        await self._assert_active_user(conn, actor)
        try:
            profile_cur = await conn.execute(
                """
                SELECT id, campus_id, publication_state, published_revision_id,
                       current_revision_no
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                   FOR UPDATE
                """,
                (actor.user_id,),
            )
            profile = await profile_cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )
            if profile["publication_state"] in {"suspended", "archived"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Suspended or archived profiles cannot publish changes.",
                )

            base_cur = await conn.execute(
                """
                SELECT id, full_name, educational_qualifications, profile_photo_object_key
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND id = %s
                   AND review_status IN ('approved', 'not_required')
                """,
                (profile["id"], payload.base_published_revision_id),
            )
            base_row = await base_cur.fetchone()
            if not base_row:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The base revision is stale or invalid. Reload and try again.",
                )

            if (
                profile["published_revision_id"] is not None
                and profile["published_revision_id"] != payload.base_published_revision_id
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Your profile was updated concurrently. Reload before saving.",
                )

            photo_key = payload.profile_photo_object_key
            if photo_key is not None and photo_key != base_row.get("profile_photo_object_key"):
                expected_prefix = f"{actor.user_id}/{profile['id']}/"
                lower_key = photo_key.lower()
                if (
                    ".." in photo_key
                    or "://" in photo_key
                    or "\\" in photo_key
                    or not photo_key.startswith(expected_prefix)
                    or Path(lower_key).suffix not in {".jpg", ".jpeg", ".png", ".webp"}
                ):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Invalid profile photo object key for this teacher profile.",
                    )

            next_rev_no = int(profile["current_revision_no"]) + 1
            rev_cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_profile_revisions (
                  profile_id, campus_id, revision_no, submitted_by, submitted_at,
                  revision_kind, review_status, base_published_revision_id,
                  changed_sensitive_fields, full_name, educational_qualifications,
                  biography, employment_information, teaching_interests,
                  profile_photo_object_key, office_room_id, department_id, designation_id
                ) VALUES (
                  %s, %s, %s, %s, now(),
                  'direct_publication', 'not_required', %s,
                  ARRAY[]::text[], %s, %s,
                  %s, %s, %s,
                  %s, %s, %s, %s
                )
                RETURNING id
                """,
                (
                    profile["id"],
                    profile["campus_id"],
                    next_rev_no,
                    actor.user_id,
                    payload.base_published_revision_id,
                    base_row["full_name"],
                    base_row["educational_qualifications"],
                    payload.biography,
                    payload.employment_information,
                    payload.teaching_interests,
                    payload.profile_photo_object_key,
                    payload.office_room_id,
                    payload.department_id,
                    payload.designation_id,
                ),
            )
            new_rev = await rev_cur.fetchone()
            assert new_rev is not None
            new_rev_id = new_rev["id"]

            deduped_subjects = list(dict.fromkeys(payload.subject_ids))
            for subj_id in deduped_subjects:
                await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_revision_subjects (
                      revision_id, campus_id, subject_id, is_primary
                    ) VALUES (%s, %s, %s, %s)
                    """,
                    (
                        new_rev_id,
                        profile["campus_id"],
                        subj_id,
                        subj_id == payload.primary_subject_id,
                    ),
                )

            await conn.execute(
                """
                UPDATE campus_private.teacher_profiles
                   SET published_revision_id = CASE
                         WHEN publication_state = 'published' THEN %s
                         ELSE published_revision_id
                       END,
                       current_revision_no = %s,
                       updated_at = now()
                 WHERE id = %s
                """,
                (new_rev_id, next_rev_no, profile["id"]),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return await self.get_teacher_portal_state(conn, actor)

    async def set_visibility(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        target_state: str,
    ) -> TeacherPortalStateOut:
        await self._assert_active_user(conn, actor)
        try:
            profile_cur = await conn.execute(
                """
                SELECT id, publication_state
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                   FOR UPDATE
                """,
                (actor.user_id,),
            )
            profile = await profile_cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )
            if profile["publication_state"] in {"suspended", "archived"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Suspended or archived profiles cannot change visibility.",
                )

            if target_state == "published":
                latest_cur = await conn.execute(
                    """
                    SELECT id
                      FROM campus_private.teacher_profile_revisions
                     WHERE profile_id = %s
                       AND review_status IN ('approved', 'not_required')
                     ORDER BY revision_no DESC
                     LIMIT 1
                    """,
                    (profile["id"],),
                )
                latest_rev = await latest_cur.fetchone()
                if not latest_rev:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="No approved profile snapshot is available to publish.",
                    )
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'published',
                           published_revision_id = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (latest_rev["id"], profile["id"]),
                )
            else:
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'unpublished',
                           published_revision_id = NULL,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (profile["id"],),
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_portal_state(conn, actor)

    async def upsert_sensitive_request(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: SensitiveChangeRequestUpsert,
    ) -> TeacherPortalStateOut:
        try:
            profile_cur = await conn.execute(
                """
                SELECT id, campus_id, publication_state, published_revision_id,
                       current_revision_no
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                   FOR UPDATE
                """,
                (actor.user_id,),
            )
            profile = await profile_cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )
            if profile["publication_state"] == "archived":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Archived profiles cannot submit sensitive change requests.",
                )

            base_cur = await conn.execute(
                """
                SELECT id, full_name, educational_qualifications, biography,
                       employment_information, teaching_interests,
                       profile_photo_object_key, office_room_id, department_id,
                       designation_id
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND id = %s
                   AND review_status IN ('approved', 'not_required')
                """,
                (profile["id"], payload.base_published_revision_id),
            )
            base_row = await base_cur.fetchone()
            if not base_row:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The base revision is stale or invalid.",
                )

            changed: list[str] = []
            if payload.full_name != base_row["full_name"]:
                changed.append("full_name")
            if payload.educational_qualifications != base_row["educational_qualifications"]:
                changed.append("educational_qualifications")

            if not changed:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="At least one sensitive field (Full Name or Educational Qualifications) must change.",
                )

            existing_cur = await conn.execute(
                """
                SELECT id, review_status
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND revision_kind = 'sensitive_change_request'
                   AND review_status IN ('draft', 'pending_review')
                 LIMIT 1
                   FOR UPDATE
                """,
                (profile["id"],),
            )
            existing = await existing_cur.fetchone()
            new_status = "pending_review" if payload.submit_now else "draft"

            if existing:
                if existing["review_status"] == "pending_review":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="A sensitive change request is already pending admin review.",
                    )
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profile_revisions
                       SET base_published_revision_id = %s,
                           changed_sensitive_fields = %s,
                           full_name = %s,
                           educational_qualifications = %s,
                           review_status = %s,
                           submitted_by = CASE WHEN %s THEN %s ELSE NULL END,
                           submitted_at = CASE WHEN %s THEN now() ELSE NULL END
                     WHERE id = %s
                    """,
                    (
                        payload.base_published_revision_id,
                        changed,
                        payload.full_name,
                        payload.educational_qualifications,
                        new_status,
                        payload.submit_now,
                        actor.user_id,
                        payload.submit_now,
                        existing["id"],
                    ),
                )
            else:
                next_rev_no = int(profile["current_revision_no"]) + 1
                await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_profile_revisions (
                      profile_id, campus_id, revision_no, submitted_by, submitted_at,
                      revision_kind, review_status, base_published_revision_id,
                      changed_sensitive_fields, full_name, educational_qualifications,
                      biography, employment_information, teaching_interests,
                      profile_photo_object_key, office_room_id, department_id,
                      designation_id
                    ) VALUES (
                      %s, %s, %s,
                      CASE WHEN %s THEN %s ELSE NULL END,
                      CASE WHEN %s THEN now() ELSE NULL END,
                      'sensitive_change_request', %s, %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s
                    )
                    """,
                    (
                        profile["id"],
                        profile["campus_id"],
                        next_rev_no,
                        payload.submit_now,
                        actor.user_id,
                        payload.submit_now,
                        new_status,
                        payload.base_published_revision_id,
                        changed,
                        payload.full_name,
                        payload.educational_qualifications,
                        base_row["biography"],
                        base_row["employment_information"],
                        base_row["teaching_interests"],
                        base_row["profile_photo_object_key"],
                        base_row["office_room_id"],
                        base_row["department_id"],
                        base_row["designation_id"],
                    ),
                )
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET current_revision_no = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (next_rev_no, profile["id"]),
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return await self.get_teacher_portal_state(conn, actor)

    async def delete_sensitive_draft(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        revision_id: UUID,
    ) -> TeacherPortalStateOut:
        try:
            cur = await conn.execute(
                """
                DELETE FROM campus_private.teacher_profile_revisions AS r
                 USING campus_private.teacher_profiles AS p
                 WHERE r.id = %s
                   AND r.profile_id = p.id
                   AND p.user_id = %s
                   AND r.revision_kind = 'sensitive_change_request'
                   AND r.review_status = 'draft'
                RETURNING r.id
                """,
                (revision_id, actor.user_id),
            )
            if not await cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Draft sensitive change request not found.",
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_portal_state(conn, actor)

    async def update_private_contact(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: PrivateContactUpdate,
    ) -> PrivateContactOut:
        await self._assert_active_user(conn, actor)
        try:
            profile_cur = await conn.execute(
                """
                SELECT id, campus_id
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                """,
                (actor.user_id,),
            )
            profile = await profile_cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )

            cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_private_contacts (
                  profile_id, campus_id, contact_email, contact_phone
                ) VALUES (%s, %s, %s, %s)
                ON CONFLICT (profile_id) DO UPDATE
                  SET contact_email = EXCLUDED.contact_email,
                      contact_phone = EXCLUDED.contact_phone,
                      updated_at = now()
                RETURNING contact_email, contact_phone, updated_at
                """,
                (
                    profile["id"],
                    profile["campus_id"],
                    payload.contact_email,
                    payload.contact_phone,
                ),
            )
            row = await cur.fetchone()
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        assert row is not None
        return PrivateContactOut.model_validate(row)

    async def upsert_per_field_sensitive_request(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: PerFieldSensitiveRequestUpsert,
    ) -> TeacherPortalStateOut:
        await self._assert_active_user(conn, actor)
        try:
            profile_cur = await conn.execute(
                """
                SELECT id, campus_id, publication_state, current_revision_no
                  FROM campus_private.teacher_profiles
                 WHERE user_id = %s
                   FOR UPDATE
                """,
                (actor.user_id,),
            )
            profile = await profile_cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )
            if profile["publication_state"] == "archived":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Archived profiles cannot submit sensitive change requests.",
                )

            base_cur = await conn.execute(
                """
                SELECT id, full_name, educational_qualifications, biography,
                       employment_information, teaching_interests,
                       profile_photo_object_key, office_room_id, department_id,
                       designation_id
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND id = %s
                   AND review_status IN ('approved', 'not_required')
                """,
                (profile["id"], payload.base_published_revision_id),
            )
            base_row = await base_cur.fetchone()
            if not base_row:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The base revision is stale or invalid.",
                )

            current_val = base_row[payload.field_name]
            if payload.proposed_value == current_val:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Proposed value for {payload.field_name} must differ from current published value.",
                )

            full_name_val = (
                payload.proposed_value
                if payload.field_name == "full_name"
                else base_row["full_name"]
            )
            quals_val = (
                payload.proposed_value
                if payload.field_name == "educational_qualifications"
                else base_row["educational_qualifications"]
            )

            existing_cur = await conn.execute(
                """
                SELECT id, review_status
                  FROM campus_private.teacher_profile_revisions
                 WHERE profile_id = %s
                   AND revision_kind = 'sensitive_change_request'
                   AND changed_sensitive_fields = %s
                   AND review_status IN ('draft', 'pending_review')
                 LIMIT 1
                   FOR UPDATE
                """,
                (profile["id"], [payload.field_name]),
            )
            existing = await existing_cur.fetchone()
            new_status = "pending_review" if payload.submit_now else "draft"

            if existing:
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profile_revisions
                       SET base_published_revision_id = %s,
                           full_name = %s,
                           educational_qualifications = %s,
                           review_status = %s,
                           request_version = request_version + 1,
                           submitted_by = CASE WHEN %s THEN %s ELSE NULL END,
                           submitted_at = CASE WHEN %s THEN now() ELSE NULL END
                     WHERE id = %s
                       AND review_status IN ('draft', 'pending_review')
                    """,
                    (
                        payload.base_published_revision_id,
                        full_name_val,
                        quals_val,
                        new_status,
                        payload.submit_now,
                        actor.user_id,
                        payload.submit_now,
                        existing["id"],
                    ),
                )
            else:
                next_rev_no = int(profile["current_revision_no"]) + 1
                await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_profile_revisions (
                      profile_id, campus_id, revision_no, submitted_by, submitted_at,
                      revision_kind, review_status, base_published_revision_id,
                      changed_sensitive_fields, full_name, educational_qualifications,
                      biography, employment_information, teaching_interests,
                      profile_photo_object_key, office_room_id, department_id,
                      designation_id
                    ) VALUES (
                      %s, %s, %s,
                      CASE WHEN %s THEN %s ELSE NULL END,
                      CASE WHEN %s THEN now() ELSE NULL END,
                      'sensitive_change_request', %s, %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s
                    )
                    """,
                    (
                        profile["id"],
                        profile["campus_id"],
                        next_rev_no,
                        payload.submit_now,
                        actor.user_id,
                        payload.submit_now,
                        new_status,
                        payload.base_published_revision_id,
                        [payload.field_name],
                        full_name_val,
                        quals_val,
                        base_row["biography"],
                        base_row["employment_information"],
                        base_row["teaching_interests"],
                        base_row["profile_photo_object_key"],
                        base_row["office_room_id"],
                        base_row["department_id"],
                        base_row["designation_id"],
                    ),
                )
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET current_revision_no = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (next_rev_no, profile["id"]),
                )

            if payload.submit_now:
                await record_notification(
                    conn,
                    recipient_user_id=actor.user_id,
                    event_type="sensitive_request_submitted",
                    subject=f"Sensitive change submitted: {payload.field_name}",
                    body_preview="Your sensitive change request is queued for campus administrator review.",
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return await self.get_teacher_portal_state(conn, actor)

    async def cancel_sensitive_request(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        revision_id: UUID,
    ) -> TeacherPortalStateOut:
        await self._assert_active_user(conn, actor)
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.teacher_profile_revisions AS r
                   SET review_status = 'cancelled'
                  FROM campus_private.teacher_profiles AS p
                 WHERE r.id = %s
                   AND r.profile_id = p.id
                   AND p.user_id = %s
                   AND r.revision_kind = 'sensitive_change_request'
                   AND r.review_status IN ('draft', 'pending_review')
                RETURNING r.id
                """,
                (revision_id, actor.user_id),
            )
            if not await cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Active sensitive change request not found.",
                )
            await record_notification(
                conn,
                recipient_user_id=actor.user_id,
                event_type="sensitive_request_cancelled",
                subject="Sensitive change request cancelled",
                body_preview="Your pending sensitive change request was cancelled before review.",
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return await self.get_teacher_portal_state(conn, actor)

    async def stage_photo(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: PhotoStageRequest,
    ) -> PhotoStageResponse:
        profile_cur = await conn.execute(
            """
            SELECT id, campus_id, publication_state
              FROM campus_private.teacher_profiles
             WHERE user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        profile = await profile_cur.fetchone()
        if not profile:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An approved teacher profile is required to upload a photo.",
            )
        if profile["publication_state"] in {"suspended", "archived"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Suspended or archived profiles cannot upload photos.",
            )

        ext = Path(payload.filename).suffix.lower()
        if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
            ext = {
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
            }[payload.content_type]

        bucket = settings.STORAGE_PHOTOS_BUCKET.strip("/") or "faculty-photos"
        # First path segment MUST equal auth.uid() to match Supabase Storage RLS.
        object_key = f"{actor.user_id}/{profile['id']}/{uuid4().hex}{ext}"
        public_url: str | None = None
        if settings.STORAGE_PUBLIC_BASE_URL:
            public_url = f"{settings.STORAGE_PUBLIC_BASE_URL.rstrip('/')}/{object_key}"
        elif settings.SUPABASE_URL:
            public_url = (
                f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/public/"
                f"{bucket}/{object_key}"
            )
        return PhotoStageResponse(
            object_key=object_key,
            bucket=bucket,
            content_type=payload.content_type,
            public_url=public_url,
        )

    async def list_my_closure_requests(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> list[ClosureRequestOut]:
        cur = await conn.execute(
            """
            SELECT id, user_id, campus_id, profile_id, status, email_confirmed_at,
                   reason, requested_at, cancelled_at, reviewed_by, reviewed_at,
                   reviewer_message
              FROM campus_private.account_closure_requests
             WHERE user_id = %s
             ORDER BY requested_at DESC
            """,
            (actor.user_id,),
        )
        return [ClosureRequestOut.model_validate(r) for r in await cur.fetchall()]

    async def submit_closure_request(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        payload: ClosureRequestCreate,
        request_id: UUID,
    ) -> ClosureRequestOut:
        if not actor.email_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Verified email confirmation is required to request account closure.",
            )
        await self._assert_active_user(conn, actor)

        profile_cur = await conn.execute(
            """
            SELECT id, campus_id
              FROM campus_private.teacher_profiles
             WHERE user_id = %s
             LIMIT 1
            """,
            (actor.user_id,),
        )
        profile = await profile_cur.fetchone()
        if not profile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No teacher profile found for closure request.",
            )

        verified_at = actor.email_verified_at or datetime.now(UTC)
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.account_closure_requests (
                  user_id, campus_id, profile_id, status,
                  email_confirmed_at, reason, request_id
                ) VALUES (%s, %s, %s, 'pending_review', %s, %s, %s)
                RETURNING id, user_id, campus_id, profile_id, status, email_confirmed_at,
                          reason, requested_at, cancelled_at, reviewed_by, reviewed_at,
                          reviewer_message
                """,
                (
                    actor.user_id,
                    profile["campus_id"],
                    profile["id"],
                    verified_at,
                    payload.reason,
                    request_id,
                ),
            )
            row = await cur.fetchone()
            await record_notification(
                conn,
                recipient_user_id=actor.user_id,
                event_type="closure_submitted",
                subject="Account closure request submitted",
                body_preview="Your account closure request is pending campus administrator review.",
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        assert row is not None
        return ClosureRequestOut.model_validate(row)

    async def cancel_closure_request(
        self,
        conn: AsyncDBConnection,
        actor: AuthenticatedActor,
        closure_id: UUID,
    ) -> ClosureRequestOut:
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.account_closure_requests
                   SET status = 'cancelled',
                       cancelled_at = now()
                 WHERE id = %s
                   AND user_id = %s
                   AND status = 'pending_review'
                RETURNING id, user_id, campus_id, profile_id, status, email_confirmed_at,
                          reason, requested_at, cancelled_at, reviewed_by, reviewed_at,
                          reviewer_message
                """,
                (closure_id, actor.user_id),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Pending closure request not found.",
                )
            await record_notification(
                conn,
                recipient_user_id=actor.user_id,
                event_type="closure_cancelled",
                subject="Account closure request cancelled",
                body_preview="Your pending account closure request was cancelled.",
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return ClosureRequestOut.model_validate(row)

    async def list_notifications(
        self, conn: AsyncDBConnection, actor: AuthenticatedActor
    ) -> list[NotificationEventOut]:
        cur = await conn.execute(
            """
            SELECT id, recipient_user_id, event_type, channel, status,
                   subject, body_preview, created_at
              FROM campus_private.notification_events
             WHERE recipient_user_id = %s
             ORDER BY created_at DESC
             LIMIT 30
            """,
            (actor.user_id,),
        )
        return [NotificationEventOut.model_validate(r) for r in await cur.fetchall()]
