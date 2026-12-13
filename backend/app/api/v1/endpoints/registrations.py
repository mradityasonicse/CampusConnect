"""Teacher registration application endpoints."""

from fastapi import APIRouter, Depends, status

from app.api.v1.endpoints.auth import get_portal_repo
from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.portal_repo import PortalRepository
from app.schemas.portal import (
    RegistrationApplicationCreate,
    RegistrationApplicationOut,
)

router = APIRouter()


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
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> RegistrationApplicationOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.submit_registration(conn, actor, payload)
