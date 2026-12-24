"""Repository for campus administrator queues, lifecycle controls, taxonomy, and audit."""

import hashlib
import json
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor
from app.schemas.portal import (
    AdminAuditEventOut,
    AdminAuditEventPage,
    AdminClosureDecisionRequest,
    AdminProfileReviewDecisionRequest,
    AdminRegistrationDecisionRequest,
    AdminSensitiveReviewQueueItem,
    AdminTaxonomyBundleOut,
    AdminTeacherProfileSummary,
    AdminTeacherStateUpdateRequest,
    BuildingAdminOut,
    BuildingCreateRequest,
    BuildingUpdateRequest,
    BulkInvitationImportRequest,
    BulkInvitationImportResponse,
    BulkInvitationRowResult,
    ClosureRequestOut,
    RegistrationApplicationOut,
    RoomCreateRequest,
    RoomOptionOut,
    RoomUpdateRequest,
    TaxonomyCreateRequest,
    TaxonomyItemAdminOut,
    TaxonomyUpdateRequest,
    TeacherInvitationCreateRequest,
    TeacherInvitationCreateResponse,
    TeacherInvitationOut,
)
from app.utils.notifications import record_notification
from app.utils.pagination import build_pagination_metadata
from app.utils.sql_errors import translate_pg_error


class AdminRepository:
    """Campus-scoped administrative operations with mandatory audit trail."""

    async def _assert_campus_admin(
        self,
        conn: AsyncDBConnection,
        *,
        actor_id: UUID,
        campus_id: UUID,
        mfa_verified: bool = True,
    ) -> None:
        if settings.REQUIRE_PRIVILEGED_MFA and not mfa_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="MFA verification (AAL2) is required for campus administrator actions.",
            )
        cur = await conn.execute(
            """
            SELECT 1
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
            (actor_id, campus_id),
        )
        if not await cur.fetchone():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active campus administrator authority for this campus is required.",
            )

    async def list_registrations(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        status_filter: str | None = None,
    ) -> list[RegistrationApplicationOut]:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        params: list[object] = [campus_id]
        extra_clause = ""
        if status_filter and status_filter.strip():
            extra_clause = "AND a.status = %s"
            params.append(status_filter.strip())

        cur = await conn.execute(
            f"""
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
             WHERE a.campus_id = %s
               {extra_clause}
             ORDER BY
               CASE WHEN a.status = 'pending_approval' THEN 0 ELSE 1 END ASC,
               a.submitted_at ASC NULLS LAST,
               a.created_at DESC
            """,
            tuple(params),
        )
        return [
            RegistrationApplicationOut.model_validate(row)
            for row in await cur.fetchall()
        ]

    async def decide_registration(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        application_id: UUID,
        payload: AdminRegistrationDecisionRequest,
        request_id: UUID,
    ) -> RegistrationApplicationOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )

        if payload.decision == "rejected" and (
            not payload.teacher_message or not payload.teacher_message.strip()
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A teacher-facing message is required when rejecting an application.",
            )

        try:
            app_cur = await conn.execute(
                """
                SELECT a.id, a.user_id, a.campus_id, c.name AS campus_name,
                       a.status, a.email_verified_at, a.submitted_at,
                       a.initial_full_name, a.initial_educational_qualifications,
                       a.supersedes_application_id
                  FROM campus_private.teacher_registration_applications AS a
                  JOIN campus_private.campuses AS c ON c.id = a.campus_id
                 WHERE a.id = %s
                   AND a.campus_id = %s
                   FOR UPDATE OF a
                """,
                (application_id, campus_id),
            )
            application = await app_cur.fetchone()
            if not application:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Registration application not found.",
                )
            if application["user_id"] == actor.user_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Administrators cannot review their own registration application.",
                )
            if application["status"] != "pending_approval":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Only pending-approval applications can be decided.",
                )

            resulting_profile_id: UUID | None = None
            resulting_revision_id: UUID | None = None

            if payload.decision == "approved":
                profile_cur = await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_profiles (
                      user_id, campus_id, registration_application_id,
                      publication_state, current_revision_no
                    ) VALUES (%s, %s, %s, 'unpublished', 1)
                    RETURNING id
                    """,
                    (application["user_id"], campus_id, application_id),
                )
                profile_row = await profile_cur.fetchone()
                assert profile_row is not None
                resulting_profile_id = profile_row["id"]

                rev_cur = await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_profile_revisions (
                      profile_id, campus_id, revision_no, submitted_by, submitted_at,
                      revision_kind, review_status, base_published_revision_id,
                      changed_sensitive_fields, full_name, educational_qualifications
                    ) VALUES (
                      %s, %s, 1, %s, now(),
                      'registration_initial', 'approved', NULL,
                      ARRAY[]::text[], %s, %s
                    )
                    RETURNING id
                    """,
                    (
                        resulting_profile_id,
                        campus_id,
                        application["user_id"],
                        application["initial_full_name"],
                        application["initial_educational_qualifications"],
                    ),
                )
                rev_row = await rev_cur.fetchone()
                assert rev_row is not None
                resulting_revision_id = rev_row["id"]

                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'published',
                           published_revision_id = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (resulting_revision_id, resulting_profile_id),
                )
                audit_action = "teacher_registration_approved"
            else:
                audit_action = "teacher_registration_rejected"

            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data, reason
                ) VALUES (
                  %s, %s, %s, 'teacher_registration_application', %s,
                  %s, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    audit_action,
                    application_id,
                    request_id,
                    json.dumps(
                        {
                            "decision": payload.decision,
                            "applicant_user_id": str(application["user_id"]),
                            "resulting_profile_id": (
                                str(resulting_profile_id)
                                if resulting_profile_id
                                else None
                            ),
                        }
                    ),
                    payload.teacher_message,
                ),
            )

            await conn.execute(
                """
                INSERT INTO campus_private.teacher_registration_review_events (
                  application_id, applicant_user_id, campus_id,
                  administrator_user_id, decision, teacher_message, internal_notes,
                  request_id, resulting_profile_id, resulting_revision_id
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    application_id,
                    application["user_id"],
                    campus_id,
                    actor.user_id,
                    payload.decision,
                    payload.teacher_message,
                    payload.internal_notes,
                    request_id,
                    resulting_profile_id,
                    resulting_revision_id,
                ),
            )

            await conn.execute(
                """
                UPDATE campus_private.teacher_registration_applications
                   SET status = %s,
                       updated_at = now()
                 WHERE id = %s
                """,
                (payload.decision, application_id),
            )

            if payload.decision == "approved":
                await conn.execute(
                    """
                    INSERT INTO campus_private.user_role_assignments (
                      user_id, role_key, campus_id, assigned_by, assignment_reason
                    ) VALUES (
                      %s, 'teacher', %s, %s, 'Approved teacher registration application'
                    )
                    ON CONFLICT (user_id, role_key, campus_id)
                      WHERE revoked_at IS NULL AND campus_id IS NOT NULL
                    DO NOTHING
                    """,
                    (application["user_id"], campus_id, actor.user_id),
                )
            await record_notification(
                conn,
                recipient_user_id=application["user_id"],
                event_type="registration_decision",
                subject=f"Teacher registration {payload.decision}",
                body_preview=payload.teacher_message
                or f"Your teacher registration application was {payload.decision}.",
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        updated_cur = await conn.execute(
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
             WHERE a.id = %s
            """,
            (application_id,),
        )
        updated = await updated_cur.fetchone()
        assert updated is not None
        return RegistrationApplicationOut.model_validate(updated)

    async def list_pending_profile_reviews(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> list[AdminSensitiveReviewQueueItem]:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        cur = await conn.execute(
            """
            SELECT r.id AS revision_id,
                   r.profile_id,
                   p.user_id AS profile_owner_user_id,
                   r.campus_id,
                   r.changed_sensitive_fields,
                   r.request_version,
                   COALESCE(pub.full_name, base.full_name) AS current_full_name,
                   r.full_name AS requested_full_name,
                   COALESCE(pub.educational_qualifications, base.educational_qualifications)
                     AS current_educational_qualifications,
                   r.educational_qualifications AS requested_educational_qualifications,
                   r.submitted_at
              FROM campus_private.teacher_profile_revisions AS r
              JOIN campus_private.teacher_profiles AS p ON p.id = r.profile_id
              LEFT JOIN campus_private.teacher_profile_revisions AS pub
                ON pub.id = p.published_revision_id
              LEFT JOIN campus_private.teacher_profile_revisions AS base
                ON base.id = r.base_published_revision_id
             WHERE r.campus_id = %s
               AND r.revision_kind = 'sensitive_change_request'
               AND r.review_status = 'pending_review'
             ORDER BY r.submitted_at ASC, r.id ASC
            """,
            (campus_id,),
        )
        return [
            AdminSensitiveReviewQueueItem.model_validate(row)
            for row in await cur.fetchall()
        ]

    async def decide_profile_review(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        revision_id: UUID,
        payload: AdminProfileReviewDecisionRequest,
        request_id: UUID,
    ) -> dict[str, object]:
        await self._assert_campus_admin(
            conn, actor_id=actor.user_id, campus_id=campus_id, mfa_verified=actor.mfa_verified
        )

        if payload.decision in {"rejected", "changes_requested"} and (
            not payload.teacher_message or not payload.teacher_message.strip()
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A teacher-facing message is required when rejecting or requesting changes.",
            )

        try:
            rev_cur = await conn.execute(
                """
                SELECT r.id, r.profile_id, r.campus_id, r.revision_kind,
                       r.review_status, r.changed_sensitive_fields,
                       r.request_version,
                       r.full_name, r.educational_qualifications,
                       r.base_published_revision_id,
                       p.user_id AS owner_user_id,
                       p.published_revision_id,
                       p.current_revision_no,
                       p.publication_state
                  FROM campus_private.teacher_profile_revisions AS r
                  JOIN campus_private.teacher_profiles AS p ON p.id = r.profile_id
                 WHERE r.id = %s
                   AND r.campus_id = %s
                   FOR UPDATE OF r, p
                """,
                (revision_id, campus_id),
            )
            req_rev = await rev_cur.fetchone()
            if not req_rev:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Sensitive profile change request not found.",
                )
            if req_rev["owner_user_id"] == actor.user_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Administrators cannot review their own profile changes.",
                )
            if (
                req_rev["revision_kind"] != "sensitive_change_request"
                or req_rev["review_status"] != "pending_review"
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Only pending sensitive change requests can be reviewed.",
                )
            if (
                payload.expected_request_version is not None
                and int(req_rev.get("request_version") or 1) != payload.expected_request_version
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This sensitive change request was edited concurrently. Reload before deciding.",
                )

            merged_rev_id: UUID | None = None
            if payload.decision == "approved":
                latest_ref_id = (
                    req_rev["published_revision_id"]
                    or req_rev["base_published_revision_id"]
                )
                latest_cur = await conn.execute(
                    """
                    SELECT id, full_name, educational_qualifications, biography,
                           employment_information, teaching_interests,
                           profile_photo_object_key, office_room_id,
                           department_id, designation_id
                      FROM campus_private.teacher_profile_revisions
                     WHERE id = %s
                    """,
                    (latest_ref_id,),
                )
                latest = await latest_cur.fetchone()
                if not latest:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Cannot resolve base published snapshot for merge.",
                    )

                changed_fields = list(req_rev["changed_sensitive_fields"] or [])
                base_cur = await conn.execute(
                    """
                    SELECT full_name, educational_qualifications
                      FROM campus_private.teacher_profile_revisions
                     WHERE id = %s
                    """,
                    (req_rev["base_published_revision_id"],),
                )
                base_row = await base_cur.fetchone()
                if base_row and (
                    (
                        "full_name" in changed_fields
                        and base_row["full_name"] != latest["full_name"]
                    )
                    or (
                        "educational_qualifications" in changed_fields
                        and base_row["educational_qualifications"]
                        != latest["educational_qualifications"]
                    )
                ):
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail="Stale sensitive-change request: the same field was updated after submission.",
                        )

                merged_full_name = (
                    req_rev["full_name"]
                    if "full_name" in changed_fields
                    else latest["full_name"]
                )
                merged_quals = (
                    req_rev["educational_qualifications"]
                    if "educational_qualifications" in changed_fields
                    else latest["educational_qualifications"]
                )

                next_rev_no = int(req_rev["current_revision_no"]) + 1
                merged_cur = await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_profile_revisions (
                      profile_id, campus_id, revision_no, submitted_by, submitted_at,
                      revision_kind, review_status, base_published_revision_id,
                      changed_sensitive_fields, full_name, educational_qualifications,
                      biography, employment_information, teaching_interests,
                      profile_photo_object_key, office_room_id, department_id,
                      designation_id
                    ) VALUES (
                      %s, %s, %s, %s, now(),
                      'sensitive_merge_publication', 'approved', %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s, %s, %s,
                      %s
                    )
                    RETURNING id
                    """,
                    (
                        req_rev["profile_id"],
                        campus_id,
                        next_rev_no,
                        req_rev["owner_user_id"],
                        latest["id"],
                        changed_fields,
                        merged_full_name,
                        merged_quals,
                        latest["biography"],
                        latest["employment_information"],
                        latest["teaching_interests"],
                        latest["profile_photo_object_key"],
                        latest["office_room_id"],
                        latest["department_id"],
                        latest["designation_id"],
                    ),
                )
                merged_row = await merged_cur.fetchone()
                assert merged_row is not None
                merged_rev_id = merged_row["id"]

                await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_revision_subjects (
                      revision_id, campus_id, subject_id, is_primary
                    )
                    SELECT %s, campus_id, subject_id, is_primary
                      FROM campus_private.teacher_revision_subjects
                     WHERE revision_id = %s
                    """,
                    (merged_rev_id, latest["id"]),
                )

                # Never alter publication_state (e.g., suspended remains suspended)
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET current_revision_no = %s,
                           published_revision_id = CASE
                             WHEN published_revision_id IS NOT NULL THEN %s
                             ELSE NULL
                           END,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (next_rev_no, merged_rev_id, req_rev["profile_id"]),
                )

            audit_action = {
                "approved": "profile_review_approved",
                "rejected": "profile_review_rejected",
                "changes_requested": "profile_review_changes_requested",
            }[payload.decision]

            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data, reason
                ) VALUES (
                  %s, %s, %s, 'teacher_profile_revision', %s,
                  %s, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    audit_action,
                    revision_id,
                    request_id,
                    json.dumps(
                        {
                            "decision": payload.decision,
                            "profile_id": str(req_rev["profile_id"]),
                            "resulting_merged_revision_id": (
                                str(merged_rev_id) if merged_rev_id else None
                            ),
                        }
                    ),
                    payload.teacher_message,
                ),
            )

            await conn.execute(
                """
                INSERT INTO campus_private.profile_review_events (
                  profile_id, campus_id, revision_id, reviewer_user_id,
                  profile_owner_user_id, decision, teacher_message,
                  internal_notes, correlation_id, resulting_merged_revision_id
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    req_rev["profile_id"],
                    campus_id,
                    revision_id,
                    actor.user_id,
                    req_rev["owner_user_id"],
                    payload.decision,
                    payload.teacher_message,
                    payload.internal_notes,
                    request_id,
                    merged_rev_id,
                ),
            )

            await conn.execute(
                """
                UPDATE campus_private.teacher_profile_revisions
                   SET review_status = %s
                 WHERE id = %s
                """,
                (payload.decision, revision_id),
            )
            await record_notification(
                conn,
                recipient_user_id=req_rev["owner_user_id"],
                event_type="sensitive_request_decided",
                subject=f"Sensitive profile request {payload.decision}",
                body_preview=payload.teacher_message
                or f"Your sensitive profile update was {payload.decision}.",
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return {
            "revision_id": str(revision_id),
            "decision": payload.decision,
            "resulting_merged_revision_id": str(merged_rev_id) if merged_rev_id else None,
        }

    async def list_campus_teachers(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> list[AdminTeacherProfileSummary]:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        cur = await conn.execute(
            """
            SELECT p.id AS profile_id, p.user_id, p.campus_id,
                   p.publication_state, p.published_revision_id,
                   p.current_revision_no,
                   COALESCE(pub.full_name, latest.full_name) AS full_name,
                   d.name AS department_name,
                   g.name AS designation_name,
                   p.suspension_reason, p.archive_reason, p.updated_at
              FROM campus_private.teacher_profiles AS p
              LEFT JOIN campus_private.teacher_profile_revisions AS pub
                ON pub.id = p.published_revision_id
              LEFT JOIN LATERAL (
                SELECT r.full_name, r.department_id, r.designation_id
                  FROM campus_private.teacher_profile_revisions AS r
                 WHERE r.profile_id = p.id
                   AND r.review_status IN ('approved', 'not_required')
                 ORDER BY r.revision_no DESC
                 LIMIT 1
              ) AS latest ON true
              LEFT JOIN campus_private.departments AS d
                ON d.id = COALESCE(pub.department_id, latest.department_id)
              LEFT JOIN campus_private.designations AS g
                ON g.id = COALESCE(pub.designation_id, latest.designation_id)
             WHERE p.campus_id = %s
             ORDER BY lower(btrim(COALESCE(pub.full_name, latest.full_name, ''))) ASC,
                      p.created_at ASC
            """,
            (campus_id,),
        )
        return [
            AdminTeacherProfileSummary.model_validate(row)
            for row in await cur.fetchall()
        ]

    async def update_teacher_state(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        profile_id: UUID,
        payload: AdminTeacherStateUpdateRequest,
        request_id: UUID,
    ) -> AdminTeacherProfileSummary:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                SELECT id, publication_state, published_revision_id
                  FROM campus_private.teacher_profiles
                 WHERE id = %s AND campus_id = %s
                   FOR UPDATE
                """,
                (profile_id, campus_id),
            )
            profile = await cur.fetchone()
            if not profile:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Teacher profile not found.",
                )

            if payload.action == "suspended":
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'suspended',
                           suspended_at = now(),
                           suspension_reason = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (payload.reason, profile_id),
                )
                audit_action = "profile_suspended"
            elif payload.action == "reinstated":
                if profile["publication_state"] != "suspended":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Only suspended profiles can be reinstated.",
                    )
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'published',
                           suspended_at = NULL,
                           suspension_reason = NULL,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (profile_id,),
                )
                audit_action = "profile_reinstated"
            else:
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_profiles
                       SET publication_state = 'archived',
                           suspended_at = NULL,
                           suspension_reason = NULL,
                           archived_at = now(),
                           archive_reason = %s,
                           updated_at = now()
                     WHERE id = %s
                    """,
                    (payload.reason, profile_id),
                )
                audit_action = "profile_archived"

            await conn.execute(
                """
                INSERT INTO campus_private.teacher_profile_state_events (
                  profile_id, campus_id, actor_user_id, action, reason, request_id
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    profile_id,
                    campus_id,
                    actor.user_id,
                    payload.action,
                    payload.reason,
                    request_id,
                ),
            )

            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, before_data, after_data, reason
                ) VALUES (
                  %s, %s, %s, 'teacher_profile', %s,
                  %s, %s::jsonb, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    audit_action,
                    profile_id,
                    request_id,
                    json.dumps({"publication_state": profile["publication_state"]}),
                    json.dumps({"action": payload.action}),
                    payload.reason,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        teachers = await self.list_campus_teachers(
            conn, actor=actor, campus_id=campus_id
        )
        for t in teachers:
            if t.profile_id == profile_id:
                return t
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Teacher profile not found after update.",
        )

    async def get_admin_taxonomy(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> AdminTaxonomyBundleOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        dept_cur = await conn.execute(
            """
            SELECT id, campus_id, name, code, description, is_active
              FROM campus_private.departments
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus_id,),
        )
        desig_cur = await conn.execute(
            """
            SELECT id, campus_id, name, code, is_active
              FROM campus_private.designations
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus_id,),
        )
        subj_cur = await conn.execute(
            """
            SELECT id, campus_id, department_id, name, code, description, is_active
              FROM campus_private.subjects
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus_id,),
        )
        bldg_cur = await conn.execute(
            """
            SELECT id, campus_id, name, code, address, latitude, longitude, is_active
              FROM campus_private.buildings
             WHERE campus_id = %s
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
             WHERE r.campus_id = %s
             ORDER BY lower(btrim(b.name)) ASC, lower(btrim(r.room_code)) ASC
            """,
            (campus_id,),
        )
        return AdminTaxonomyBundleOut(
            departments=[
                TaxonomyItemAdminOut.model_validate(r)
                for r in await dept_cur.fetchall()
            ],
            designations=[
                TaxonomyItemAdminOut.model_validate(r)
                for r in await desig_cur.fetchall()
            ],
            subjects=[
                TaxonomyItemAdminOut.model_validate(r)
                for r in await subj_cur.fetchall()
            ],
            buildings=[
                BuildingAdminOut.model_validate(r) for r in await bldg_cur.fetchall()
            ],
            rooms=[RoomOptionOut.model_validate(r) for r in await room_cur.fetchall()],
        )

    async def _record_taxonomy_audit(
        self,
        conn: AsyncDBConnection,
        *,
        actor_id: UUID,
        campus_id: UUID,
        entity_id: UUID,
        request_id: UUID,
        detail: dict[str, object],
    ) -> None:
        await conn.execute(
            """
            INSERT INTO campus_private.admin_audit_events (
              actor_user_id, campus_id, action, entity_type, entity_id,
              request_id, after_data
            ) VALUES (
              %s, %s, 'taxonomy_changed', 'taxonomy', %s, %s, %s::jsonb
            )
            """,
            (actor_id, campus_id, entity_id, request_id, json.dumps(detail)),
        )

    async def create_department(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: TaxonomyCreateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.departments (campus_id, name, code, description)
                VALUES (%s, %s, %s, %s)
                RETURNING id, campus_id, name, code, description, is_active
                """,
                (campus_id, payload.name, payload.code, payload.description),
            )
            row = await cur.fetchone()
            assert row is not None
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "department", "op": "create", "name": payload.name},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def update_department(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        department_id: UUID,
        payload: TaxonomyUpdateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.departments
                   SET name = COALESCE(%s, name),
                       code = COALESCE(%s, code),
                       description = COALESCE(%s, description),
                       is_active = COALESCE(%s, is_active),
                       updated_at = now()
                 WHERE id = %s AND campus_id = %s
                RETURNING id, campus_id, name, code, description, is_active
                """,
                (
                    payload.name,
                    payload.code,
                    payload.description,
                    payload.is_active,
                    department_id,
                    campus_id,
                ),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Department not found."
                )
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "department", "op": "update", "is_active": row["is_active"]},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def create_designation(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: TaxonomyCreateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.designations (campus_id, name, code)
                VALUES (%s, %s, %s)
                RETURNING id, campus_id, name, code, is_active
                """,
                (campus_id, payload.name, payload.code),
            )
            row = await cur.fetchone()
            assert row is not None
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "designation", "op": "create", "name": payload.name},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def update_designation(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        designation_id: UUID,
        payload: TaxonomyUpdateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.designations
                   SET name = COALESCE(%s, name),
                       code = COALESCE(%s, code),
                       is_active = COALESCE(%s, is_active),
                       updated_at = now()
                 WHERE id = %s AND campus_id = %s
                RETURNING id, campus_id, name, code, is_active
                """,
                (
                    payload.name,
                    payload.code,
                    payload.is_active,
                    designation_id,
                    campus_id,
                ),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Designation not found."
                )
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "designation", "op": "update", "is_active": row["is_active"]},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def create_subject(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: TaxonomyCreateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.subjects (
                  campus_id, department_id, name, code, description
                ) VALUES (%s, %s, %s, %s, %s)
                RETURNING id, campus_id, department_id, name, code, description, is_active
                """,
                (
                    campus_id,
                    payload.department_id,
                    payload.name,
                    payload.code,
                    payload.description,
                ),
            )
            row = await cur.fetchone()
            assert row is not None
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "subject", "op": "create", "name": payload.name},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def update_subject(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        subject_id: UUID,
        payload: TaxonomyUpdateRequest,
        request_id: UUID,
    ) -> TaxonomyItemAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.subjects
                   SET name = COALESCE(%s, name),
                       code = COALESCE(%s, code),
                       description = COALESCE(%s, description),
                       is_active = COALESCE(%s, is_active),
                       updated_at = now()
                 WHERE id = %s AND campus_id = %s
                RETURNING id, campus_id, department_id, name, code, description, is_active
                """,
                (
                    payload.name,
                    payload.code,
                    payload.description,
                    payload.is_active,
                    subject_id,
                    campus_id,
                ),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found."
                )
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "subject", "op": "update", "is_active": row["is_active"]},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return TaxonomyItemAdminOut.model_validate(row)

    async def create_building(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: BuildingCreateRequest,
        request_id: UUID,
    ) -> BuildingAdminOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.buildings (
                  campus_id, name, code, address, latitude, longitude
                ) VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, campus_id, name, code, address, latitude, longitude, is_active
                """,
                (
                    campus_id,
                    payload.name,
                    payload.code,
                    payload.address,
                    payload.latitude,
                    payload.longitude,
                ),
            )
            row = await cur.fetchone()
            assert row is not None
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "building", "op": "create", "name": payload.name},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return BuildingAdminOut.model_validate(row)

    async def update_building(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        building_id: UUID,
        payload: BuildingUpdateRequest,
        request_id: UUID,
    ) -> BuildingAdminOut:
        await self._assert_campus_admin(
            conn, actor_id=actor.user_id, campus_id=campus_id, mfa_verified=actor.mfa_verified
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.buildings
                   SET name = COALESCE(%s, name),
                       code = COALESCE(%s, code),
                       address = COALESCE(%s, address),
                       is_active = COALESCE(%s, is_active),
                       updated_at = now()
                 WHERE id = %s AND campus_id = %s
                RETURNING id, campus_id, name, code, address, latitude, longitude, is_active
                """,
                (
                    payload.name,
                    payload.code,
                    payload.address,
                    payload.is_active,
                    building_id,
                    campus_id,
                ),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Building not found."
                )
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "building", "op": "update", "is_active": row["is_active"]},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        return BuildingAdminOut.model_validate(row)

    async def create_room(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: RoomCreateRequest,
        request_id: UUID,
    ) -> RoomOptionOut:
        await self._assert_campus_admin(
            conn, actor_id=actor.user_id, campus_id=campus_id, mfa_verified=actor.mfa_verified
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.rooms (
                  campus_id, building_id, room_code, floor_label, public_label, room_type
                ) VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, building_id, room_code, floor_label, public_label, room_type, is_active
                """,
                (
                    campus_id,
                    payload.building_id,
                    payload.room_code,
                    payload.floor_label,
                    payload.public_label,
                    payload.room_type,
                ),
            )
            row = await cur.fetchone()
            assert row is not None
            b_cur = await conn.execute(
                "SELECT name FROM campus_private.buildings WHERE id = %s",
                (row["building_id"],),
            )
            b_row = await b_cur.fetchone()
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "room", "op": "create", "room_code": payload.room_code},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        data = dict(row)
        data["building_name"] = b_row["name"] if b_row else ""
        return RoomOptionOut.model_validate(data)

    async def update_room(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        room_id: UUID,
        payload: RoomUpdateRequest,
        request_id: UUID,
    ) -> RoomOptionOut:
        await self._assert_campus_admin(
            conn, actor_id=actor.user_id, campus_id=campus_id, mfa_verified=actor.mfa_verified
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.rooms
                   SET room_code = COALESCE(%s, room_code),
                       floor_label = COALESCE(%s, floor_label),
                       public_label = COALESCE(%s, public_label),
                       room_type = COALESCE(%s, room_type),
                       is_active = COALESCE(%s, is_active),
                       updated_at = now()
                 WHERE id = %s AND campus_id = %s
                RETURNING id, building_id, room_code, floor_label, public_label, room_type, is_active
                """,
                (
                    payload.room_code,
                    payload.floor_label,
                    payload.public_label,
                    payload.room_type,
                    payload.is_active,
                    room_id,
                    campus_id,
                ),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Room not found."
                )
            b_cur = await conn.execute(
                "SELECT name FROM campus_private.buildings WHERE id = %s",
                (row["building_id"],),
            )
            b_row = await b_cur.fetchone()
            await self._record_taxonomy_audit(
                conn,
                actor_id=actor.user_id,
                campus_id=campus_id,
                entity_id=row["id"],
                request_id=request_id,
                detail={"kind": "room", "op": "update", "is_active": row["is_active"]},
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc
        data = dict(row)
        data["building_name"] = b_row["name"] if b_row else ""
        return RoomOptionOut.model_validate(data)

    async def list_audit_events(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminAuditEventPage:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        count_cur = await conn.execute(
            """
            SELECT COUNT(*) AS total
              FROM campus_private.admin_audit_events
             WHERE campus_id = %s
            """,
            (campus_id,),
        )
        total_row = await count_cur.fetchone()
        total = int(total_row["total"]) if total_row else 0
        offset = (page - 1) * page_size

        cur = await conn.execute(
            """
            SELECT id, actor_user_id, campus_id, action, entity_type, entity_id,
                   occurred_at, request_id, before_data, after_data, reason
              FROM campus_private.admin_audit_events
             WHERE campus_id = %s
             ORDER BY occurred_at DESC
             LIMIT %s OFFSET %s
            """,
            (campus_id, page_size, offset),
        )
        rows = await cur.fetchall()
        return AdminAuditEventPage(
            items=[AdminAuditEventOut.model_validate(r) for r in rows],
            pagination=build_pagination_metadata(
                page=page, page_size=page_size, total=total
            ),
        )

    async def list_closure_requests(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> list[ClosureRequestOut]:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        cur = await conn.execute(
            """
            SELECT id, user_id, campus_id, profile_id, status, email_confirmed_at,
                   reason, requested_at, cancelled_at, reviewed_by, reviewed_at,
                   reviewer_message
              FROM campus_private.account_closure_requests
             WHERE campus_id = %s
             ORDER BY
               CASE WHEN status = 'pending_review' THEN 0 ELSE 1 END ASC,
               requested_at ASC
            """,
            (campus_id,),
        )
        return [ClosureRequestOut.model_validate(r) for r in await cur.fetchall()]

    async def decide_closure_request(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        closure_id: UUID,
        payload: AdminClosureDecisionRequest,
        request_id: UUID,
    ) -> ClosureRequestOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                SELECT id, user_id, campus_id, profile_id, status
                  FROM campus_private.account_closure_requests
                 WHERE id = %s AND campus_id = %s
                   FOR UPDATE
                """,
                (closure_id, campus_id),
            )
            req = await cur.fetchone()
            if not req:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Account closure request not found.",
                )
            if req["user_id"] == actor.user_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Administrators cannot review their own closure request.",
                )
            if req["status"] != "pending_review":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Only pending closure requests can be decided.",
                )

            upd_cur = await conn.execute(
                """
                UPDATE campus_private.account_closure_requests
                   SET status = %s,
                       reviewed_by = %s,
                       reviewed_at = now(),
                       reviewer_message = %s
                 WHERE id = %s
                RETURNING id, user_id, campus_id, profile_id, status, email_confirmed_at,
                          reason, requested_at, cancelled_at, reviewed_by, reviewed_at,
                          reviewer_message
                """,
                (payload.decision, actor.user_id, payload.reviewer_message, closure_id),
            )
            updated = await upd_cur.fetchone()

            if payload.decision == "approved":
                if req["profile_id"]:
                    await conn.execute(
                        """
                        UPDATE campus_private.teacher_private_contacts
                           SET contact_email = NULL,
                               contact_phone = NULL,
                               updated_at = now()
                         WHERE profile_id = %s
                        """,
                        (req["profile_id"],),
                    )
                    await conn.execute(
                        """
                        UPDATE campus_private.teacher_profiles
                           SET publication_state = 'unpublished',
                               published_revision_id = NULL,
                               updated_at = now()
                         WHERE id = %s
                           AND publication_state = 'published'
                        """,
                        (req["profile_id"],),
                    )
                    await conn.execute(
                        """
                        UPDATE campus_private.teacher_profile_revisions
                           SET review_status = 'cancelled'
                         WHERE profile_id = %s
                           AND revision_kind = 'sensitive_change_request'
                           AND review_status IN ('draft', 'pending_review')
                        """,
                        (req["profile_id"],),
                    )

                await conn.execute(
                    """
                    UPDATE campus_private.user_role_assignments
                       SET revoked_at = now(),
                           revoked_by = %s
                     WHERE user_id = %s
                       AND role_key = 'teacher'
                       AND revoked_at IS NULL
                    """,
                    (actor.user_id, req["user_id"]),
                )
                await conn.execute(
                    """
                    SELECT campus_private.revoke_campus_admin_on_closure(
                      %s, %s, %s, %s, %s
                    )
                    """,
                    (
                        req["user_id"],
                        actor.user_id,
                        campus_id,
                        payload.reviewer_message,
                        request_id,
                    ),
                )
                await conn.execute(
                    """
                    UPDATE campus_private.app_users
                       SET account_status = 'closed',
                           display_name = 'Closed account',
                           closed_at = now(),
                           anonymized_at = now(),
                           updated_at = now()
                     WHERE id = %s
                       AND account_status = 'active'
                    """,
                    (req["user_id"],),
                )
                await conn.execute(
                    """
                    INSERT INTO campus_private.admin_audit_events (
                      actor_user_id, campus_id, action, entity_type, entity_id,
                      request_id, after_data, reason
                    ) VALUES (
                      %s, %s, 'account_deactivated', 'account', %s,
                      %s, %s::jsonb, %s
                    )
                    """,
                    (
                        actor.user_id,
                        campus_id,
                        req["user_id"],
                        request_id,
                        json.dumps({"closure_request_id": str(closure_id)}),
                        payload.reviewer_message,
                    ),
                )

            await record_notification(
                conn,
                recipient_user_id=req["user_id"],
                event_type="closure_decided",
                subject=f"Account closure request {payload.decision}",
                body_preview=payload.reviewer_message,
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        assert updated is not None
        return ClosureRequestOut.model_validate(updated)

    async def list_teacher_invitations(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
    ) -> list[TeacherInvitationOut]:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        cur = await conn.execute(
            """
            SELECT id, campus_id, invited_email, invited_full_name,
                   CASE
                     WHEN status = 'pending' AND expires_at <= now() THEN 'expired'
                     ELSE status
                   END AS status,
                   notes, invited_by, accepted_user_id, accepted_application_id,
                   expires_at, accepted_at, revoked_at, created_at
              FROM campus_private.teacher_invitations
             WHERE campus_id = %s
             ORDER BY created_at DESC
             LIMIT 100
            """,
            (campus_id,),
        )
        return [TeacherInvitationOut.model_validate(row) for row in await cur.fetchall()]

    async def create_teacher_invitation(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: TeacherInvitationCreateRequest,
        request_id: UUID,
    ) -> TeacherInvitationCreateResponse:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        expires_at = datetime.now(UTC) + timedelta(days=payload.expires_in_days)

        try:
            # Supersede any prior active pending invite for the same email cleanly.
            await conn.execute(
                """
                UPDATE campus_private.teacher_invitations
                   SET status = 'revoked',
                       revoked_at = now(),
                       revoked_by = %s,
                       updated_at = now()
                 WHERE campus_id = %s
                   AND lower(btrim(invited_email)) = %s
                   AND status = 'pending'
                """,
                (actor.user_id, campus_id, payload.invited_email),
            )
            cur = await conn.execute(
                """
                INSERT INTO campus_private.teacher_invitations (
                  campus_id, invited_email, invited_full_name, token_hash,
                  status, notes, invited_by, expires_at
                ) VALUES (
                  %s, %s, %s, %s, 'pending', %s, %s, %s
                )
                RETURNING id, campus_id, invited_email, invited_full_name, status,
                          notes, invited_by, accepted_user_id,
                          accepted_application_id, expires_at, accepted_at,
                          revoked_at, created_at
                """,
                (
                    campus_id,
                    payload.invited_email,
                    payload.invited_full_name,
                    token_hash,
                    payload.notes,
                    actor.user_id,
                    expires_at,
                ),
            )
            row = await cur.fetchone()
            assert row is not None

            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data, reason
                ) VALUES (
                  %s, %s, 'teacher_invitation_created', 'teacher_invitation', %s,
                  %s, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    row["id"],
                    request_id,
                    json.dumps(
                        {
                            "invited_email": payload.invited_email,
                            "expires_in_days": payload.expires_in_days,
                        }
                    ),
                    payload.notes,
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return TeacherInvitationCreateResponse(
            invitation=TeacherInvitationOut.model_validate(row),
            invite_token=raw_token,
        )

    async def bulk_create_teacher_invitations(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: BulkInvitationImportRequest,
        request_id: UUID,
    ) -> BulkInvitationImportResponse:
        import csv
        import io

        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )

        reader = csv.DictReader(io.StringIO(payload.csv_text.lstrip("\ufeff")))
        if not reader.fieldnames:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CSV header row is required (columns: email, full_name, notes).",
            )

        norm_headers = {h.strip().lower(): h for h in reader.fieldnames if h and h.strip()}
        email_col = norm_headers.get("email") or norm_headers.get("invited_email")
        if not email_col:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CSV must include an 'email' (or 'invited_email') column.",
            )
        name_col = (
            norm_headers.get("full_name")
            or norm_headers.get("invited_full_name")
            or norm_headers.get("name")
        )
        notes_col = norm_headers.get("notes")

        parsed_rows: list[BulkInvitationRowResult] = []
        seen_emails: set[str] = set()
        valid_count = 0
        dup_count = 0
        invalid_count = 0
        max_rows = 250

        for idx, raw in enumerate(reader, start=2):
            if idx - 1 > max_rows:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Maximum {max_rows} faculty rows allowed per CSV batch.",
                )
            raw_email = str(raw.get(email_col) or "").strip().lower()
            raw_name = str(raw.get(name_col) or "").strip() if name_col else ""
            raw_notes = str(raw.get(notes_col) or "").strip() if notes_col else ""

            if not raw_email and not raw_name and not raw_notes:
                continue

            local, sep, domain = raw_email.partition("@")
            if (
                not sep
                or not local
                or "." not in domain
                or len(raw_email) < 5
                or len(raw_email) > 320
                or any(ch.isspace() for ch in raw_email)
            ):
                invalid_count += 1
                parsed_rows.append(
                    BulkInvitationRowResult(
                        row_number=idx,
                        invited_email=raw_email or "(empty)",
                        invited_full_name=raw_name[:200] or None,
                        notes=raw_notes[:1000] or None,
                        status="invalid",
                        error="Invalid institutional email address.",
                    )
                )
                continue

            if raw_email in seen_emails:
                dup_count += 1
                parsed_rows.append(
                    BulkInvitationRowResult(
                        row_number=idx,
                        invited_email=raw_email,
                        invited_full_name=raw_name[:200] or None,
                        notes=raw_notes[:1000] or None,
                        status="duplicate",
                        error="Duplicate email inside this CSV file.",
                    )
                )
                continue

            seen_emails.add(raw_email)
            valid_count += 1
            parsed_rows.append(
                BulkInvitationRowResult(
                    row_number=idx,
                    invited_email=raw_email,
                    invited_full_name=raw_name[:200] or None,
                    notes=raw_notes[:1000] or None,
                    status="valid",
                )
            )

        if payload.dry_run or valid_count == 0:
            return BulkInvitationImportResponse(
                dry_run=payload.dry_run,
                total_rows=len(parsed_rows),
                valid_count=valid_count,
                created_count=0,
                duplicate_count=dup_count,
                invalid_count=invalid_count,
                rows=parsed_rows,
            )

        expires_at = datetime.now(UTC) + timedelta(days=payload.expires_in_days)
        created_count = 0
        final_rows: list[BulkInvitationRowResult] = []
        try:
            for item in parsed_rows:
                if item.status != "valid":
                    final_rows.append(item)
                    continue
                raw_token = secrets.token_urlsafe(32)
                token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
                await conn.execute(
                    """
                    UPDATE campus_private.teacher_invitations
                       SET status = 'revoked',
                           revoked_at = now(),
                           revoked_by = %s,
                           updated_at = now()
                     WHERE campus_id = %s
                       AND lower(btrim(invited_email)) = %s
                       AND status = 'pending'
                    """,
                    (actor.user_id, campus_id, item.invited_email),
                )
                cur = await conn.execute(
                    """
                    INSERT INTO campus_private.teacher_invitations (
                      campus_id, invited_email, invited_full_name, token_hash,
                      status, notes, invited_by, expires_at
                    ) VALUES (
                      %s, %s, %s, %s, 'pending', %s, %s, %s
                    )
                    RETURNING id
                    """,
                    (
                        campus_id,
                        item.invited_email,
                        item.invited_full_name,
                        token_hash,
                        item.notes or "Bulk CSV import",
                        actor.user_id,
                        expires_at,
                    ),
                )
                created = await cur.fetchone()
                assert created is not None
                inv_id = created["id"]
                await conn.execute(
                    """
                    INSERT INTO campus_private.admin_audit_events (
                      actor_user_id, campus_id, action, entity_type, entity_id,
                      request_id, after_data, reason
                    ) VALUES (
                      %s, %s, 'teacher_invitation_created', 'teacher_invitation', %s,
                      %s, %s::jsonb, %s
                    )
                    """,
                    (
                        actor.user_id,
                        campus_id,
                        inv_id,
                        request_id,
                        json.dumps(
                            {
                                "invited_email": item.invited_email,
                                "expires_in_days": payload.expires_in_days,
                                "bulk_import": True,
                            }
                        ),
                        item.notes or "Bulk CSV import",
                    ),
                )
                created_count += 1
                final_rows.append(
                    item.model_copy(
                        update={
                            "status": "created",
                            "invitation_id": inv_id,
                            "invite_token": raw_token,
                        }
                    )
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return BulkInvitationImportResponse(
            dry_run=False,
            total_rows=len(final_rows),
            valid_count=valid_count,
            created_count=created_count,
            duplicate_count=dup_count,
            invalid_count=invalid_count,
            rows=final_rows,
        )

    async def revoke_teacher_invitation(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        invitation_id: UUID,
        request_id: UUID,
    ) -> TeacherInvitationOut:
        await self._assert_campus_admin(
            conn,
            actor_id=actor.user_id,
            campus_id=campus_id,
            mfa_verified=actor.mfa_verified,
        )
        try:
            cur = await conn.execute(
                """
                UPDATE campus_private.teacher_invitations
                   SET status = 'revoked',
                       revoked_at = now(),
                       revoked_by = %s,
                       updated_at = now()
                 WHERE id = %s
                   AND campus_id = %s
                   AND status = 'pending'
                RETURNING id, campus_id, invited_email, invited_full_name, status,
                          notes, invited_by, accepted_user_id,
                          accepted_application_id, expires_at, accepted_at,
                          revoked_at, created_at
                """,
                (actor.user_id, invitation_id, campus_id),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Pending teacher invitation not found for this campus.",
                )

            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data
                ) VALUES (
                  %s, %s, 'teacher_invitation_revoked', 'teacher_invitation', %s,
                  %s, %s::jsonb
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    row["id"],
                    request_id,
                    json.dumps({"invited_email": row["invited_email"]}),
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return TeacherInvitationOut.model_validate(row)
