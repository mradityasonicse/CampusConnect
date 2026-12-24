"""Schemas for account context, teacher registration, portal, and administration."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.pagination import PaginationMetadata


class RoleAssignmentOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    role_key: Literal["teacher", "campus_admin"]
    campus_id: UUID
    campus_name: str
    campus_slug: str
    assigned_at: datetime


class RegistrationApplicationOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    campus_id: UUID
    campus_name: str | None = None
    status: Literal["pending_verification", "pending_approval", "approved", "rejected"]
    email_verified_at: datetime | None = None
    submitted_at: datetime | None = None
    initial_full_name: str
    initial_educational_qualifications: str | None = None
    supersedes_application_id: UUID | None = None
    decision: Literal["approved", "rejected"] | None = None
    teacher_message: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RegistrationApplicationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    campus_id: UUID
    initial_full_name: str = Field(min_length=1, max_length=200)
    initial_educational_qualifications: str = Field(min_length=1, max_length=10_000)
    supersedes_application_id: UUID | None = None
    invite_token: str | None = Field(default=None, min_length=16, max_length=256)

    @field_validator("initial_full_name", "initial_educational_qualifications")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("value must not be blank")
        return value


class MeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    display_name: str
    account_status: Literal["active", "suspended", "closed"]
    email_verified: bool
    mfa_verified: bool = False
    email_otp_verified: bool = False
    aal: str | None = None
    is_owner: bool = False
    roles: list[RoleAssignmentOut] = Field(default_factory=list)
    teacher_profile_id: UUID | None = None
    latest_registration: RegistrationApplicationOut | None = None


class MeUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    display_name: str = Field(min_length=1, max_length=200)


class SubjectLinkOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject_id: UUID
    name: str
    is_primary: bool


class RevisionSnapshotOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    profile_id: UUID
    campus_id: UUID
    revision_no: int
    revision_kind: Literal[
        "registration_initial",
        "direct_publication",
        "sensitive_change_request",
        "sensitive_merge_publication",
    ]
    review_status: Literal[
        "draft",
        "pending_review",
        "changes_requested",
        "rejected",
        "approved",
        "not_required",
        "cancelled",
    ]
    base_published_revision_id: UUID | None = None
    changed_sensitive_fields: list[str] = Field(default_factory=list)
    request_version: int = 1
    full_name: str
    educational_qualifications: str | None = None
    biography: str | None = None
    employment_information: str | None = None
    teaching_interests: str | None = None
    profile_photo_object_key: str | None = None
    office_room_id: UUID | None = None
    department_id: UUID | None = None
    designation_id: UUID | None = None
    subjects: list[SubjectLinkOut] = Field(default_factory=list)
    submitted_at: datetime | None = None
    created_at: datetime


class ProfileReviewTeacherOut(BaseModel):
    """Teacher-visible review feedback (internal_notes intentionally omitted)."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    revision_id: UUID
    decision: Literal["approved", "rejected", "changes_requested"]
    teacher_message: str | None = None
    reviewed_at: datetime


class PrivateContactOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contact_email: str | None = None
    contact_phone: str | None = None
    updated_at: datetime | None = None


class PrivateContactUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    contact_email: str | None = Field(default=None, min_length=3, max_length=320)
    contact_phone: str | None = Field(default=None, min_length=3, max_length=50)


class RoomOptionOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    building_id: UUID
    building_name: str
    room_code: str
    floor_label: str | None = None
    public_label: str | None = None
    room_type: Literal["classroom", "lab", "office", "other"] = "classroom"
    is_active: bool


class TeacherPortalStateOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_id: UUID
    campus_id: UUID
    campus_name: str
    publication_state: Literal["unpublished", "published", "suspended", "archived"]
    published_revision_id: UUID | None = None
    current_revision_no: int
    suspension_reason: str | None = None
    archive_reason: str | None = None
    published_revision: RevisionSnapshotOut | None = None
    active_sensitive_request: RevisionSnapshotOut | None = None
    active_sensitive_requests: list[RevisionSnapshotOut] = Field(default_factory=list)
    sensitive_request_history: list[RevisionSnapshotOut] = Field(default_factory=list)
    recent_reviews: list[ProfileReviewTeacherOut] = Field(default_factory=list)
    private_contact: PrivateContactOut
    available_rooms: list[RoomOptionOut] = Field(default_factory=list)


class DirectPublicationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    base_published_revision_id: UUID
    biography: str | None = Field(default=None, max_length=10_000)
    employment_information: str | None = Field(default=None, max_length=10_000)
    teaching_interests: str | None = Field(default=None, max_length=10_000)
    profile_photo_object_key: str | None = Field(default=None, min_length=1, max_length=1000)
    office_room_id: UUID | None = None
    department_id: UUID | None = None
    designation_id: UUID | None = None
    subject_ids: list[UUID] = Field(default_factory=list, max_length=20)
    primary_subject_id: UUID | None = None


class ProfileVisibilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publication_state: Literal["published", "unpublished"]


class SensitiveChangeRequestUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    base_published_revision_id: UUID
    full_name: str = Field(min_length=1, max_length=200)
    educational_qualifications: str = Field(min_length=1, max_length=10_000)
    submit_now: bool = False


class PerFieldSensitiveRequestUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    field_name: Literal["full_name", "educational_qualifications"]
    base_published_revision_id: UUID
    proposed_value: str = Field(min_length=1, max_length=10_000)
    submit_now: bool = True


class PhotoStageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    filename: str = Field(min_length=1, max_length=255)
    content_type: Literal["image/jpeg", "image/png", "image/webp"]
    size_bytes: int = Field(ge=1, le=2_097_152)


class PhotoStageResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    object_key: str
    bucket: str = "faculty-photos"
    content_type: str
    max_size_bytes: int = 2_097_152
    public_url: str | None = None


class ClosureRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    reason: str = Field(min_length=1, max_length=2000)


class ClosureRequestOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    campus_id: UUID
    profile_id: UUID | None = None
    status: Literal["pending_review", "cancelled", "approved", "rejected"]
    email_confirmed_at: datetime
    reason: str
    requested_at: datetime
    cancelled_at: datetime | None = None
    reviewed_by: UUID | None = None
    reviewed_at: datetime | None = None
    reviewer_message: str | None = None


class AdminClosureDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["approved", "rejected"]
    reviewer_message: str = Field(min_length=1, max_length=2000)


class NotificationEventOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    recipient_user_id: UUID
    event_type: str
    channel: Literal["email", "in_app"]
    status: Literal["queued", "sent", "failed"]
    subject: str
    body_preview: str
    created_at: datetime


class ProjectOwnerOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    display_name: str
    mfa_verified_at: datetime | None = None
    status: Literal["active", "suspended_recovery", "departed", "removed"]
    created_at: datetime


class OwnerProposalVoteOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    owner_id: UUID
    owner_name: str
    vote: Literal["approve", "reject"]
    voted_at: datetime


class OwnerProposalOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    proposal_type: Literal[
        "appoint_campus_admin",
        "revoke_campus_admin",
        "add_owner",
        "remove_owner",
        "recover_owner",
        "depart_owner",
    ]
    target_user_id: UUID
    campus_id: UUID | None = None
    proposed_by_owner_id: UUID
    status: Literal["open", "approved", "rejected", "executed", "frozen"]
    required_threshold: Literal["two_thirds", "unanimous"]
    reason: str
    created_at: datetime
    decided_at: datetime | None = None
    votes: list[OwnerProposalVoteOut] = Field(default_factory=list)


class OwnerProposalCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    proposal_type: Literal[
        "appoint_campus_admin",
        "revoke_campus_admin",
        "add_owner",
        "remove_owner",
        "recover_owner",
        "depart_owner",
    ]
    target_user_id: UUID
    campus_id: UUID | None = None
    reason: str = Field(min_length=1, max_length=2000)


class OwnerVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vote: Literal["approve", "reject"]


class OwnerOverviewOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    owners: list[ProjectOwnerOut]
    proposals: list[OwnerProposalOut]
    active_campus_admins: list[RoleAssignmentOut]


class AdminRegistrationDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["approved", "rejected"]
    teacher_message: str | None = Field(default=None, max_length=2000)
    internal_notes: str | None = Field(default=None, max_length=4000)


class AdminSensitiveReviewQueueItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision_id: UUID
    profile_id: UUID
    profile_owner_user_id: UUID
    campus_id: UUID
    changed_sensitive_fields: list[str]
    request_version: int = 1
    current_full_name: str
    requested_full_name: str
    current_educational_qualifications: str | None = None
    requested_educational_qualifications: str | None = None
    submitted_at: datetime


class AdminProfileReviewDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["approved", "rejected", "changes_requested"]
    teacher_message: str | None = Field(default=None, max_length=2000)
    internal_notes: str | None = Field(default=None, max_length=4000)
    expected_request_version: int | None = Field(default=None, ge=1)


class AdminTeacherProfileSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_id: UUID
    user_id: UUID
    campus_id: UUID
    publication_state: Literal["unpublished", "published", "suspended", "archived"]
    published_revision_id: UUID | None = None
    current_revision_no: int
    full_name: str | None = None
    department_name: str | None = None
    designation_name: str | None = None
    suspension_reason: str | None = None
    archive_reason: str | None = None
    updated_at: datetime


class AdminTeacherStateUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    action: Literal["suspended", "reinstated", "archived"]
    reason: str = Field(min_length=1, max_length=2000)


class TaxonomyItemAdminOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    campus_id: UUID
    name: str
    code: str | None = None
    description: str | None = None
    department_id: UUID | None = None
    is_active: bool


class BuildingAdminOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    campus_id: UUID
    name: str
    code: str | None = None
    address: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    is_active: bool


class AdminTaxonomyBundleOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    departments: list[TaxonomyItemAdminOut]
    designations: list[TaxonomyItemAdminOut]
    subjects: list[TaxonomyItemAdminOut]
    buildings: list[BuildingAdminOut]
    rooms: list[RoomOptionOut]


class TaxonomyCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=200)
    code: str | None = Field(default=None, min_length=1, max_length=50)
    description: str | None = Field(default=None, max_length=2000)
    department_id: UUID | None = None


class TaxonomyUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=200)
    code: str | None = Field(default=None, min_length=1, max_length=50)
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None


class BuildingCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=200)
    code: str | None = Field(default=None, min_length=1, max_length=50)
    address: str | None = Field(default=None, max_length=500)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class BuildingUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=200)
    code: str | None = Field(default=None, min_length=1, max_length=50)
    address: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None


class RoomCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    building_id: UUID
    room_code: str = Field(min_length=1, max_length=50)
    floor_label: str | None = Field(default=None, max_length=100)
    public_label: str | None = Field(default=None, max_length=100)
    room_type: Literal["classroom", "lab", "office", "other"] = "classroom"


class RoomUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    room_code: str | None = Field(default=None, min_length=1, max_length=50)
    floor_label: str | None = Field(default=None, max_length=100)
    public_label: str | None = Field(default=None, max_length=100)
    room_type: Literal["classroom", "lab", "office", "other"] | None = None
    is_active: bool | None = None


class AdminAuditEventOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    actor_user_id: UUID | None = None
    campus_id: UUID | None = None
    action: str
    entity_type: str
    entity_id: UUID | None = None
    occurred_at: datetime
    request_id: UUID
    before_data: dict[str, object] | None = None
    after_data: dict[str, object] | None = None
    reason: str | None = None


class AdminAuditEventPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AdminAuditEventOut]
    pagination: PaginationMetadata


class TeacherInvitationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    invited_email: str = Field(min_length=5, max_length=320)
    invited_full_name: str | None = Field(default=None, min_length=1, max_length=200)
    expires_in_days: int = Field(default=7, ge=1, le=30)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("invited_email")
    @classmethod
    def validate_invited_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        local, sep, domain = normalized.partition("@")
        if not sep or not local or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Enter a valid institutional email address")
        return normalized


class TeacherInvitationOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    campus_id: UUID
    invited_email: str
    invited_full_name: str | None = None
    status: Literal["pending", "accepted", "revoked", "expired"]
    notes: str | None = None
    invited_by: UUID
    accepted_user_id: UUID | None = None
    accepted_application_id: UUID | None = None
    expires_at: datetime
    accepted_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime


class TeacherInvitationCreateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    invitation: TeacherInvitationOut
    invite_token: str


class TeacherInvitationVerifyOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    campus_id: UUID
    campus_name: str
    campus_slug: str
    invited_email: str
    invited_full_name: str | None = None
    status: Literal["pending", "accepted", "revoked", "expired"]
    expires_at: datetime


class BulkInvitationImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    csv_text: str = Field(min_length=1, max_length=262_144)
    expires_in_days: int = Field(default=14, ge=1, le=30)
    dry_run: bool = True


class BulkInvitationRowResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    row_number: int
    invited_email: str
    invited_full_name: str | None = None
    notes: str | None = None
    status: Literal["valid", "created", "duplicate", "invalid"]
    error: str | None = None
    invitation_id: UUID | None = None
    invite_token: str | None = None


class BulkInvitationImportResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dry_run: bool
    total_rows: int
    valid_count: int
    created_count: int
    duplicate_count: int
    invalid_count: int
    rows: list[BulkInvitationRowResult]
