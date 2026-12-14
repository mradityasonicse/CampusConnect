"""Repository for Project Owner governance, 2/3 & unanimous voting, and admin authority."""

import json
import math
from uuid import UUID

import pg8000.dbapi
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection
from app.core.security import AuthenticatedActor
from app.schemas.portal import (
    OwnerOverviewOut,
    OwnerProposalCreate,
    OwnerProposalOut,
    OwnerProposalVoteOut,
    OwnerVoteRequest,
    ProjectOwnerOut,
    RoleAssignmentOut,
)
from app.utils.notifications import record_notification
from app.utils.sql_errors import translate_pg_error


class OwnerGovernanceRepository:
    """Three-owner voting and campus-administrator appointment/revocation repository."""

    async def _require_active_owner(
        self, conn: AsyncDBConnection, *, actor_id: UUID, mfa_verified: bool = True
    ) -> dict[str, object]:
        if settings.REQUIRE_PRIVILEGED_MFA and not mfa_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="MFA verification (AAL2) is required for Project Owner governance actions.",
            )
        cur = await conn.execute(
            """
            SELECT po.id, po.user_id, po.display_name, po.mfa_verified_at, po.status
              FROM campus_private.project_owners AS po
              JOIN campus_private.app_users AS u ON u.id = po.user_id
             WHERE po.user_id = %s
               AND po.status = 'active'
               AND u.account_status = 'active'
             LIMIT 1
            """,
            (actor_id,),
        )
        owner = await cur.fetchone()
        if not owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active Project Owner authority is required.",
            )
        return owner

    async def get_overview(
        self, conn: AsyncDBConnection, *, actor: AuthenticatedActor
    ) -> OwnerOverviewOut:
        await self._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )

        owners_cur = await conn.execute(
            """
            SELECT id, user_id, display_name, mfa_verified_at, status, created_at
              FROM campus_private.project_owners
             ORDER BY created_at ASC
            """
        )
        owners = [ProjectOwnerOut.model_validate(r) for r in await owners_cur.fetchall()]

        prop_cur = await conn.execute(
            """
            SELECT id, proposal_type, target_user_id, campus_id,
                   proposed_by_owner_id, status, required_threshold,
                   reason, created_at, decided_at
              FROM campus_private.owner_governance_proposals
             ORDER BY created_at DESC
             LIMIT 50
            """
        )
        proposals: list[OwnerProposalOut] = []
        for p_row in await prop_cur.fetchall():
            v_cur = await conn.execute(
                """
                SELECT v.id, v.owner_id, o.display_name AS owner_name, v.vote, v.voted_at
                  FROM campus_private.owner_governance_votes AS v
                  JOIN campus_private.project_owners AS o ON o.id = v.owner_id
                 WHERE v.proposal_id = %s
                 ORDER BY v.voted_at ASC
                """,
                (p_row["id"],),
            )
            votes = [
                OwnerProposalVoteOut.model_validate(v) for v in await v_cur.fetchall()
            ]
            p_data = dict(p_row)
            p_data["votes"] = votes
            proposals.append(OwnerProposalOut.model_validate(p_data))

        admins_cur = await conn.execute(
            """
            SELECT ra.id, ra.role_key, ra.campus_id, c.name AS campus_name,
                   c.slug AS campus_slug, ra.assigned_at
              FROM campus_private.user_role_assignments AS ra
              JOIN campus_private.campuses AS c ON c.id = ra.campus_id
             WHERE ra.role_key = 'campus_admin'
               AND ra.revoked_at IS NULL
             ORDER BY ra.assigned_at ASC
            """
        )
        active_admins = [
            RoleAssignmentOut.model_validate(r) for r in await admins_cur.fetchall()
        ]

        return OwnerOverviewOut(
            owners=owners,
            proposals=proposals,
            active_campus_admins=active_admins,
        )

    async def create_proposal(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        payload: OwnerProposalCreate,
        request_id: UUID,
    ) -> OwnerOverviewOut:
        owner = await self._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )

        if payload.proposal_type in {"appoint_campus_admin", "revoke_campus_admin"} and not payload.campus_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="campus_id is required for campus administrator proposals.",
            )

        threshold = (
            "two_thirds"
            if payload.proposal_type in {"appoint_campus_admin", "revoke_campus_admin"}
            else "unanimous"
        )

        # Freeze check if an owner is currently suspended for recovery
        frozen_cur = await conn.execute(
            "SELECT 1 FROM campus_private.project_owners WHERE status = 'suspended_recovery' LIMIT 1"
        )
        if await frozen_cur.fetchone() and payload.proposal_type != "recover_owner":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Governance proposals are frozen while an owner recovery is pending.",
            )

        try:
            prop_cur = await conn.execute(
                """
                INSERT INTO campus_private.owner_governance_proposals (
                  proposal_type, target_user_id, campus_id, proposed_by_owner_id,
                  status, required_threshold, reason, request_id
                ) VALUES (%s, %s, %s, %s, 'open', %s, %s, %s)
                RETURNING id
                """,
                (
                    payload.proposal_type,
                    payload.target_user_id,
                    payload.campus_id,
                    owner["id"],
                    threshold,
                    payload.reason,
                    request_id,
                ),
            )
            prop_row = await prop_cur.fetchone()
            assert prop_row is not None
            await conn.execute(
                """
                INSERT INTO campus_private.owner_governance_votes (proposal_id, owner_id, vote)
                VALUES (%s, %s, 'approve')
                """,
                (prop_row["id"], owner["id"]),
            )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return await self.get_overview(conn, actor=actor)

    async def cast_vote(
        self,
        conn: AsyncDBConnection,
        *,
        actor: AuthenticatedActor,
        proposal_id: UUID,
        payload: OwnerVoteRequest,
        request_id: UUID,
    ) -> OwnerOverviewOut:
        owner = await self._require_active_owner(
            conn, actor_id=actor.user_id, mfa_verified=actor.mfa_verified
        )

        try:
            prop_cur = await conn.execute(
                """
                SELECT id, proposal_type, target_user_id, campus_id,
                       status, required_threshold, reason
                  FROM campus_private.owner_governance_proposals
                 WHERE id = %s
                   FOR UPDATE
                """,
                (proposal_id,),
            )
            prop = await prop_cur.fetchone()
            if not prop:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Governance proposal not found.",
                )
            if prop["status"] != "open":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Proposal has already been decided.",
                )

            await conn.execute(
                """
                INSERT INTO campus_private.owner_governance_votes (proposal_id, owner_id, vote)
                VALUES (%s, %s, %s)
                """,
                (proposal_id, owner["id"], payload.vote),
            )

            owners_cur = await conn.execute(
                "SELECT COUNT(*) AS cnt FROM campus_private.project_owners WHERE status = 'active'"
            )
            active_owner_count = int((await owners_cur.fetchone())["cnt"])

            votes_cur = await conn.execute(
                """
                SELECT vote, COUNT(*) AS cnt
                  FROM campus_private.owner_governance_votes
                 WHERE proposal_id = %s
                 GROUP BY vote
                """,
                (proposal_id,),
            )
            counts = {r["vote"]: int(r["cnt"]) for r in await votes_cur.fetchall()}
            approvals = counts.get("approve", 0)
            rejections = counts.get("reject", 0)

            needed = (
                math.ceil((2 * active_owner_count) / 3)
                if prop["required_threshold"] == "two_thirds"
                else active_owner_count
            )

            if approvals >= needed:
                await self._execute_proposal(
                    conn, prop=prop, actor_id=actor.user_id, request_id=request_id
                )
            elif rejections > active_owner_count - needed:
                await conn.execute(
                    """
                    UPDATE campus_private.owner_governance_proposals
                       SET status = 'rejected',
                           decided_at = now()
                     WHERE id = %s
                    """,
                    (proposal_id,),
                )
        except pg8000.dbapi.Error as exc:
            raise translate_pg_error(exc) from exc

        return await self.get_overview(conn, actor=actor)

    async def _execute_proposal(
        self,
        conn: AsyncDBConnection,
        *,
        prop: dict[str, object],
        actor_id: UUID,
        request_id: UUID,
    ) -> None:
        proposal_type = str(prop["proposal_type"])
        target_user_id = prop["target_user_id"]
        campus_id = prop["campus_id"]
        reason = str(prop["reason"])

        if proposal_type == "appoint_campus_admin":
            auth_ev = await conn.execute(
                """
                INSERT INTO campus_private.admin_role_authorization_events (
                  action, target_user_id, campus_id, role_key,
                  owner_operator_reference, reason, request_id
                ) VALUES ('appoint_campus_admin', %s, %s, 'campus_admin', %s, %s, %s)
                RETURNING id
                """,
                (target_user_id, campus_id, f"owner-vote:{actor_id}", reason, request_id),
            )
            ev_id = (await auth_ev.fetchone())["id"]
            ra_cur = await conn.execute(
                """
                INSERT INTO campus_private.user_role_assignments (
                  user_id, role_key, campus_id, assigned_by,
                  grant_authorization_event_id, grant_authorization_action, assignment_reason
                ) VALUES (%s, 'campus_admin', %s, NULL, %s, 'appoint_campus_admin', %s)
                RETURNING id
                """,
                (target_user_id, campus_id, ev_id, reason),
            )
            ra_id = (await ra_cur.fetchone())["id"]
            await conn.execute(
                """
                INSERT INTO campus_private.admin_audit_events (
                  actor_user_id, campus_id, action, entity_type, entity_id,
                  request_id, after_data, reason
                ) VALUES (%s, %s, 'role_assigned', 'user_role_assignment', %s, %s, %s::jsonb, %s)
                """,
                (
                    actor_id,
                    campus_id,
                    ra_id,
                    request_id,
                    json.dumps({"role_key": "campus_admin", "via": "owner_vote"}),
                    reason,
                ),
            )
        elif proposal_type == "revoke_campus_admin":
            auth_ev = await conn.execute(
                """
                INSERT INTO campus_private.admin_role_authorization_events (
                  action, target_user_id, campus_id, role_key,
                  owner_operator_reference, reason, request_id
                ) VALUES ('revoke_campus_admin', %s, %s, 'campus_admin', %s, %s, %s)
                RETURNING id
                """,
                (target_user_id, campus_id, f"owner-vote:{actor_id}", reason, request_id),
            )
            ev_id = (await auth_ev.fetchone())["id"]
            ra_cur = await conn.execute(
                """
                UPDATE campus_private.user_role_assignments
                   SET revoked_at = now(),
                       revocation_authorization_event_id = %s,
                       revocation_authorization_action = 'revoke_campus_admin'
                 WHERE user_id = %s
                   AND campus_id = %s
                   AND role_key = 'campus_admin'
                   AND revoked_at IS NULL
                RETURNING id
                """,
                (ev_id, target_user_id, campus_id),
            )
            ra_row = await ra_cur.fetchone()
            if ra_row:
                await conn.execute(
                    """
                    INSERT INTO campus_private.admin_audit_events (
                      actor_user_id, campus_id, action, entity_type, entity_id,
                      request_id, after_data, reason
                    ) VALUES (%s, %s, 'role_revoked', 'user_role_assignment', %s, %s, %s::jsonb, %s)
                    """,
                    (
                        actor_id,
                        campus_id,
                        ra_row["id"],
                        request_id,
                        json.dumps({"role_key": "campus_admin", "via": "owner_vote"}),
                        reason,
                    ),
                )
        elif proposal_type == "add_owner":
            u_cur = await conn.execute(
                "SELECT display_name FROM campus_private.app_users WHERE id = %s",
                (target_user_id,),
            )
            u_row = await u_cur.fetchone()
            name = u_row["display_name"] if u_row else f"Owner {str(target_user_id)[:8]}"
            await conn.execute(
                """
                INSERT INTO campus_private.project_owners (user_id, display_name, status)
                VALUES (%s, %s, 'active')
                ON CONFLICT (user_id) DO UPDATE SET status = 'active', updated_at = now()
                """,
                (target_user_id, name),
            )
        elif proposal_type in {"remove_owner", "depart_owner"}:
            new_status = "removed" if proposal_type == "remove_owner" else "departed"
            await conn.execute(
                """
                UPDATE campus_private.project_owners
                   SET status = %s, updated_at = now()
                 WHERE user_id = %s
                """,
                (new_status, target_user_id),
            )
        elif proposal_type == "recover_owner":
            await conn.execute(
                """
                UPDATE campus_private.project_owners
                   SET status = 'active', updated_at = now()
                 WHERE user_id = %s
                """,
                (target_user_id,),
            )

        await conn.execute(
            """
            UPDATE campus_private.owner_governance_proposals
               SET status = 'executed',
                   decided_at = now()
             WHERE id = %s
            """,
            (prop["id"],),
        )
        await record_notification(
            conn,
            recipient_user_id=target_user_id,  # type: ignore[arg-type]
            event_type="governance_event",
            subject=f"Governance proposal executed: {proposal_type}",
            body_preview=reason,
        )
