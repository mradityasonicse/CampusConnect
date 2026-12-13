"""Authenticated Teacher Portal endpoints for profile editing and sensitive requests."""

from uuid import UUID

from fastapi import APIRouter, Depends

from app.api.v1.endpoints.auth import get_portal_repo
from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.portal_repo import PortalRepository
from app.schemas.portal import (
    DirectPublicationRequest,
    PerFieldSensitiveRequestUpsert,
    PhotoStageRequest,
    PhotoStageResponse,
    PrivateContactOut,
    PrivateContactUpdate,
    ProfileVisibilityUpdate,
    SensitiveChangeRequestUpsert,
    TeacherPortalStateOut,
)

router = APIRouter(prefix="/teacher")


@router.get(
    "/profile",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Get teacher's own profile state, published snapshot, draft requests, and contacts",
)
async def get_teacher_profile(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_teacher_portal_state(conn, actor)


@router.post(
    "/profile/publish-direct",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Publish non-sensitive profile updates directly",
)
async def publish_direct_changes(
    payload: DirectPublicationRequest,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.publish_direct_changes(conn, actor, payload)


@router.patch(
    "/profile/visibility",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Toggle teacher profile visibility between published and unpublished",
)
async def update_visibility(
    payload: ProfileVisibilityUpdate,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.set_visibility(conn, actor, payload.publication_state)


@router.post(
    "/profile/sensitive-requests",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Save or submit a sensitive change request (Full Name / Qualifications)",
)
async def upsert_sensitive_request(
    payload: SensitiveChangeRequestUpsert,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.upsert_sensitive_request(conn, actor, payload)


@router.post(
    "/profile/sensitive-requests/field",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Submit or update a per-field sensitive change request",
)
async def upsert_per_field_sensitive_request(
    payload: PerFieldSensitiveRequestUpsert,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.upsert_per_field_sensitive_request(conn, actor, payload)


@router.post(
    "/profile/sensitive-requests/{revision_id}/cancel",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Cancel an active pending sensitive change request",
)
async def cancel_sensitive_request(
    revision_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.cancel_sensitive_request(conn, actor, revision_id)


@router.post(
    "/profile/photo-stage",
    response_model=PhotoStageResponse,
    tags=["Teacher Portal"],
    summary="Validate and stage a non-sensitive opaque profile photo object key",
)
async def stage_photo(
    payload: PhotoStageRequest,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> PhotoStageResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.stage_photo(conn, actor, payload)


@router.delete(
    "/profile/sensitive-requests/{revision_id}",
    response_model=TeacherPortalStateOut,
    tags=["Teacher Portal"],
    summary="Delete a draft sensitive change request",
)
async def delete_sensitive_draft(
    revision_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> TeacherPortalStateOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.delete_sensitive_draft(conn, actor, revision_id)


@router.put(
    "/profile/private-contact",
    response_model=PrivateContactOut,
    tags=["Teacher Portal"],
    summary="Update the teacher's private phone and contact email",
)
async def update_private_contact(
    payload: PrivateContactUpdate,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: PortalRepository = Depends(get_portal_repo),
) -> PrivateContactOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_private_contact(conn, actor, payload)
