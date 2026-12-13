"""Authenticated user context and account lifecycle endpoints."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, status

from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.portal_repo import PortalRepository
from app.schemas.portal import (
    ClosureRequestCreate,
    ClosureRequestOut,
    MeResponse,
    MeUpdateRequest,
    NotificationEventOut,
)

router = APIRouter()
_default_repo = PortalRepository()


def get_portal_repo(request: Request) -> PortalRepository:
    return getattr(request.app.state, "portal_repo", _default_repo)


@router.get(
    "/me",
    response_model=MeResponse,
    tags=["Authentication"],
    summary="Get or provision the authenticated user's CampusConnect context",
)
async def get_me(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> MeResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.ensure_user_and_get_me(conn, actor)


@router.patch(
    "/me",
    response_model=MeResponse,
    tags=["Authentication"],
    summary="Update authenticated user's display name",
)
async def update_me(
    payload: MeUpdateRequest,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> MeResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_display_name(conn, actor, payload)


@router.post(
    "/me/deactivate",
    response_model=MeResponse,
    tags=["Authentication"],
    summary="Close and anonymize the authenticated user's account",
)
async def deactivate_me(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> MeResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.deactivate_account(conn, actor)


@router.get(
    "/me/closure-requests",
    response_model=list[ClosureRequestOut],
    tags=["Authentication"],
    summary="List the user's account closure requests",
)
async def list_my_closure_requests(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> list[ClosureRequestOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_my_closure_requests(conn, actor)


@router.post(
    "/me/closure-requests",
    response_model=ClosureRequestOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Authentication"],
    summary="Submit an email-confirmed account closure request for admin review",
)
async def submit_closure_request(
    payload: ClosureRequestCreate,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> ClosureRequestOut:
    raw_id = getattr(request.state, "request_id", None)
    req_uuid = UUID(raw_id) if isinstance(raw_id, str) else uuid4()
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.submit_closure_request(conn, actor, payload, req_uuid)


@router.post(
    "/me/closure-requests/{closure_id}/cancel",
    response_model=ClosureRequestOut,
    tags=["Authentication"],
    summary="Cancel a pending account closure request before admin approval",
)
async def cancel_closure_request(
    closure_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> ClosureRequestOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.cancel_closure_request(conn, actor, closure_id)


@router.get(
    "/me/notifications",
    response_model=list[NotificationEventOut],
    tags=["Authentication"],
    summary="List workflow email/in-app notifications for the signed-in user",
)
async def list_my_notifications(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> list[NotificationEventOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_notifications(conn, actor)
