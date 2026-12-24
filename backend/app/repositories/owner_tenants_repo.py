"""Repository for Project Owner multi-tenant campus onboarding and plan quotas."""

import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor
from app.repositories.owner_repo import OwnerGovernanceRepository
from app.schemas.owner_tenants import (
    OwnerCampusCreateRequest,
    OwnerCampusPatchRequest,
    OwnerCampusTenantOut,
)
from app.utils.sql_errors import translate_pg_error


class OwnerTenantsRepository:
    """Owner-only CRUD for SaaS college tenants, quotas, and subscription state."""

    def __init__(self) -> None:
        self._owner_repo = OwnerGovernanceRepository()

    async def list_campuses(
        self, conn: AsyncDBConnection, *, actor: AuthenticatedActor
    ) -> list[OwnerCampusTenantOut]:
        await self._owner_repo._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )
        cur = await conn.execute(
            """
            SELECT c.id, c.name, c.slug, c.timezone, c.is_active,
                   c.plan_tier, c.subscription_status, c.max_teachers, c.max_admins,
                   c.trial_ends_at, c.brand_color, c.billing_contact_email,
                   c.created_at,
                   COALESCE((
                     SELECT count(*)::int FROM campus_private.teacher_profiles tp
                      WHERE tp.campus_id = c.id AND tp.publication_state <> 'archived'
                   ), 0) AS teacher_count,
                   COALESCE((
                     SELECT count(*)::int FROM campus_private.user_role_assignments ra
                      WHERE ra.campus_id = c.id
                        AND ra.role_key = 'campus_admin'
                        AND ra.revoked_at IS NULL
                   ), 0) AS admin_count
              FROM campus_private.campuses AS c
             ORDER BY c.created_at ASC
            """
        )
        rows = await cur.fetchall()
        return [OwnerCampusTenantOut.model_validate(r) for r in rows]

    async def create_campus(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        payload: OwnerCampusCreateRequest,
        request_id: UUID,
    ) -> OwnerCampusTenantOut:
        await self._owner_repo._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )
        trial_ends_at = (
            datetime.now(UTC) + timedelta(days=payload.trial_days)
            if payload.subscription_status == "trialing" and payload.trial_days
            else None
        )
        try:
            cur = await conn.execute(
                """
                INSERT INTO campus_private.campuses (
                  name, slug, timezone, is_active, plan_tier, subscription_status,
                  max_teachers, max_admins, trial_ends_at, brand_color,
                  billing_contact_email
                ) VALUES (
                  %s, %s, %s, true, %s, %s, %s, %s, %s, %s, %s
                )
                RETURNING id, name, slug, timezone, is_active, plan_tier,
                          subscription_status, max_teachers, max_admins,
                          trial_ends_at, brand_color, billing_contact_email,
                          created_at
                """,
                (
                    payload.name,
                    payload.slug,
                    payload.timezone,
                    payload.plan_tier,
                    payload.subscription_status,
                    payload.max_teachers,
                    payload.max_admins,
                    trial_ends_at,
                    payload.brand_color,
                    payload.billing_contact_email,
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
                  %s, %s, 'taxonomy_changed', 'campus', %s,
                  %s, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    row["id"],
                    row["id"],
                    request_id,
                    json.dumps(
                        {
                            "event": "campus_onboarded",
                            "slug": payload.slug,
                            "plan_tier": payload.plan_tier,
                            "max_teachers": payload.max_teachers,
                            "max_admins": payload.max_admins,
                        }
                    ),
                    f"Onboarded campus tenant {payload.name}",
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return OwnerCampusTenantOut.model_validate(
            {**row, "teacher_count": 0, "admin_count": 0}
        )

    async def update_campus(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        campus_id: UUID,
        payload: OwnerCampusPatchRequest,
        request_id: UUID,
    ) -> OwnerCampusTenantOut:
        await self._owner_repo._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )
        updates = payload.model_dump(exclude_none=True)
        if not updates:
            items = await self.list_campuses(conn, actor=actor)
            for item in items:
                if item.id == campus_id:
                    return item
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Campus not found."
            )

        allowed_cols = (
            "name",
            "is_active",
            "plan_tier",
            "subscription_status",
            "max_teachers",
            "max_admins",
            "brand_color",
            "billing_contact_email",
        )
        assignments: list[str] = []
        values: list[object] = []
        for col in allowed_cols:
            if col in updates:
                assignments.append(f"{col} = %s")
                values.append(updates[col])
        assignments.append("updated_at = now()")
        values.append(campus_id)

        try:
            cur = await conn.execute(
                f"""
                UPDATE campus_private.campuses
                   SET {', '.join(assignments)}
                 WHERE id = %s
                RETURNING id, name, slug, timezone, is_active, plan_tier,
                          subscription_status, max_teachers, max_admins,
                          trial_ends_at, brand_color, billing_contact_email,
                          created_at
                """,
                tuple(values),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Campus not found."
                )
            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data, reason
                ) VALUES (
                  %s, %s, 'taxonomy_changed', 'campus', %s,
                  %s, %s::jsonb, %s
                )
                """,
                (
                    actor.user_id,
                    campus_id,
                    campus_id,
                    request_id,
                    json.dumps({"event": "campus_updated", **updates}),
                    "Updated campus SaaS tenant configuration",
                ),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        counts_cur = await conn.execute(
            """
            SELECT
              (SELECT count(*)::int FROM campus_private.teacher_profiles tp
                WHERE tp.campus_id = %s AND tp.publication_state <> 'archived') AS teacher_count,
              (SELECT count(*)::int FROM campus_private.user_role_assignments ra
                WHERE ra.campus_id = %s AND ra.role_key = 'campus_admin'
                  AND ra.revoked_at IS NULL) AS admin_count
            """,
            (campus_id, campus_id),
        )
        counts = await counts_cur.fetchone() or {"teacher_count": 0, "admin_count": 0}
        return OwnerCampusTenantOut.model_validate(
            {
                **row,
                "teacher_count": int(counts["teacher_count"]),
                "admin_count": int(counts["admin_count"]),
            }
        )
