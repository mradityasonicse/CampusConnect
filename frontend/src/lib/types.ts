export interface PaginationMetadata {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface APIErrorResponse {
  error_code: string;
  message: string;
  details?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

export interface CampusPublic {
  id: string;
  name: string;
  slug: string;
  timezone: string;
}

export interface TaxonomyItemPublic {
  id: string;
  campus_id: string;
  name: string;
  code: string | null;
  department_id: string | null;
}

export interface PublicTaxonomyCatalog {
  campus: CampusPublic;
  departments: TaxonomyItemPublic[];
  designations: TaxonomyItemPublic[];
  subjects: TaxonomyItemPublic[];
}

export interface PublicTeacherDirectoryItem {
  id: string;
  campus_slug: string;
  campus_name: string;
  full_name: string;
  photo_url: string | null;
  designation: string | null;
  department: string | null;
  educational_qualifications: string;
  subjects: string[];
  biography: string | null;
  updated_at: string;
}

export interface PublicTeacherDirectoryPage {
  items: PublicTeacherDirectoryItem[];
  pagination: PaginationMetadata;
}

export interface RoleAssignment {
  id: string;
  role_key: "teacher" | "campus_admin";
  campus_id: string;
  campus_name: string;
  campus_slug: string;
  assigned_at: string;
}

export interface RegistrationApplication {
  id: string;
  user_id: string;
  campus_id: string;
  campus_name: string | null;
  status: "pending_verification" | "pending_approval" | "approved" | "rejected";
  email_verified_at: string | null;
  submitted_at: string | null;
  initial_full_name: string;
  initial_educational_qualifications: string | null;
  supersedes_application_id: string | null;
  decision: "approved" | "rejected" | null;
  teacher_message: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MeResponse {
  user_id: string;
  display_name: string;
  account_status: "active" | "suspended" | "closed";
  email_verified: boolean;
  roles: RoleAssignment[];
  teacher_profile_id: string | null;
  latest_registration: RegistrationApplication | null;
}

export interface SubjectLink {
  subject_id: string;
  name: string;
  is_primary: boolean;
}

export interface RevisionSnapshot {
  id: string;
  profile_id: string;
  campus_id: string;
  revision_no: number;
  revision_kind:
    | "registration_initial"
    | "direct_publication"
    | "sensitive_change_request"
    | "sensitive_merge_publication";
  review_status:
    | "draft"
    | "pending_review"
    | "changes_requested"
    | "rejected"
    | "approved"
    | "not_required"
    | "cancelled";
  base_published_revision_id: string | null;
  changed_sensitive_fields: string[];
  full_name: string;
  educational_qualifications: string | null;
  biography: string | null;
  employment_information: string | null;
  teaching_interests: string | null;
  profile_photo_object_key: string | null;
  office_room_id: string | null;
  department_id: string | null;
  designation_id: string | null;
  subjects: SubjectLink[];
  submitted_at: string | null;
  created_at: string;
}

export interface ProfileReviewTeacher {
  id: string;
  revision_id: string;
  decision: "approved" | "rejected" | "changes_requested";
  teacher_message: string | null;
  reviewed_at: string;
}

export interface PrivateContact {
  contact_email: string | null;
  contact_phone: string | null;
  updated_at: string | null;
}

export interface RoomOption {
  id: string;
  building_id: string;
  building_name: string;
  room_code: string;
  floor_label: string | null;
  public_label: string | null;
  is_active: boolean;
}

export interface TeacherPortalState {
  profile_id: string;
  campus_id: string;
  campus_name: string;
  publication_state: "unpublished" | "published" | "suspended" | "archived";
  published_revision_id: string | null;
  current_revision_no: number;
  suspension_reason: string | null;
  archive_reason: string | null;
  published_revision: RevisionSnapshot | null;
  active_sensitive_request: RevisionSnapshot | null;
  active_sensitive_requests?: RevisionSnapshot[];
  sensitive_request_history?: RevisionSnapshot[];
  recent_reviews: ProfileReviewTeacher[];
  private_contact: PrivateContact;
  available_rooms: RoomOption[];
}

export interface PhotoStageResponse {
  object_key: string;
  content_type: string;
  max_size_bytes: number;
}

export interface ClosureRequest {
  id: string;
  user_id: string;
  campus_id: string;
  profile_id: string | null;
  status: "pending_review" | "cancelled" | "approved" | "rejected";
  email_confirmed_at: string;
  reason: string;
  requested_at: string;
  cancelled_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_message: string | null;
}

export interface NotificationEvent {
  id: string;
  recipient_user_id: string;
  event_type: string;
  channel: "email" | "in_app";
  status: "queued" | "sent" | "failed";
  subject: string;
  body_preview: string;
  created_at: string;
}

export interface ProjectOwner {
  id: string;
  user_id: string;
  display_name: string;
  mfa_verified_at: string | null;
  status: "active" | "suspended_recovery" | "departed" | "removed";
  created_at: string;
}

export interface OwnerProposalVote {
  id: string;
  owner_id: string;
  owner_name: string;
  vote: "approve" | "reject";
  voted_at: string;
}

export interface OwnerProposal {
  id: string;
  proposal_type:
    | "appoint_campus_admin"
    | "revoke_campus_admin"
    | "add_owner"
    | "remove_owner"
    | "recover_owner"
    | "depart_owner";
  target_user_id: string;
  campus_id: string | null;
  proposed_by_owner_id: string;
  status: "open" | "approved" | "rejected" | "executed" | "frozen";
  required_threshold: "two_thirds" | "unanimous";
  reason: string;
  created_at: string;
  decided_at: string | null;
  votes: OwnerProposalVote[];
}

export interface OwnerOverview {
  owners: ProjectOwner[];
  proposals: OwnerProposal[];
  active_campus_admins: RoleAssignment[];
}

export interface AdminSensitiveReviewQueueItem {
  revision_id: string;
  profile_id: string;
  profile_owner_user_id: string;
  campus_id: string;
  changed_sensitive_fields: string[];
  current_full_name: string;
  requested_full_name: string;
  current_educational_qualifications: string | null;
  requested_educational_qualifications: string | null;
  submitted_at: string;
}

export interface AdminTeacherProfileSummary {
  profile_id: string;
  user_id: string;
  campus_id: string;
  publication_state: "unpublished" | "published" | "suspended" | "archived";
  published_revision_id: string | null;
  current_revision_no: number;
  full_name: string | null;
  department_name: string | null;
  designation_name: string | null;
  suspension_reason: string | null;
  archive_reason: string | null;
  updated_at: string;
}

export interface TaxonomyItemAdmin {
  id: string;
  campus_id: string;
  name: string;
  code: string | null;
  description: string | null;
  department_id: string | null;
  is_active: boolean;
}

export interface BuildingAdmin {
  id: string;
  campus_id: string;
  name: string;
  code: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
}

export interface AdminTaxonomyBundle {
  departments: TaxonomyItemAdmin[];
  designations: TaxonomyItemAdmin[];
  subjects: TaxonomyItemAdmin[];
  buildings: BuildingAdmin[];
  rooms: RoomOption[];
}

export interface AdminAuditEvent {
  id: string;
  actor_user_id: string | null;
  campus_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  occurred_at: string;
  request_id: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  reason: string | null;
}

export interface AdminAuditEventPage {
  items: AdminAuditEvent[];
  pagination: PaginationMetadata;
}
