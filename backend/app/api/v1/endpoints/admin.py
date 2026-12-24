"""Campus Administrator endpoints for approvals, lifecycle, taxonomy, and audit."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Request, status

from app.api.v1.endpoints.directory import get_timetable_repo
from app.core.db import DatabaseManager, get_db_manager
from app.core.security import AuthenticatedActor, get_current_actor
from app.repositories.admin_repo import AdminRepository
from app.repositories.timetable_repo import TimetableRepository
from app.schemas.portal import (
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
from app.schemas.timetable import AdminTimetableOverviewOut

router = APIRouter(prefix="/admin/campuses/{campus_id}")
_default_repo = AdminRepository()


def get_admin_repo(request: Request) -> AdminRepository:
    return getattr(request.app.state, "admin_repo", _default_repo)


def _request_uuid(request: Request) -> UUID:
    raw = getattr(request.state, "request_id", None)
    if isinstance(raw, str):
        try:
            return UUID(raw)
        except ValueError:
            pass
    return uuid4()


@router.get(
    "/registrations",
    response_model=list[RegistrationApplicationOut],
    tags=["Administration"],
    summary="List teacher registration applications for a campus",
)
async def list_registrations(
    campus_id: UUID,
    status_filter: str | None = Query(default=None, alias="status"),
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> list[RegistrationApplicationOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_registrations(
            conn, actor=actor, campus_id=campus_id, status_filter=status_filter
        )


@router.post(
    "/registrations/{application_id}/decision",
    response_model=RegistrationApplicationOut,
    tags=["Administration"],
    summary="Approve or reject a pending teacher registration application",
)
async def decide_registration(
    campus_id: UUID,
    application_id: UUID,
    payload: AdminRegistrationDecisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> RegistrationApplicationOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.decide_registration(
            conn,
            actor=actor,
            campus_id=campus_id,
            application_id=application_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/profile-reviews",
    response_model=list[AdminSensitiveReviewQueueItem],
    tags=["Administration"],
    summary="List pending sensitive profile change requests for a campus",
)
async def list_profile_reviews(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> list[AdminSensitiveReviewQueueItem]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_pending_profile_reviews(
            conn, actor=actor, campus_id=campus_id
        )


@router.post(
    "/profile-reviews/{revision_id}/decision",
    tags=["Administration"],
    summary="Approve, reject, or request changes for a sensitive profile change",
)
async def decide_profile_review(
    campus_id: UUID,
    revision_id: UUID,
    payload: AdminProfileReviewDecisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> dict[str, object]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.decide_profile_review(
            conn,
            actor=actor,
            campus_id=campus_id,
            revision_id=revision_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/teachers",
    response_model=list[AdminTeacherProfileSummary],
    tags=["Administration"],
    summary="List all teacher profiles and lifecycle states in a campus",
)
async def list_campus_teachers(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> list[AdminTeacherProfileSummary]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_campus_teachers(conn, actor=actor, campus_id=campus_id)


@router.post(
    "/teachers/{profile_id}/state",
    response_model=AdminTeacherProfileSummary,
    tags=["Administration"],
    summary="Suspend, reinstate, or archive a teacher profile",
)
async def update_teacher_state(
    campus_id: UUID,
    profile_id: UUID,
    payload: AdminTeacherStateUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> AdminTeacherProfileSummary:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_teacher_state(
            conn,
            actor=actor,
            campus_id=campus_id,
            profile_id=profile_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/taxonomy",
    response_model=AdminTaxonomyBundleOut,
    tags=["Administration"],
    summary="List all campus departments, designations, subjects, buildings, and rooms",
)
async def get_admin_taxonomy(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> AdminTaxonomyBundleOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_admin_taxonomy(conn, actor=actor, campus_id=campus_id)


@router.post(
    "/departments",
    response_model=TaxonomyItemAdminOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Create a campus department",
)
async def create_department(
    campus_id: UUID,
    payload: TaxonomyCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_department(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.patch(
    "/departments/{department_id}",
    response_model=TaxonomyItemAdminOut,
    tags=["Administration"],
    summary="Update a campus department",
)
async def update_department(
    campus_id: UUID,
    department_id: UUID,
    payload: TaxonomyUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_department(
            conn,
            actor=actor,
            campus_id=campus_id,
            department_id=department_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/designations",
    response_model=TaxonomyItemAdminOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Create a campus designation",
)
async def create_designation(
    campus_id: UUID,
    payload: TaxonomyCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_designation(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.patch(
    "/designations/{designation_id}",
    response_model=TaxonomyItemAdminOut,
    tags=["Administration"],
    summary="Update a campus designation",
)
async def update_designation(
    campus_id: UUID,
    designation_id: UUID,
    payload: TaxonomyUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_designation(
            conn,
            actor=actor,
            campus_id=campus_id,
            designation_id=designation_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/subjects",
    response_model=TaxonomyItemAdminOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Create a campus subject",
)
async def create_subject(
    campus_id: UUID,
    payload: TaxonomyCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_subject(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.patch(
    "/subjects/{subject_id}",
    response_model=TaxonomyItemAdminOut,
    tags=["Administration"],
    summary="Update a campus subject",
)
async def update_subject(
    campus_id: UUID,
    subject_id: UUID,
    payload: TaxonomyUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TaxonomyItemAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_subject(
            conn,
            actor=actor,
            campus_id=campus_id,
            subject_id=subject_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/buildings",
    response_model=BuildingAdminOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Create an internal campus building",
)
async def create_building(
    campus_id: UUID,
    payload: BuildingCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> BuildingAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_building(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.patch(
    "/buildings/{building_id}",
    response_model=BuildingAdminOut,
    tags=["Administration"],
    summary="Update or activate/deactivate a campus building",
)
async def update_building(
    campus_id: UUID,
    building_id: UUID,
    payload: BuildingUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> BuildingAdminOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_building(
            conn,
            actor=actor,
            campus_id=campus_id,
            building_id=building_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/rooms",
    response_model=RoomOptionOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Create an internal campus room",
)
async def create_room(
    campus_id: UUID,
    payload: RoomCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> RoomOptionOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_room(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.patch(
    "/rooms/{room_id}",
    response_model=RoomOptionOut,
    tags=["Administration"],
    summary="Update or activate/deactivate a campus room",
)
async def update_room(
    campus_id: UUID,
    room_id: UUID,
    payload: RoomUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> RoomOptionOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.update_room(
            conn,
            actor=actor,
            campus_id=campus_id,
            room_id=room_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/timetables",
    response_model=AdminTimetableOverviewOut,
    tags=["Administration"],
    summary="View campus teacher timetables, room conflicts, and location review flags",
)
async def get_admin_timetables(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> AdminTimetableOverviewOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.get_admin_timetable_overview(
            conn, actor=actor, campus_id=campus_id
        )


@router.get(
    "/audit-events",
    response_model=AdminAuditEventPage,
    tags=["Administration"],
    summary="List campus administrator audit events",
)
async def list_audit_events(
    campus_id: UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> AdminAuditEventPage:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_audit_events(
            conn, actor=actor, campus_id=campus_id, page=page, page_size=page_size
        )


@router.get(
    "/closure-requests",
    response_model=list[ClosureRequestOut],
    tags=["Administration"],
    summary="List teacher account closure requests for a campus",
)
async def list_closure_requests(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> list[ClosureRequestOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_closure_requests(conn, actor=actor, campus_id=campus_id)


@router.post(
    "/closure-requests/{closure_id}/decision",
    response_model=ClosureRequestOut,
    tags=["Administration"],
    summary="Approve or reject an account closure request",
)
async def decide_closure_request(
    campus_id: UUID,
    closure_id: UUID,
    payload: AdminClosureDecisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> ClosureRequestOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.decide_closure_request(
            conn,
            actor=actor,
            campus_id=campus_id,
            closure_id=closure_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.get(
    "/invitations",
    response_model=list[TeacherInvitationOut],
    tags=["Administration"],
    summary="List teacher onboarding invitations issued for a campus",
)
async def list_teacher_invitations(
    campus_id: UUID,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> list[TeacherInvitationOut]:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.list_teacher_invitations(
            conn, actor=actor, campus_id=campus_id
        )


@router.post(
    "/invitations",
    response_model=TeacherInvitationCreateResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Administration"],
    summary="Issue a time-limited teacher onboarding invitation link",
)
async def create_teacher_invitation(
    campus_id: UUID,
    payload: TeacherInvitationCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TeacherInvitationCreateResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.create_teacher_invitation(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/invitations/bulk",
    response_model=BulkInvitationImportResponse,
    tags=["Administration"],
    summary="Validate (dry-run) or bulk-issue teacher onboarding invitations from CSV",
)
async def bulk_create_teacher_invitations(
    campus_id: UUID,
    payload: BulkInvitationImportRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> BulkInvitationImportResponse:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.bulk_create_teacher_invitations(
            conn,
            actor=actor,
            campus_id=campus_id,
            payload=payload,
            request_id=_request_uuid(request),
        )


@router.post(
    "/invitations/{invitation_id}/revoke",
    response_model=TeacherInvitationOut,
    tags=["Administration"],
    summary="Revoke a pending teacher invitation",
)
async def revoke_teacher_invitation(
    campus_id: UUID,
    invitation_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: DatabaseManager = Depends(get_db_manager),
    repo: AdminRepository = Depends(get_admin_repo),
) -> TeacherInvitationOut:
    async with db.runtime_transaction(actor.user_id) as conn:
        return await repo.revoke_teacher_invitation(
            conn,
            actor=actor,
            campus_id=campus_id,
            invitation_id=invitation_id,
            request_id=_request_uuid(request),
        )
