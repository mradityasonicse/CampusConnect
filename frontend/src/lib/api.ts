import type {
  APIErrorResponse,
  AdminAuditEventPage,
  AdminSensitiveReviewHistoryItem,
  AdminSensitiveReviewQueueItem,
  AdminTaxonomyBundle,
  AdminTeacherProfileSummary,
  AdminTimetableOverview,
  BuildingAdmin,
  BulkInvitationImportResponse,
  CampusPublic,
  ClosureRequest,
  DayOfWeek,
  MeResponse,
  NotificationEvent,
  OwnerCampusTenant,
  OwnerConsoleData,
  OwnerInstitutionSettings,
  OwnerOverview,
  PlanTier,
  SubscriptionStatus,
  PhotoStageResponse,
  PrivateContact,
  PublicCampusTimetableOverview,
  PublicTaxonomyCatalog,
  PublicTeacherDirectoryItem,
  PublicTeacherDirectoryPage,
  PublicTeacherTimetable,
  RegistrationApplication,
  RoomOption,
  TaxonomyItemAdmin,
  TeacherAvailability,
  TeacherAvailabilityStatus,
  TeacherInvitation,
  TeacherInvitationCreateResponse,
  TeacherInvitationVerify,
  TeacherPortalState,
  TeacherTimetablePortal,
  TimetableEntryType,
  TimetableExceptionType,
} from "./types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:8000/api/v1"
).replace(/\/+$/, "");

export class ApiClientError extends Error {
  status: number;
  errorCode: string;
  details: APIErrorResponse["details"];

  constructor(
    status: number,
    errorCode: string,
    message: string,
    details?: APIErrorResponse["details"]
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    cacheMode?: RequestCache;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const method = options.method ?? "GET";
  const cacheMode: RequestCache =
    options.cacheMode ??
    (!options.token && method === "GET" ? "default" : "no-store");

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: cacheMode,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const err = payload as Partial<APIErrorResponse> | null;
    throw new ApiClientError(
      res.status,
      err?.error_code || "HTTP_ERROR",
      err?.message || `Request failed (${res.status})`,
      err?.details ?? null
    );
  }

  return payload as T;
}

export const api = {
  // Public directory & catalog
  listCampuses: () =>
    apiFetch<CampusPublic[]>("/campuses"),

  getPublicTaxonomy: (campusSlug?: string) => {
    const qs = campusSlug ? `?campus_slug=${encodeURIComponent(campusSlug)}` : "";
    return apiFetch<PublicTaxonomyCatalog>(`/catalog/taxonomy${qs}`);
  },

  searchTeachers: (params: {
    q?: string;
    campus_slug?: string;
    department?: string;
    designation?: string;
    subject?: string;
    page?: number;
    page_size?: number;
  }) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.campus_slug) search.set("campus_slug", params.campus_slug);
    if (params.department) search.set("department", params.department);
    if (params.designation) search.set("designation", params.designation);
    if (params.subject) search.set("subject", params.subject);
    if (params.page) search.set("page", String(params.page));
    if (params.page_size) search.set("page_size", String(params.page_size));
    const qs = search.toString();
    return apiFetch<PublicTeacherDirectoryPage>(`/teachers${qs ? `?${qs}` : ""}`);
  },

  getTeacher: (teacherId: string) =>
    apiFetch<PublicTeacherDirectoryItem>(
          `/teachers/${encodeURIComponent(teacherId)}`
        ),

  getTeacherAvailability: (teacherId: string) =>
    apiFetch<TeacherAvailability>(
      `/teachers/${encodeURIComponent(teacherId)}/availability`
    ),

  getMyAvailability: (token: string) =>
    apiFetch<TeacherAvailability>("/teacher/profile/availability", { token }),

  updateMyAvailability: (
    token: string,
    body: {
      status: TeacherAvailabilityStatus;
      note?: string | null;
      expires_in_hours?: number;
    }
  ) =>
    apiFetch<TeacherAvailability>("/teacher/profile/availability", {
      method: "PATCH",
      token,
      body,
    }),

  getTeacherTimetable: (teacherId: string, weekDate?: string) => {
    const qs = weekDate ? `?week_date=${encodeURIComponent(weekDate)}` : "";
    return apiFetch<PublicTeacherTimetable>(
      `/teachers/${encodeURIComponent(teacherId)}/timetable${qs}`
    );
  },

  getCampusTimetableOverview: (params: {
    campus_slug?: string;
    day_of_week?: DayOfWeek;
    department?: string;
  } = {}) => {
    const search = new URLSearchParams();
    if (params.campus_slug) search.set("campus_slug", params.campus_slug);
    if (params.day_of_week) search.set("day_of_week", params.day_of_week);
    if (params.department) search.set("department", params.department);
    const qs = search.toString();
    return apiFetch<PublicCampusTimetableOverview>(
      `/timetables/overview${qs ? `?${qs}` : ""}`
    );
  },

  verifyTeacherInvitation: (token: string) =>
    apiFetch<TeacherInvitationVerify>(
          `/teacher-invitations/verify?token=${encodeURIComponent(token)}`
        ),

  // Authenticated account & registration
  getMe: (token: string) =>
    apiFetch<MeResponse>("/me", { token }),

  updateDisplayName: (token: string, displayName: string) =>
    apiFetch<MeResponse>("/me", {
          method: "PATCH",
          token,
          body: { display_name: displayName },
        }),

  deactivateMe: (token: string) =>
    apiFetch<MeResponse>("/me/deactivate", { method: "POST", token }),

  listMyRegistrations: (token: string) =>
    apiFetch<RegistrationApplication[]>("/teacher-registrations/me", {
          token,
        }),

  submitRegistration: (
    token: string,
    body: {
      campus_id: string;
      initial_full_name: string;
      initial_educational_qualifications: string;
      supersedes_application_id?: string | null;
      invite_token?: string | null;
    }
  ) =>
    apiFetch<RegistrationApplication>("/teacher-registrations", {
      method: "POST",
      token,
      body,
    }),

  // Teacher Portal
  getTeacherPortal: (token: string) =>
    apiFetch<TeacherPortalState>("/teacher/profile", { token }),

  publishDirect: (
    token: string,
    body: {
      base_published_revision_id: string;
      biography: string | null;
      employment_information: string | null;
      teaching_interests: string | null;
      profile_photo_object_key: string | null;
      office_room_id: string | null;
      department_id: string | null;
      designation_id: string | null;
      subject_ids: string[];
      primary_subject_id: string | null;
    }
  ) =>
    apiFetch<TeacherPortalState>("/teacher/profile/publish-direct", {
          method: "POST",
          token,
          body,
        }),

  setVisibility: (token: string, publication_state: "published" | "unpublished") =>
    apiFetch<TeacherPortalState>("/teacher/profile/visibility", {
          method: "PATCH",
          token,
          body: { publication_state },
        }),

  upsertSensitiveRequest: (
    token: string,
    body: {
      base_published_revision_id: string;
      full_name: string;
      educational_qualifications: string;
      submit_now: boolean;
    }
  ) =>
    apiFetch<TeacherPortalState>("/teacher/profile/sensitive-requests", {
          method: "POST",
          token,
          body,
        }),

  deleteSensitiveDraft: (token: string, revisionId: string) =>
    apiFetch<TeacherPortalState>(
          `/teacher/profile/sensitive-requests/${encodeURIComponent(revisionId)}`,
          { method: "DELETE", token }
        ),

  updatePrivateContact: (
    token: string,
    body: { contact_email: string | null; contact_phone: string | null }
  ) =>
    apiFetch<PrivateContact>("/teacher/profile/private-contact", {
          method: "PUT",
          token,
          body,
        }),

  // Campus Admin Console
  listAdminRegistrations: (token: string, campusId: string, statusFilter?: string) => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    return apiFetch<RegistrationApplication[]>(
      `/admin/campuses/${encodeURIComponent(campusId)}/registrations${qs}`,
      { token }
    );
  },

  decideRegistration: (
    token: string,
    campusId: string,
    applicationId: string,
    body: {
      decision: "approved" | "rejected";
      teacher_message?: string | null;
      internal_notes?: string | null;
    }
  ) =>
    apiFetch<RegistrationApplication>(
          `/admin/campuses/${encodeURIComponent(campusId)}/registrations/${encodeURIComponent(
            applicationId
          )}/decision`,
          { method: "POST", token, body }
        ),

  redoRegistrationDecision: (
    token: string,
    campusId: string,
    applicationId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected";
      reason: string;
    }
  ) =>
    apiFetch<RegistrationApplication>(
          `/admin/campuses/${encodeURIComponent(campusId)}/registrations/${encodeURIComponent(
            applicationId
          )}/redo`,
          { method: "POST", token, body }
        ),

  listAdminProfileReviewHistory: (token: string, campusId: string) =>
    apiFetch<AdminSensitiveReviewHistoryItem[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/profile-reviews/history`,
          { token }
        ),

  redoProfileReviewDecision: (
    token: string,
    campusId: string,
    revisionId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected" | "changes_requested";
      reason: string;
    }
  ) =>
    apiFetch<Record<string, unknown>>(
          `/admin/campuses/${encodeURIComponent(campusId)}/profile-reviews/${encodeURIComponent(
            revisionId
          )}/redo`,
          { method: "POST", token, body }
        ),

  addAdminTeacher: (
    token: string,
    campusId: string,
    body: {
      full_name: string;
      department_name: string;
      designation_name: string;
      educational_qualifications: string;
      office_room_id?: string | null;
    }
  ) =>
    apiFetch<AdminTeacherProfileSummary>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers`,
          { method: "POST", token, body }
        ),

  redoTeacherState: (
    token: string,
    campusId: string,
    profileId: string,
    body: { reason: string }
  ) =>
    apiFetch<AdminTeacherProfileSummary>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers/${encodeURIComponent(
            profileId
          )}/state/redo`,
          { method: "POST", token, body }
        ),

  listAdminProfileReviews: (token: string, campusId: string) =>
    apiFetch<AdminSensitiveReviewQueueItem[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/profile-reviews`,
          { token }
        ),

  decideProfileReview: (
    token: string,
    campusId: string,
    revisionId: string,
    body: {
      decision: "approved" | "rejected" | "changes_requested";
      teacher_message?: string | null;
      internal_notes?: string | null;
      expected_request_version?: number | null;
    }
  ) =>
    apiFetch<Record<string, unknown>>(
          `/admin/campuses/${encodeURIComponent(campusId)}/profile-reviews/${encodeURIComponent(
            revisionId
          )}/decision`,
          { method: "POST", token, body }
        ),

  listAdminTeachers: (token: string, campusId: string) =>
    apiFetch<AdminTeacherProfileSummary[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers`,
          { token }
        ),

  updateAdminTeacherState: (
    token: string,
    campusId: string,
    profileId: string,
    body: { action: "suspended" | "reinstated" | "archived"; reason: string }
  ) =>
    apiFetch<AdminTeacherProfileSummary>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers/${encodeURIComponent(
            profileId
          )}/state`,
          { method: "POST", token, body }
        ),

  getAdminTaxonomy: (token: string, campusId: string) =>
    apiFetch<AdminTaxonomyBundle>(
          `/admin/campuses/${encodeURIComponent(campusId)}/taxonomy`,
          { token }
        ),

  createDepartment: (
    token: string,
    campusId: string,
    body: { name: string; code?: string | null; description?: string | null }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/departments`,
          { method: "POST", token, body }
        ),

  updateDepartment: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/departments/${encodeURIComponent(
            id
          )}`,
          { method: "PATCH", token, body }
        ),

  createDesignation: (
    token: string,
    campusId: string,
    body: { name: string; code?: string | null }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/designations`,
          { method: "POST", token, body }
        ),

  updateDesignation: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/designations/${encodeURIComponent(
            id
          )}`,
          { method: "PATCH", token, body }
        ),

  createSubject: (
    token: string,
    campusId: string,
    body: { name: string; code?: string | null; department_id?: string | null }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/subjects`,
          { method: "POST", token, body }
        ),

  updateSubject: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/subjects/${encodeURIComponent(
            id
          )}`,
          { method: "PATCH", token, body }
        ),

  createBuilding: (
    token: string,
    campusId: string,
    body: { name: string; code?: string | null; address?: string | null }
  ) =>
    apiFetch<BuildingAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/buildings`,
          { method: "POST", token, body }
        ),

  updateBuilding: (
    token: string,
    campusId: string,
    buildingId: string,
    body: { is_active?: boolean; name?: string; code?: string | null }
  ) =>
    apiFetch<BuildingAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/buildings/${encodeURIComponent(
            buildingId
          )}`,
          { method: "PATCH", token, body }
        ),

  createRoom: (
    token: string,
    campusId: string,
    body: {
      building_id: string;
      room_code: string;
      floor_label?: string | null;
      public_label?: string | null;
      room_type?: "classroom" | "lab" | "office" | "other";
    }
  ) =>
    apiFetch<RoomOption>(
          `/admin/campuses/${encodeURIComponent(campusId)}/rooms`,
          { method: "POST", token, body }
        ),

  updateRoom: (
    token: string,
    campusId: string,
    roomId: string,
    body: {
      is_active?: boolean;
      room_type?: "classroom" | "lab" | "office" | "other";
      public_label?: string | null;
    }
  ) =>
    apiFetch<RoomOption>(
          `/admin/campuses/${encodeURIComponent(campusId)}/rooms/${encodeURIComponent(
            roomId
          )}`,
          { method: "PATCH", token, body }
        ),

  listTeacherInvitations: (token: string, campusId: string) =>
    apiFetch<TeacherInvitation[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/invitations`,
          { token }
        ),

  createTeacherInvitation: (
    token: string,
    campusId: string,
    body: {
      invited_email: string;
      invited_full_name?: string | null;
      expires_in_days?: number;
      notes?: string | null;
    }
  ) =>
    apiFetch<TeacherInvitationCreateResponse>(
          `/admin/campuses/${encodeURIComponent(campusId)}/invitations`,
          { method: "POST", token, body }
        ),

  bulkImportTeacherInvitations: (
    token: string,
    campusId: string,
    body: {
      csv_text: string;
      expires_in_days?: number;
      dry_run: boolean;
    }
  ) =>
    apiFetch<BulkInvitationImportResponse>(
      `/admin/campuses/${encodeURIComponent(campusId)}/invitations/bulk`,
      { method: "POST", token, body }
    ),

  revokeTeacherInvitation: (
    token: string,
    campusId: string,
    invitationId: string
  ) =>
    apiFetch<TeacherInvitation>(
          `/admin/campuses/${encodeURIComponent(campusId)}/invitations/${encodeURIComponent(
            invitationId
          )}/revoke`,
          { method: "POST", token }
        ),

  getAdminTimetables: (token: string, campusId: string) =>
    apiFetch<AdminTimetableOverview>(
          `/admin/campuses/${encodeURIComponent(campusId)}/timetables`,
          { token }
        ),

  listAuditEvents: (token: string, campusId: string, page = 1, pageSize = 25) =>
    apiFetch<AdminAuditEventPage>(
          `/admin/campuses/${encodeURIComponent(
            campusId
          )}/audit-events?page=${page}&page_size=${pageSize}`,
          { token }
        ),

  // Per-field sensitive requests, cancellation & photo staging
  upsertPerFieldSensitiveRequest: (
    token: string,
    body: {
      field_name: "full_name" | "educational_qualifications";
      base_published_revision_id: string;
      proposed_value: string;
      submit_now: boolean;
    }
  ) =>
    apiFetch<TeacherPortalState>("/teacher/profile/sensitive-requests/field", {
          method: "POST",
          token,
          body,
        }),

  cancelSensitiveRequest: (token: string, revisionId: string) =>
    apiFetch<TeacherPortalState>(
          `/teacher/profile/sensitive-requests/${encodeURIComponent(
            revisionId
          )}/cancel`,
          { method: "POST", token }
        ),

  stagePhoto: (
    token: string,
    body: {
      filename: string;
      content_type: "image/jpeg" | "image/png" | "image/webp";
      size_bytes: number;
    }
  ) =>
    apiFetch<PhotoStageResponse>("/teacher/profile/photo-stage", {
          method: "POST",
          token,
          body,
        }),

  // Controlled account closure & notifications
  listMyClosureRequests: (token: string) =>
    apiFetch<ClosureRequest[]>("/me/closure-requests", { token }),

  submitClosureRequest: (token: string, body: { reason: string }) =>
    apiFetch<ClosureRequest>("/me/closure-requests", {
          method: "POST",
          token,
          body,
        }),

  cancelClosureRequest: (token: string, closureId: string) =>
    apiFetch<ClosureRequest>(
          `/me/closure-requests/${encodeURIComponent(closureId)}/cancel`,
          { method: "POST", token }
        ),

  listNotifications: (token: string) =>
    apiFetch<NotificationEvent[]>("/me/notifications", { token }),

  listAdminClosureRequests: (token: string, campusId: string) =>
    apiFetch<ClosureRequest[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/closure-requests`,
          { token }
        ),

  decideClosureRequest: (
    token: string,
    campusId: string,
    closureId: string,
    body: { decision: "approved" | "rejected"; reviewer_message: string }
  ) =>
    apiFetch<ClosureRequest>(
          `/admin/campuses/${encodeURIComponent(
            campusId
          )}/closure-requests/${encodeURIComponent(closureId)}/decision`,
          { method: "POST", token, body }
        ),

  redoClosureDecision: (
    token: string,
    campusId: string,
    closureId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected";
      reason: string;
    }
  ) =>
    apiFetch<ClosureRequest>(
          `/admin/campuses/${encodeURIComponent(
            campusId
          )}/closure-requests/${encodeURIComponent(closureId)}/redo`,
          { method: "POST", token, body }
        ),

  // Project Owner Console (8 Governance Controls + Total Users Graph)
  getOwnerConsoleData: (token: string) =>
    apiFetch<OwnerConsoleData>("/owner/console", { token }),

  createOwnerAdminAccount: (
    token: string,
    body: {
      full_name: string;
      email: string;
      role_key: "campus_admin" | "dept_admin";
      department_name?: string | null;
      permissions: string[];
    }
  ) =>
    apiFetch<OwnerConsoleData>("/owner/admins", {
          method: "POST",
          token,
          body,
        }),

  toggleOwnerAdminStatus: (token: string, adminId: string) =>
    apiFetch<OwnerConsoleData>(
          `/owner/admins/${encodeURIComponent(adminId)}/toggle`,
          { method: "POST", token }
        ),

  updateRolePermissions: (
    token: string,
    roleKey: string,
    permission: string
  ) =>
    apiFetch<OwnerConsoleData>("/owner/roles/permissions", {
          method: "PATCH",
          token,
          body: { role_key: roleKey, permission },
        }),

  toggleDeptAdmin: (token: string, memberId: string) =>
    apiFetch<OwnerConsoleData>(
          `/owner/dept-admins/${encodeURIComponent(memberId)}/toggle`,
          { method: "POST", token }
        ),

  decideSystemChange: (
    token: string,
    changeId: string,
    decision: "approved" | "rejected"
  ) =>
    apiFetch<OwnerConsoleData>(
          `/owner/system-changes/${encodeURIComponent(changeId)}/decision`,
          { method: "POST", token, body: { decision } }
        ),

  updateOwnerSettings: (
    token: string,
    patch: Partial<OwnerInstitutionSettings>
  ) =>
    apiFetch<OwnerConsoleData>("/owner/settings", {
          method: "PATCH",
          token,
          body: patch,
        }),

  pingApiHealth: async (): Promise<{ ok: boolean; latencyMs: number }> => {
    const start = performance.now();
    try {
      const res = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
      return { ok: res.ok, latencyMs: Math.round(performance.now() - start) };
    } catch {
      return { ok: false, latencyMs: Math.round(performance.now() - start) };
    }
  },

  // Project Owner Governance
  getOwnerOverview: (token: string) =>
    apiFetch<OwnerOverview>("/owner/overview", { token }),

  listOwnerCampuses: (token: string) =>
    apiFetch<OwnerCampusTenant[]>("/owner/campuses", { token }),

  createOwnerCampus: (
    token: string,
    body: {
      name: string;
      slug: string;
      timezone?: string;
      plan_tier: PlanTier;
      subscription_status: SubscriptionStatus;
      max_teachers: number;
      max_admins: number;
      trial_days?: number | null;
      brand_color: string;
      billing_contact_email?: string | null;
    }
  ) =>
    apiFetch<OwnerCampusTenant>("/owner/campuses", {
      method: "POST",
      token,
      body,
    }),

  updateOwnerCampus: (
    token: string,
    campusId: string,
    patch: Partial<{
      name: string;
      is_active: boolean;
      plan_tier: PlanTier;
      subscription_status: SubscriptionStatus;
      max_teachers: number;
      max_admins: number;
      brand_color: string;
      billing_contact_email: string | null;
    }>
  ) =>
    apiFetch<OwnerCampusTenant>(
      `/owner/campuses/${encodeURIComponent(campusId)}`,
      { method: "PATCH", token, body: patch }
    ),

  createOwnerProposal: (
    token: string,
    body: {
      proposal_type:
        | "appoint_campus_admin"
        | "revoke_campus_admin"
        | "add_owner"
        | "remove_owner"
        | "recover_owner"
        | "depart_owner";
      target_user_id: string;
      campus_id?: string | null;
      reason: string;
    }
  ) =>
    apiFetch<OwnerOverview>("/owner/proposals", {
          method: "POST",
          token,
          body,
        }),

  castOwnerVote: (
    token: string,
    proposalId: string,
    body: { vote: "approve" | "reject" }
  ) =>
    apiFetch<OwnerOverview>(
          `/owner/proposals/${encodeURIComponent(proposalId)}/vote`,
          { method: "POST", token, body }
        ),

  // Teacher Timetable Editor
  getMyTimetable: (token: string) =>
    apiFetch<TeacherTimetablePortal>("/teacher/timetable", { token }),

  createTimetableEntry: (
    token: string,
    body: {
      day_of_week: DayOfWeek;
      start_time: string;
      end_time: string;
      entry_type: TimetableEntryType;
      subject_id?: string | null;
      subject_label?: string | null;
      class_course?: string | null;
      class_section?: string | null;
      building_id?: string | null;
      room_id?: string | null;
      effective_from?: string | null;
      effective_until?: string | null;
      status: "draft" | "published";
      internal_notes?: string | null;
    }
  ) =>
    apiFetch<TeacherTimetablePortal>("/teacher/timetable/entries", {
          method: "POST",
          token,
          body,
        }),

  updateTimetableEntry: (
    token: string,
    entryId: string,
    body: {
      day_of_week: DayOfWeek;
      start_time: string;
      end_time: string;
      entry_type: TimetableEntryType;
      subject_id?: string | null;
      subject_label?: string | null;
      class_course?: string | null;
      class_section?: string | null;
      building_id?: string | null;
      room_id?: string | null;
      effective_from?: string | null;
      effective_until?: string | null;
      status: "draft" | "published";
      internal_notes?: string | null;
    }
  ) =>
    apiFetch<TeacherTimetablePortal>(
          `/teacher/timetable/entries/${encodeURIComponent(entryId)}`,
          { method: "PUT", token, body }
        ),

  deleteTimetableEntry: (token: string, entryId: string) =>
    apiFetch<TeacherTimetablePortal>(
          `/teacher/timetable/entries/${encodeURIComponent(entryId)}`,
          { method: "DELETE", token }
        ),

  publishTeacherTimetable: (token: string) =>
    apiFetch<TeacherTimetablePortal>("/teacher/timetable/publish", {
          method: "POST",
          token,
        }),

  createTimetableException: (
    token: string,
    entryId: string,
    body: {
      exception_date: string;
      exception_type: TimetableExceptionType;
      replacement_building_id?: string | null;
      replacement_room_id?: string | null;
      replacement_start_time?: string | null;
      replacement_end_time?: string | null;
      public_note?: string | null;
    }
  ) =>
    apiFetch<TeacherTimetablePortal>(
          `/teacher/timetable/entries/${encodeURIComponent(entryId)}/exceptions`,
          { method: "POST", token, body }
        ),

  deleteTimetableException: (token: string, exceptionId: string) =>
    apiFetch<TeacherTimetablePortal>(
          `/teacher/timetable/exceptions/${encodeURIComponent(exceptionId)}`,
          { method: "DELETE", token }
        ),
};
