"""Real PostgreSQL-backed repository for the Project Owner Control Console."""

from datetime import UTC, datetime, timedelta
from time import perf_counter
from uuid import UUID

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection, DatabaseManager, PostgresDatabaseManager
from app.core.metrics import request_metrics
from app.core.security import AuthenticatedActor
from app.repositories.owner_repo import OwnerGovernanceRepository
from app.schemas.owner_console import (
    OwnerAdminAccountOut,
    OwnerApiUsagePointOut,
    OwnerConsoleDataOut,
    OwnerDepartmentAdminMemberOut,
    OwnerInstitutionSettingsOut,
    OwnerInstitutionSettingsPatch,
    OwnerSystemChangeDecisionRequest,
    OwnerSystemChangeRequestOut,
    OwnerSystemHealthMetricOut,
    OwnerUserGrowthPointOut,
)
from app.schemas.portal import AdminAuditEventOut, OwnerVoteRequest
from app.schemas.timetable import DayOfWeek

_ROLE_PERMISSIONS: dict[str, list[str]] = {
    "owner": [
        "manage_admins",
        "assign_roles",
        "approve_system_changes",
        "manage_settings",
        "manage_teachers",
        "approve_registrations",
        "approve_sensitive_changes",
        "manage_closures",
        "redo_decisions_6h",
        "manage_timetables",
        "manage_taxonomy",
        "view_audit_logs",
    ],
    "campus_admin": [
        "manage_teachers",
        "approve_registrations",
        "approve_sensitive_changes",
        "manage_closures",
        "redo_decisions_6h",
        "manage_timetables",
        "manage_taxonomy",
        "view_audit_logs",
    ],
    "dept_admin": [
        "manage_teachers",
        "manage_timetables",
        "view_audit_logs",
    ],
    "teacher": [
        "edit_own_profile",
        "edit_own_timetable",
        "set_free_time_building",
    ],
    "student": [
        "browse_directory",
        "view_timetables",
        "view_free_slots",
    ],
}

_DEFAULT_OPERATING_DAYS: list[DayOfWeek] = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
]


class OwnerConsoleRepository:
    """Aggregates real DB records and live runtime telemetry for /owner."""

    def __init__(self) -> None:
        self._owner_repo = OwnerGovernanceRepository()

    async def _load_settings(
        self, conn: AsyncDBConnection
    ) -> OwnerInstitutionSettingsOut:
        operating_days: list[DayOfWeek] = list(_DEFAULT_OPERATING_DAYS)
        campus_name = "Rungta International Skills University"
        campus_code = "RISU"
        campus_cur = await conn.execute(
            """
            SELECT name, slug, operating_days
              FROM campus_private.campuses
             WHERE is_active = true
             ORDER BY created_at ASC
             LIMIT 1
            """
        )
        campus_row = await campus_cur.fetchone()
        if campus_row:
            campus_name = str(campus_row["name"])
            campus_code = str(campus_row["slug"]).upper()[:24]
            raw_days = campus_row.get("operating_days")
            if isinstance(raw_days, list) and raw_days:
                operating_days = [str(d) for d in raw_days]  # type: ignore[misc]

        defaults = OwnerInstitutionSettingsOut(
            institution_name=campus_name,
            campus_code=campus_code,
            support_email="",
            student_portal_open_access=True,
            faculty_invite_only=True,
            admin_redo_window_hours=6,
            require_mfa_owner=settings.REQUIRE_PRIVILEGED_MFA,
            require_mfa_admin=settings.REQUIRE_PRIVILEGED_MFA,
            require_mfa_teacher=False,
            session_timeout_minutes=60,
            maintenance_mode=False,
            operating_days=operating_days,
        )

        # Gracefully fall back if migration 20261224000100 grant isn't applied yet.
        try:
            await conn.execute("SAVEPOINT inst_settings_sp")
            cur = await conn.execute(
                """
                SELECT institution_name, campus_code, support_email,
                       student_portal_open_access, faculty_invite_only,
                       admin_redo_window_hours, require_mfa_owner,
                       require_mfa_admin, require_mfa_teacher,
                       session_timeout_minutes, maintenance_mode
                  FROM campus_private.institution_settings
                 WHERE id = true
                 LIMIT 1
                """
            )
            row = await cur.fetchone()
            await conn.execute("RELEASE SAVEPOINT inst_settings_sp")
            if row:
                return OwnerInstitutionSettingsOut(
                    institution_name=str(row["institution_name"]),
                    campus_code=str(row["campus_code"]),
                    support_email=str(row.get("support_email") or ""),
                    student_portal_open_access=bool(row["student_portal_open_access"]),
                    faculty_invite_only=bool(row["faculty_invite_only"]),
                    admin_redo_window_hours=int(row["admin_redo_window_hours"]),
                    require_mfa_owner=bool(row["require_mfa_owner"]),
                    require_mfa_admin=bool(row["require_mfa_admin"]),
                    require_mfa_teacher=bool(row["require_mfa_teacher"]),
                    session_timeout_minutes=int(row["session_timeout_minutes"]),
                    maintenance_mode=bool(row["maintenance_mode"]),
                    operating_days=operating_days,
                )
        except (pg8000.dbapi.Error, OSError):
            await conn.execute("ROLLBACK TO SAVEPOINT inst_settings_sp")
            await conn.execute("RELEASE SAVEPOINT inst_settings_sp")

        return defaults

    async def get_console_data(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        db: DatabaseManager,
    ) -> OwnerConsoleDataOut:
        await self._owner_repo._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )

        # 1. Real admin & owner accounts
        admin_accounts: list[OwnerAdminAccountOut] = []
        owners_cur = await conn.execute(
            """
            SELECT id, display_name, status, mfa_verified_at, created_at, updated_at
              FROM campus_private.project_owners
             ORDER BY created_at ASC
            """
        )
        for row in await owners_cur.fetchall():
            admin_accounts.append(
                OwnerAdminAccountOut(
                    id=row["id"],
                    full_name=str(row["display_name"]),
                    email="Managed in Supabase Auth",
                    role_key="owner",
                    department_name="Project Governance",
                    status="active" if row["status"] == "active" else "deactivated",
                    mfa_enabled=row["mfa_verified_at"] is not None,
                    permissions=list(_ROLE_PERMISSIONS["owner"]),
                    created_at=row["created_at"],
                    last_active_at=row["updated_at"],
                )
            )

        admins_cur = await conn.execute(
            """
            SELECT ra.id, u.display_name, c.name AS campus_name,
                   ra.assigned_at, ra.revoked_at
              FROM campus_private.user_role_assignments AS ra
              JOIN campus_private.app_users AS u ON u.id = ra.user_id
              JOIN campus_private.campuses AS c ON c.id = ra.campus_id
             WHERE ra.role_key = 'campus_admin'
             ORDER BY ra.assigned_at DESC
             LIMIT 100
            """
        )
        for row in await admins_cur.fetchall():
            admin_accounts.append(
                OwnerAdminAccountOut(
                    id=row["id"],
                    full_name=str(row["display_name"]),
                    email="Managed in Supabase Auth",
                    role_key="campus_admin",
                    department_name=str(row["campus_name"]),
                    status="active" if row["revoked_at"] is None else "deactivated",
                    mfa_enabled=False,
                    permissions=list(_ROLE_PERMISSIONS["campus_admin"]),
                    created_at=row["assigned_at"],
                    last_active_at=row["revoked_at"] or row["assigned_at"],
                )
            )

        # 2. Real faculty rows (published/unpublished profiles)
        faculty_rows: list[OwnerDepartmentAdminMemberOut] = []
        fac_cur = await conn.execute(
            """
            SELECT tp.id,
                   COALESCE(rev.full_name, u.display_name) AS full_name,
                   COALESCE(d.name, 'Unassigned') AS department,
                   COALESCE(des.name, 'Faculty') AS designation,
                   tp.publication_state,
                   b.name AS building_name
              FROM campus_private.teacher_profiles AS tp
              JOIN campus_private.app_users AS u ON u.id = tp.user_id
              LEFT JOIN campus_private.teacher_profile_revisions AS rev
                ON rev.id = tp.published_revision_id
              LEFT JOIN campus_private.departments AS d ON d.id = rev.department_id
              LEFT JOIN campus_private.designations AS des ON des.id = rev.designation_id
              LEFT JOIN campus_private.rooms AS rm ON rm.id = rev.office_room_id
              LEFT JOIN campus_private.buildings AS b ON b.id = rm.building_id
             ORDER BY tp.created_at DESC
             LIMIT 200
            """
        )
        for row in await fac_cur.fetchall():
            pub = str(row["publication_state"])
            member_status = (
                "suspended"
                if pub == "suspended"
                else "inactive"
                if pub == "archived"
                else "active"
            )
            faculty_rows.append(
                OwnerDepartmentAdminMemberOut(
                    id=row["id"],
                    full_name=str(row["full_name"]),
                    email="Private (protected)",
                    department=str(row["department"]),
                    designation=str(row["designation"]),
                    is_dept_admin=False,
                    status=member_status,
                    free_time_building=str(row["building_name"]) if row["building_name"] else None,
                )
            )

        # 3. Real governance proposals mapped to system changes
        changes: list[OwnerSystemChangeRequestOut] = []
        prop_cur = await conn.execute(
            """
            SELECT p.id, p.proposal_type, p.reason, p.status,
                   p.created_at, p.decided_at,
                   po.display_name AS proposer_name
              FROM campus_private.owner_governance_proposals AS p
              JOIN campus_private.project_owners AS po ON po.id = p.proposed_by_owner_id
             ORDER BY p.created_at DESC
             LIMIT 50
            """
        )
        for row in await prop_cur.fetchall():
            raw_status = str(row["status"])
            mapped_status = (
                "pending"
                if raw_status == "open"
                else "rejected"
                if raw_status == "rejected"
                else "approved"
            )
            ptype = str(row["proposal_type"])
            changes.append(
                OwnerSystemChangeRequestOut(
                    id=row["id"],
                    title=ptype.replace("_", " ").title(),
                    category="governance" if "owner" in ptype else "access_control",
                    requested_by=str(row["proposer_name"]),
                    impact="critical" if "owner" in ptype else "high",
                    summary=str(row["reason"]),
                    status=mapped_status,
                    created_at=row["created_at"],
                    decided_at=row["decided_at"],
                )
            )

        # 4. Real admin audit logs
        audit_cur = await conn.execute(
            """
            SELECT id, actor_user_id, campus_id, action, entity_type, entity_id,
                   occurred_at, request_id, before_data, after_data, reason
              FROM campus_private.admin_audit_events
             ORDER BY occurred_at DESC
             LIMIT 100
            """
        )
        audit_logs = [
            AdminAuditEventOut.model_validate(r) for r in await audit_cur.fetchall()
        ]

        # 5. Live DB latency & real runtime telemetry
        t0 = perf_counter()
        counts_cur = await conn.execute(
            """
            SELECT
              (SELECT COUNT(*) FROM campus_private.app_users) AS total_users,
              (SELECT COUNT(*) FROM campus_private.teacher_profiles) AS total_teachers,
              (SELECT COUNT(*) FROM campus_private.project_owners WHERE status = 'active')
                + (SELECT COUNT(*) FROM campus_private.user_role_assignments
                    WHERE role_key = 'campus_admin' AND revoked_at IS NULL) AS total_admins
            """
        )
        counts = await counts_cur.fetchone() or {
            "total_users": 0,
            "total_teachers": 0,
            "total_admins": 0,
        }
        db_latency_ms = round((perf_counter() - t0) * 1000.0, 2)

        metrics = request_metrics.snapshot()
        api_usage = [
            OwnerApiUsagePointOut.model_validate(ep)
            for ep in metrics["endpoints"]  # type: ignore[union-attr]
        ]
        pools = db.pool_stats() if isinstance(db, PostgresDatabaseManager) else {}
        rt_pool = pools.get("runtime", {"in_use": 0, "max_size": settings.DB_POOL_MAX_SIZE})
        dir_pool = pools.get("directory", {"in_use": 0, "max_size": settings.DB_POOL_MAX_SIZE})

        err_pct = float(metrics["error_rate_pct"])  # type: ignore[arg-type]
        system_health = [
            OwnerSystemHealthMetricOut(
                id="api",
                service="FastAPI Gateway",
                status="degraded" if err_pct > 5.0 else "healthy",
                uptime_pct=100.0 if err_pct < 1.0 else round(max(0.0, 100.0 - err_pct), 2),
                latency_ms=round(
                    sum(p.avg_ms for p in api_usage) / len(api_usage), 2
                )
                if api_usage
                else 0.0,
                requests_24h=int(metrics["total_calls"]),  # type: ignore[arg-type]
                error_rate_pct=err_pct,
            ),
            OwnerSystemHealthMetricOut(
                id="postgres",
                service="PostgreSQL Runtime Pool",
                status="degraded" if rt_pool["in_use"] >= rt_pool["max_size"] else "healthy",
                uptime_pct=100.0,
                latency_ms=db_latency_ms,
                requests_24h=int(rt_pool["in_use"]),
                error_rate_pct=0.0,
            ),
            OwnerSystemHealthMetricOut(
                id="directory_pool",
                service="PostgreSQL Directory Pool",
                status="degraded" if dir_pool["in_use"] >= dir_pool["max_size"] else "healthy",
                uptime_pct=100.0,
                latency_ms=db_latency_ms,
                requests_24h=int(dir_pool["in_use"]),
                error_rate_pct=0.0,
            ),
        ]

        # 6. Real user growth snapshot (RLS may scope app_users count to the active actor)
        total_u = max(int(counts["total_users"]), int(counts["total_teachers"]) + int(counts["total_admins"]))
        total_t = int(counts["total_teachers"])
        total_a = int(counts["total_admins"])
        now = datetime.now(UTC)

        async def _count_created_before(cutoff: datetime) -> OwnerUserGrowthPointOut:
            cur = await conn.execute(
                """
                SELECT
                  (SELECT COUNT(*) FROM campus_private.app_users WHERE created_at <= %s) AS u,
                  (SELECT COUNT(*) FROM campus_private.teacher_profiles WHERE created_at <= %s) AS t,
                  (SELECT COUNT(*) FROM campus_private.project_owners
                    WHERE status = 'active' AND created_at <= %s)
                  + (SELECT COUNT(*) FROM campus_private.user_role_assignments
                      WHERE role_key = 'campus_admin' AND revoked_at IS NULL
                        AND assigned_at <= %s) AS a
                """,
                (cutoff, cutoff, cutoff, cutoff),
            )
            r = await cur.fetchone() or {"u": 0, "t": 0, "a": 0}
            t_cnt, a_cnt = int(r["t"]), int(r["a"])
            u_cnt = max(int(r["u"]), t_cnt + a_cnt)
            students = max(0, u_cnt - t_cnt - a_cnt)
            return OwnerUserGrowthPointOut(
                label=cutoff.strftime("%d %b"),
                students=students,
                teachers=t_cnt,
                admins=a_cnt,
                total=u_cnt,
            )

        now_point = OwnerUserGrowthPointOut(
            label="Now",
            students=max(0, total_u - total_t - total_a),
            teachers=total_t,
            admins=total_a,
            total=total_u,
        )
        p_3d = await _count_created_before(now - timedelta(days=3))
        p_7d = await _count_created_before(now - timedelta(days=7))
        p_30d = await _count_created_before(now - timedelta(days=30))
        p_90d = await _count_created_before(now - timedelta(days=90))
        p_180d = await _count_created_before(now - timedelta(days=180))
        p_365d = await _count_created_before(now - timedelta(days=365))

        user_growth = {
            "7d": [p_7d, p_3d, now_point],
            "30d": [p_30d, p_7d, now_point],
            "90d": [p_90d, p_30d, now_point],
            "1y": [p_365d, p_180d, p_90d, now_point],
        }

        inst_settings = await self._load_settings(conn)

        return OwnerConsoleDataOut(
            admin_accounts=admin_accounts,
            role_permissions=_ROLE_PERMISSIONS,
            faculty_and_dept_admins=faculty_rows,
            system_change_requests=changes,
            system_audit_logs=audit_logs,
            system_health=system_health,
            api_usage=api_usage,
            user_growth=user_growth,  # type: ignore[arg-type]
            settings=inst_settings,
        )

    async def decide_system_change(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        change_id: UUID,
        payload: OwnerSystemChangeDecisionRequest,
        request_id: UUID,
        db: DatabaseManager,
    ) -> OwnerConsoleDataOut:
        vote = "approve" if payload.decision == "approved" else "reject"
        await self._owner_repo.cast_vote(
            conn,
            actor=actor,
            proposal_id=change_id,
            payload=OwnerVoteRequest(vote=vote),
            request_id=request_id,
        )
        return await self.get_console_data(conn, actor=actor, db=db)

    async def update_settings(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        patch: OwnerInstitutionSettingsPatch,
        db: DatabaseManager,
    ) -> OwnerConsoleDataOut:
        await self._owner_repo._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )
        updates = patch.model_dump(exclude_none=True)
        if not updates:
            return await self.get_console_data(conn, actor=actor, db=db)

        allowed_cols = (
            "institution_name",
            "campus_code",
            "support_email",
            "student_portal_open_access",
            "faculty_invite_only",
            "admin_redo_window_hours",
            "require_mfa_owner",
            "require_mfa_admin",
            "require_mfa_teacher",
            "session_timeout_minutes",
            "maintenance_mode",
        )
        set_parts = []
        params: list[object] = []
        for col in allowed_cols:
            if col in updates:
                set_parts.append(f"{col} = %s")
                params.append(updates[col])
        set_parts.append("updated_at = now()")
        set_parts.append("updated_by = %s")
        params.append(actor.user_id)

        try:
            cur = await conn.execute(
                f"""
                UPDATE campus_private.institution_settings
                   SET {", ".join(set_parts)}
                 WHERE id = true
                 RETURNING id
                """,
                tuple(params),
            )
            if not await cur.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Institution settings row is missing. Apply migration 20261224000100.",
                )
        except (pg8000.dbapi.Error, OSError) as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Institution settings require applying "
                    "supabase/migrations/20261224000100_campusconnect_owner_console_rls.sql "
                    "in Supabase SQL Editor."
                ),
            ) from exc

        return await self.get_console_data(conn, actor=actor, db=db)
