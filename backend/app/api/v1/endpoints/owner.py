"""Project Owner governance endpoints (3-owner 2/3 & unanimous voting)."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, status

from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.owner_console_repo import OwnerConsoleRepository
from app.repositories.owner_repo import OwnerGovernanceRepository
from app.schemas.owner_console import (
    OwnerConsoleDataOut,
    OwnerInstitutionSettingsPatch,
    OwnerSystemChangeDecisionRequest,
)
from app.schemas.portal import (
    OwnerOverviewOut,
    OwnerProposalCreate,
    OwnerVoteRequest,
)

router = APIRouter(prefix="/owner")
_default_repo = OwnerGovernanceRepository()
_default_console_repo = OwnerConsoleRepository()


def get_owner_repo(request: Request) -> OwnerGovernanceRepository:
    return getattr(request.app.state, "owner_repo", _default_repo)


def get_owner_console_repo(request: Request) -> OwnerConsoleRepository:
    return getattr(request.app.state, "owner_console_repo", _default_console_repo)


def _request_uuid(request: Request) -> UUID:
    raw = getattr(request.state, "request_id", None)
    if isinstance(raw, str):
        try:
            return UUID(raw)
        except ValueError:
            pass
    return uuid4()


@router.get(
    "/overview",
    response_model=OwnerOverviewOut,
    tags=["Owner Governance"],
    summary="Get project owner roster, governance proposals, and campus admins",
)
async def get_owner_overview(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerGovernanceRepository = Depends(get_owner_repo),
) -> OwnerOverviewOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_overview(conn, actor=actor)


@router.post(
    "/proposals",
    response_model=OwnerOverviewOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Owner Governance"],
    summary="Create a project owner governance proposal",
)
async def create_owner_proposal(
    payload: OwnerProposalCreate,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerGovernanceRepository = Depends(get_owner_repo),
) -> OwnerOverviewOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_proposal(
            conn, actor=actor, payload=payload, request_id=_request_uuid(request)
        )


@router.post(
    "/proposals/{proposal_id}/vote",
    response_model=OwnerOverviewOut,
    tags=["Owner Governance"],
    summary="Cast an owner vote on a governance proposal",
)
async def cast_owner_vote(
    proposal_id: UUID,
    payload: OwnerVoteRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerGovernanceRepository = Depends(get_owner_repo),
) -> OwnerOverviewOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.cast_vote(
            conn,
            actor=actor,
            proposal_id=proposal_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/console",
    response_model=OwnerConsoleDataOut,
    tags=["Owner Governance"],
    summary="Get real-time Project Owner Control Console telemetry, roster, and audit logs",
)
async def get_owner_console(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerConsoleRepository = Depends(get_owner_console_repo),
) -> OwnerConsoleDataOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_console_data(conn, actor=actor, db=db)


@router.post(
    "/system-changes/{change_id}/decision",
    response_model=OwnerConsoleDataOut,
    tags=["Owner Governance"],
    summary="Cast an owner approval/rejection vote on a system governance proposal",
)
async def decide_system_change(
    change_id: UUID,
    payload: OwnerSystemChangeDecisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerConsoleRepository = Depends(get_owner_console_repo),
) -> OwnerConsoleDataOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.decide_system_change(
            conn,
            actor=actor,
            change_id=change_id,
            payload=payload,
            request_id=_request_uuid(request),
            db=db,
        )


@router.patch(
    "/settings",
    response_model=OwnerConsoleDataOut,
    tags=["Owner Governance"],
    summary="Update institution-wide settings for active Project Owners",
)
async def update_owner_settings(
    payload: OwnerInstitutionSettingsPatch,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: OwnerConsoleRepository = Depends(get_owner_console_repo),
) -> OwnerConsoleDataOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_settings(conn, actor=actor, patch=payload, db=db)
