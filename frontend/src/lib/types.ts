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

export type DayOfWeek = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type TimetableEntryType =
  | "lecture"
  | "lab"
  | "tutorial"
  | "office_hour"
  | "free_period"
  | "break"
  | "other";
export type TimetableExceptionType =
  | "holiday"
  | "cancelled"
  | "substitution"
  | "rescheduled";

export interface CampusPublic {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  teacher_invites_only?: boolean;
  operating_days?: DayOfWeek[];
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
  mfa_verified?: boolean;
  email_otp_verified?: boolean;
  aal?: string | null;
  is_owner?: boolean;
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
  request_version?: number;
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
  room_type?: "classroom" | "lab" | "office" | "other";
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
  bucket: string;
  content_type: string;
  max_size_bytes: number;
  public_url?: string | null;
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
  request_version?: number;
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
  last_state_action?: "suspended" | "reinstated" | "archived" | null;
  previous_publication_state?:
    | "unpublished"
    | "published"
    | "suspended"
    | "archived"
    | null;
  last_state_changed_at?: string | null;
  updated_at: string;
}

export interface AdminSensitiveReviewHistoryItem {
  revision_id: string;
  profile_id: string;
  current_full_name: string;
  requested_full_name: string;
  changed_sensitive_fields: string[];
  decision: "approved" | "rejected" | "changes_requested";
  teacher_message: string | null;
  reviewed_at: string;
}

export interface OwnerAdminAccount {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  role_key: "campus_admin" | "dept_admin";
  campus_id: string;
  campus_name: string;
  department_name: string | null;
  status: "active" | "deactivated";
  mfa_enabled: boolean;
  permissions: string[];
  created_at: string;
  last_active_at: string | null;
}

export interface OwnerDepartmentAdminMember {
  id: string;
  full_name: string;
  email: string;
  department: string;
  designation: string;
  is_dept_admin: boolean;
  status: "active" | "suspended" | "inactive";
  free_time_building: string | null;
}

export interface OwnerSystemChangeRequest {
  id: string;
  title: string;
  category:
    | "security"
    | "policy"
    | "access_control"
    | "infrastructure"
    | "governance";
  requested_by: string;
  impact: "high" | "critical" | "medium";
  summary: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  decided_at: string | null;
}

export interface OwnerSystemHealthMetric {
  id: string;
  service: string;
  status: "healthy" | "degraded" | "down";
  uptime_pct: number;
  latency_ms: number;
  requests_24h: number;
  error_rate_pct: number;
}

export interface OwnerApiUsagePoint {
  endpoint: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  calls_24h: number;
  avg_ms: number;
  error_pct: number;
}

export interface OwnerUserGrowthPoint {
  label: string;
  students: number;
  teachers: number;
  admins: number;
  total: number;
}

export interface OwnerInstitutionSettings {
  institution_name: string;
  campus_code: string;
  support_email: string;
  student_portal_open_access: boolean;
  faculty_invite_only: boolean;
  admin_redo_window_hours: number;
  require_mfa_owner: boolean;
  require_mfa_admin: boolean;
  require_mfa_teacher: boolean;
  session_timeout_minutes: number;
  maintenance_mode: boolean;
  operating_days: DayOfWeek[];
}

export interface OwnerConsoleData {
  admin_accounts: OwnerAdminAccount[];
  role_permissions: Record<string, string[]>;
  faculty_and_dept_admins: OwnerDepartmentAdminMember[];
  system_change_requests: OwnerSystemChangeRequest[];
  system_audit_logs: AdminAuditEvent[];
  system_health: OwnerSystemHealthMetric[];
  api_usage: OwnerApiUsagePoint[];
  user_growth: Record<"7d" | "30d" | "90d" | "1y", OwnerUserGrowthPoint[]>;
  settings: OwnerInstitutionSettings;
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

export interface TeacherInvitation {
  id: string;
  campus_id: string;
  invited_email: string;
  invited_full_name: string | null;
  status: "pending" | "accepted" | "revoked" | "expired";
  notes: string | null;
  invited_by: string;
  accepted_user_id: string | null;
  accepted_application_id: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface TeacherInvitationCreateResponse {
  invitation: TeacherInvitation;
  invite_token: string;
}

export interface TeacherInvitationVerify {
  id: string;
  campus_id: string;
  campus_name: string;
  campus_slug: string;
  invited_email: string;
  invited_full_name: string | null;
  status: "pending" | "accepted" | "revoked" | "expired";
  expires_at: string;
}

export interface BulkInvitationRowResult {
  row_number: number;
  invited_email: string;
  invited_full_name: string | null;
  notes: string | null;
  status: "valid" | "created" | "duplicate" | "invalid";
  error: string | null;
  invitation_id: string | null;
  invite_token: string | null;
}

export interface BulkInvitationImportResponse {
  dry_run: boolean;
  total_rows: number;
  valid_count: number;
  created_count: number;
  duplicate_count: number;
  invalid_count: number;
  rows: BulkInvitationRowResult[];
}

export type PlanTier = "free" | "starter" | "growth" | "enterprise";
export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "grace_readonly"
  | "suspended";

export interface OwnerCampusTenant {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  is_active: boolean;
  plan_tier: PlanTier;
  subscription_status: SubscriptionStatus;
  max_teachers: number;
  max_admins: number;
  trial_ends_at: string | null;
  brand_color: string;
  billing_contact_email: string | null;
  teacher_count: number;
  admin_count: number;
  created_at: string;
}

export type TeacherAvailabilityStatus =
  | "available"
  | "in_class"
  | "busy"
  | "on_leave"
  | "unspecified";

export interface TeacherAvailability {
  profile_id: string;
  status: TeacherAvailabilityStatus;
  note: string | null;
  expires_at: string | null;
  updated_at: string | null;
}

export interface BuildingOption {
  id: string;
  name: string;
  code: string | null;
  is_active: boolean;
}

export interface PublicTimetableException {
  exception_id: string;
  entry_id: string;
  exception_date: string;
  exception_type: TimetableExceptionType;
  replacement_building_name: string | null;
  replacement_building_code: string | null;
  replacement_room_code: string | null;
  replacement_room_public_label: string | null;
  replacement_start_time: string | null;
  replacement_end_time: string | null;
  public_note: string | null;
}

export interface PublicTimetableSlot {
  entry_id: string;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  entry_type: TimetableEntryType;
  subject_name: string | null;
  class_course: string | null;
  class_section: string | null;
  building_name: string | null;
  building_code: string | null;
  room_code: string | null;
  room_public_label: string | null;
  room_type: "classroom" | "lab" | "office" | "other" | null;
  effective_from: string | null;
  effective_until: string | null;
  needs_location_review: boolean;
  exceptions: PublicTimetableException[];
  updated_at: string;
}

export interface TeacherFreeTimeLocation {
  building_name: string | null;
  building_code: string | null;
  room_code: string | null;
  room_label: string | null;
  floor_label: string | null;
  hours_note: string | null;
}

export interface PublicTeacherTimetable {
  teacher_id: string;
  teacher_full_name: string;
  campus_id: string;
  campus_slug: string;
  campus_name: string;
  campus_timezone: string;
  operating_days: DayOfWeek[];
  timetable_version: number;
  last_updated_at: string | null;
  has_published_timetable: boolean;
  free_time_location?: TeacherFreeTimeLocation | null;
  slots: PublicTimetableSlot[];
}

export interface TimetableConflictWarning {
  entry_id: string;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  building_name: string;
  room_code: string;
  other_teacher_name: string;
  other_entry_id: string;
  message: string;
}

export interface TeacherTimetableEntry {
  id: string;
  profile_id: string;
  campus_id: string;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  entry_type: TimetableEntryType;
  subject_id: string | null;
  subject_name: string | null;
  subject_label: string | null;
  class_course: string | null;
  class_section: string | null;
  building_id: string | null;
  building_name: string | null;
  building_code: string | null;
  room_id: string | null;
  room_code: string | null;
  room_public_label: string | null;
  room_type: "classroom" | "lab" | "office" | "other" | null;
  effective_from: string | null;
  effective_until: string | null;
  status: "draft" | "published";
  needs_location_review: boolean;
  internal_notes: string | null;
  entry_version: number;
  exceptions: PublicTimetableException[];
  created_at: string;
  updated_at: string;
}

export interface TimetableAuditEvent {
  id: string;
  actor_user_id: string;
  timetable_entry_id: string | null;
  action: string;
  timetable_version: number;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  occurred_at: string;
}

export interface TeacherTimetablePortal {
  profile_id: string;
  campus_id: string;
  campus_name: string;
  campus_timezone: string;
  operating_days: DayOfWeek[];
  timetable_version: number;
  last_updated_at: string | null;
  entries: TeacherTimetableEntry[];
  room_conflicts: TimetableConflictWarning[];
  available_buildings: BuildingOption[];
  available_rooms: RoomOption[];
  available_subjects: TaxonomyItemPublic[];
  audit_history: TimetableAuditEvent[];
}

export interface AdminTeacherTimetableSummary {
  profile_id: string;
  teacher_full_name: string;
  publication_state: string;
  timetable_version: number;
  last_updated_at: string | null;
  published_count: number;
  draft_count: number;
  needs_location_review_count: number;
  slots: TeacherTimetableEntry[];
}

export interface AdminTimetableOverview {
  campus_id: string;
  campus_name: string;
  campus_timezone: string;
  operating_days: DayOfWeek[];
  teacher_timetables: AdminTeacherTimetableSummary[];
  room_conflicts: TimetableConflictWarning[];
}

export interface PublicCampusScheduleTeacher {
  id: string;
  full_name: string;
  department: string | null;
  designation: string | null;
  published_slot_count: number;
}

export interface PublicCampusScheduleSlot {
  entry_id: string;
  teacher_id: string;
  teacher_full_name: string;
  department: string | null;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  entry_type: TimetableEntryType;
  subject_name: string | null;
  class_course: string | null;
  class_section: string | null;
  building_name: string | null;
  building_code: string | null;
  room_code: string | null;
  room_public_label: string | null;
  room_type: "classroom" | "lab" | "office" | "other" | null;
}

export interface PublicCampusTimetableOverview {
  campus_id: string;
  campus_slug: string;
  campus_name: string;
  campus_timezone: string;
  operating_days: DayOfWeek[];
  selected_day: DayOfWeek;
  teachers: PublicCampusScheduleTeacher[];
  classes: PublicCampusScheduleSlot[];
  free_slots: PublicCampusScheduleSlot[];
}
