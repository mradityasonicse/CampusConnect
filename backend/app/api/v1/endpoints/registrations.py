"""Teacher registration application and invitation verification endpoints."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Request, status

from app.api.v1.endpoints.auth import get_portal_repo
from app.core.db import DatabaseManager, get_db_manager
from app.core.rate_limit import enforce_directory_rate_limit
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.portal_repo import PortalRepository
from app.schemas.portal import (
    RegistrationApplicationCreate,
    RegistrationApplicationOut,
    TeacherInvitationVerifyOut,
)

router = APIRouter()


def _request_uuid(request: Request) -> UUID:
    raw = getattr(request.state, "request_id", None)
    if isinstance(raw, str):
        try:
            return UUID(raw)
        except ValueError:
            pass
    return uuid4()


@router.get(
    "/teacher-invitations/verify",
    response_model=TeacherInvitationVerifyOut,
    tags=["Teacher Registration"],
    summary="Verify a teacher onboarding invitation token",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def verify_teacher_invitation(
    token: str = Query(..., min_length=16, max_length=256),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherInvitationVerifyOut:
    async with db.directory_transaction() as conn:
        return await repo.verify_teacher_invitation(conn, token)


@router.get(
    "/teacher-registrations/me",
    response_model=list[RegistrationApplicationOut],
    tags=["Teacher Registration"],
    summary="List the authenticated user's teacher registration applications",
)
async def list_my_registrations(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> list[RegistrationApplicationOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_my_registrations(conn, actor)


@router.post(
    "/teacher-registrations",
    response_model=RegistrationApplicationOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Teacher Registration"],
    summary="Submit a teacher registration application for campus admin approval",
)
async def submit_teacher_registration(
    payload: RegistrationApplicationCreate,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> RegistrationApplicationOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.submit_registration(
            conn, actor, payload, request_id=_request_uuid(request)
        )
