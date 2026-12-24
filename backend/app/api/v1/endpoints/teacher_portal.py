"""Authenticated Teacher Portal endpoints for profile editing, timetables, and sensitive requests."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, status

from app.api.v1.endpoints.auth import get_portal_repo
from app.api.v1.endpoints.directory import get_timetable_repo
from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.availability_repo import (
    AvailabilityRepository,
    TeacherAvailabilityOut,
    TeacherAvailabilityUpdate,
)
from app.repositories.portal_repo import PortalRepository
from app.repositories.timetable_repo import TimetableRepository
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
from app.schemas.timetable import (
    TeacherTimetablePortalOut,
    TimetableEntryUpsertRequest,
    TimetableExceptionCreateRequest,
)

router = APIRouter(prefix="/teacher")
_default_availability_repo = AvailabilityRepository()


def get_availability_repo(request: Request) -> AvailabilityRepository:
    return getattr(request.app.state, "availability_repo", _default_availability_repo)


def _request_uuid(request: Request) -> UUID:
    raw = getattr(request.state, "request_id", None)
    if isinstance(raw, str):
        try:
            return UUID(raw)
        except ValueError:
            pass
    return uuid4()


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


@router.get(
    "/profile/availability",
    response_model=TeacherAvailabilityOut,
    tags=["Teacher Portal"],
    summary="Get teacher's live availability status",
)
async def get_my_availability(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AvailabilityRepository = Depends(get_availability_repo),
) -> TeacherAvailabilityOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_my_availability(conn, actor=actor)


@router.patch(
    "/profile/availability",
    response_model=TeacherAvailabilityOut,
    tags=["Teacher Portal"],
    summary="Update teacher's live availability status (auto-expires cleanly)",
)
async def update_my_availability(
    payload: TeacherAvailabilityUpdate,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AvailabilityRepository = Depends(get_availability_repo),
) -> TeacherAvailabilityOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.set_my_availability(conn, actor=actor, payload=payload)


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


@router.get(
    "/timetable",
    response_model=TeacherTimetablePortalOut,
    tags=["Teacher Portal"],
    summary="Get teacher's timetable editor workspace, drafts, conflicts, and audit history",
)
async def get_teacher_timetable(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_teacher_timetable_portal(conn, actor)


@router.post(
    "/timetable/entries",
    response_model=TeacherTimetablePortalOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Teacher Portal"],
    summary="Create a new timetable entry (draft or published)",
)
async def create_timetable_entry(
    payload: TimetableEntryUpsertRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_timetable_entry(
            conn, actor=actor, payload=payload, request_id=_request_uuid(request)
        )


@router.put(
    "/timetable/entries/{entry_id}",
    response_model=TeacherTimetablePortalOut,
    tags=["Teacher Portal"],
    summary="Update an existing timetable entry",
)
async def update_timetable_entry(
    entry_id: UUID,
    payload: TimetableEntryUpsertRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_timetable_entry(
            conn,
            actor=actor,
            entry_id=entry_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.delete(
    "/timetable/entries/{entry_id}",
    response_model=TeacherTimetablePortalOut,
    tags=["Teacher Portal"],
    summary="Delete a timetable entry",
)
async def delete_timetable_entry(
    entry_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.delete_timetable_entry(
            conn, actor=actor, entry_id=entry_id, request_id=_request_uuid(request)
        )


@router.post(
    "/timetable/publish",
    response_model=TeacherTimetablePortalOut,
    tags=["Teacher Portal"],
    summary="Publish all draft timetable entries to the public timetable",
)
async def publish_teacher_timetable(
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.publish_all_drafts(
            conn, actor=actor, request_id=_request_uuid(request)
        )


@router.post(
    "/timetable/entries/{entry_id}/exceptions",
    response_model=TeacherTimetablePortalOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Teacher Portal"],
    summary="Add a holiday, cancellation, substitution, or reschedule exception",
)
async def create_timetable_exception(
    entry_id: UUID,
    payload: TimetableExceptionCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_timetable_exception(
            conn,
            actor=actor,
            entry_id=entry_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.delete(
    "/timetable/exceptions/{exception_id}",
    response_model=TeacherTimetablePortalOut,
    tags=["Teacher Portal"],
    summary="Delete a timetable exception",
)
async def delete_timetable_exception(
    exception_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> TeacherTimetablePortalOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.delete_timetable_exception(
            conn,
            actor=actor,
            exception_id=exception_id,
            request_id=_request_uuid(request),
        )
