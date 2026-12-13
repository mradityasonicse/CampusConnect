import { isSamplePreviewActive, previewApi } from "./samplePreview";
import type {
  APIErrorResponse,
  AdminAuditEventPage,
  AdminSensitiveReviewQueueItem,
  AdminTaxonomyBundle,
  AdminTeacherProfileSummary,
  BuildingAdmin,
  CampusPublic,
  ClosureRequest,
  MeResponse,
  NotificationEvent,
  OwnerOverview,
  PhotoStageResponse,
  PrivateContact,
  PublicTaxonomyCatalog,
  PublicTeacherDirectoryItem,
  PublicTeacherDirectoryPage,
  RegistrationApplication,
  RoomOption,
  TaxonomyItemAdmin,
  TeacherPortalState,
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

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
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
    isSamplePreviewActive()
      ? previewApi.listCampuses()
      : apiFetch<CampusPublic[]>("/campuses"),

  getPublicTaxonomy: (campusSlug?: string) => {
    if (isSamplePreviewActive()) return previewApi.getPublicTaxonomy();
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
    if (isSamplePreviewActive()) return previewApi.searchTeachers(params);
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
    isSamplePreviewActive()
      ? previewApi.getTeacher(teacherId)
      : apiFetch<PublicTeacherDirectoryItem>(
          `/teachers/${encodeURIComponent(teacherId)}`
        ),

  // Authenticated account & registration
  getMe: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.getMe()
      : apiFetch<MeResponse>("/me", { token }),

  updateDisplayName: (token: string, displayName: string) =>
    isSamplePreviewActive()
      ? previewApi.getMe()
      : apiFetch<MeResponse>("/me", {
          method: "PATCH",
          token,
          body: { display_name: displayName },
        }),

  deactivateMe: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.getMe()
      : apiFetch<MeResponse>("/me/deactivate", { method: "POST", token }),

  listMyRegistrations: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.listMyRegistrations()
      : apiFetch<RegistrationApplication[]>("/teacher-registrations/me", {
          token,
        }),

  submitRegistration: (
    token: string,
    body: {
      campus_id: string;
      initial_full_name: string;
      initial_educational_qualifications: string;
      supersedes_application_id?: string | null;
    }
  ) =>
    apiFetch<RegistrationApplication>("/teacher-registrations", {
      method: "POST",
      token,
      body,
    }),

  // Teacher Portal
  getTeacherPortal: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.getTeacherPortal()
      : apiFetch<TeacherPortalState>("/teacher/profile", { token }),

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
    isSamplePreviewActive()
      ? previewApi.publishDirect(body)
      : apiFetch<TeacherPortalState>("/teacher/profile/publish-direct", {
          method: "POST",
          token,
          body,
        }),

  setVisibility: (token: string, publication_state: "published" | "unpublished") =>
    isSamplePreviewActive()
      ? previewApi.setVisibility(publication_state)
      : apiFetch<TeacherPortalState>("/teacher/profile/visibility", {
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
    isSamplePreviewActive()
      ? previewApi.upsertSensitiveRequest(body)
      : apiFetch<TeacherPortalState>("/teacher/profile/sensitive-requests", {
          method: "POST",
          token,
          body,
        }),

  deleteSensitiveDraft: (token: string, revisionId: string) =>
    isSamplePreviewActive()
      ? previewApi.deleteSensitiveDraft()
      : apiFetch<TeacherPortalState>(
          `/teacher/profile/sensitive-requests/${encodeURIComponent(revisionId)}`,
          { method: "DELETE", token }
        ),

  updatePrivateContact: (
    token: string,
    body: { contact_email: string | null; contact_phone: string | null }
  ) =>
    isSamplePreviewActive()
      ? previewApi.updatePrivateContact(body)
      : apiFetch<PrivateContact>("/teacher/profile/private-contact", {
          method: "PUT",
          token,
          body,
        }),

  // Campus Admin Console
  listAdminRegistrations: (token: string, campusId: string, statusFilter?: string) => {
    if (isSamplePreviewActive()) {
      return previewApi.listAdminRegistrations(statusFilter);
    }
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
    isSamplePreviewActive()
      ? previewApi.decideRegistration(applicationId, body)
      : apiFetch<RegistrationApplication>(
          `/admin/campuses/${encodeURIComponent(campusId)}/registrations/${encodeURIComponent(
            applicationId
          )}/decision`,
          { method: "POST", token, body }
        ),

  listAdminProfileReviews: (token: string, campusId: string) =>
    isSamplePreviewActive()
      ? previewApi.listAdminProfileReviews()
      : apiFetch<AdminSensitiveReviewQueueItem[]>(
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
    }
  ) =>
    isSamplePreviewActive()
      ? previewApi.decideProfileReview(revisionId, body)
      : apiFetch<Record<string, unknown>>(
          `/admin/campuses/${encodeURIComponent(campusId)}/profile-reviews/${encodeURIComponent(
            revisionId
          )}/decision`,
          { method: "POST", token, body }
        ),

  listAdminTeachers: (token: string, campusId: string) =>
    isSamplePreviewActive()
      ? previewApi.listAdminTeachers()
      : apiFetch<AdminTeacherProfileSummary[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers`,
          { token }
        ),

  updateAdminTeacherState: (
    token: string,
    campusId: string,
    profileId: string,
    body: { action: "suspended" | "reinstated" | "archived"; reason: string }
  ) =>
    isSamplePreviewActive()
      ? previewApi.updateAdminTeacherState(profileId, body)
      : apiFetch<AdminTeacherProfileSummary>(
          `/admin/campuses/${encodeURIComponent(campusId)}/teachers/${encodeURIComponent(
            profileId
          )}/state`,
          { method: "POST", token, body }
        ),

  getAdminTaxonomy: (token: string, campusId: string) =>
    isSamplePreviewActive()
      ? previewApi.getAdminTaxonomy()
      : apiFetch<AdminTaxonomyBundle>(
          `/admin/campuses/${encodeURIComponent(campusId)}/taxonomy`,
          { token }
        ),

  createDepartment: (
    token: string,
    campusId: string,
    body: { name: string; code?: string | null; description?: string | null }
  ) =>
    isSamplePreviewActive()
      ? previewApi.createDepartment(body)
      : apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/departments`,
          { method: "POST", token, body }
        ),

  updateDepartment: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    isSamplePreviewActive()
      ? previewApi.updateDepartment(id, body)
      : apiFetch<TaxonomyItemAdmin>(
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
    isSamplePreviewActive()
      ? previewApi.createDesignation(body)
      : apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/designations`,
          { method: "POST", token, body }
        ),

  updateDesignation: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    isSamplePreviewActive()
      ? previewApi.updateDesignation(id, body)
      : apiFetch<TaxonomyItemAdmin>(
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
    isSamplePreviewActive()
      ? previewApi.createSubject(body)
      : apiFetch<TaxonomyItemAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/subjects`,
          { method: "POST", token, body }
        ),

  updateSubject: (
    token: string,
    campusId: string,
    id: string,
    body: { is_active?: boolean; name?: string }
  ) =>
    isSamplePreviewActive()
      ? previewApi.updateSubject(id, body)
      : apiFetch<TaxonomyItemAdmin>(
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
    isSamplePreviewActive()
      ? previewApi.createBuilding(body)
      : apiFetch<BuildingAdmin>(
          `/admin/campuses/${encodeURIComponent(campusId)}/buildings`,
          { method: "POST", token, body }
        ),

  createRoom: (
    token: string,
    campusId: string,
    body: { building_id: string; room_code: string; floor_label?: string | null }
  ) =>
    isSamplePreviewActive()
      ? previewApi.createRoom(body)
      : apiFetch<RoomOption>(
          `/admin/campuses/${encodeURIComponent(campusId)}/rooms`,
          { method: "POST", token, body }
        ),

  listAuditEvents: (token: string, campusId: string, page = 1, pageSize = 25) =>
    isSamplePreviewActive()
      ? previewApi.listAuditEvents(page, pageSize)
      : apiFetch<AdminAuditEventPage>(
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
    isSamplePreviewActive()
      ? previewApi.upsertPerFieldSensitiveRequest(body)
      : apiFetch<TeacherPortalState>("/teacher/profile/sensitive-requests/field", {
          method: "POST",
          token,
          body,
        }),

  cancelSensitiveRequest: (token: string, revisionId: string) =>
    isSamplePreviewActive()
      ? previewApi.cancelSensitiveRequest(revisionId)
      : apiFetch<TeacherPortalState>(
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
    isSamplePreviewActive()
      ? previewApi.stagePhoto(body)
      : apiFetch<PhotoStageResponse>("/teacher/profile/photo-stage", {
          method: "POST",
          token,
          body,
        }),

  // Controlled account closure & notifications
  listMyClosureRequests: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.listMyClosureRequests()
      : apiFetch<ClosureRequest[]>("/me/closure-requests", { token }),

  submitClosureRequest: (token: string, body: { reason: string }) =>
    isSamplePreviewActive()
      ? previewApi.submitClosureRequest(body)
      : apiFetch<ClosureRequest>("/me/closure-requests", {
          method: "POST",
          token,
          body,
        }),

  cancelClosureRequest: (token: string, closureId: string) =>
    isSamplePreviewActive()
      ? previewApi.cancelClosureRequest(closureId)
      : apiFetch<ClosureRequest>(
          `/me/closure-requests/${encodeURIComponent(closureId)}/cancel`,
          { method: "POST", token }
        ),

  listNotifications: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.listNotifications()
      : apiFetch<NotificationEvent[]>("/me/notifications", { token }),

  listAdminClosureRequests: (token: string, campusId: string) =>
    isSamplePreviewActive()
      ? previewApi.listAdminClosureRequests()
      : apiFetch<ClosureRequest[]>(
          `/admin/campuses/${encodeURIComponent(campusId)}/closure-requests`,
          { token }
        ),

  decideClosureRequest: (
    token: string,
    campusId: string,
    closureId: string,
    body: { decision: "approved" | "rejected"; reviewer_message: string }
  ) =>
    isSamplePreviewActive()
      ? previewApi.decideClosureRequest(closureId, body)
      : apiFetch<ClosureRequest>(
          `/admin/campuses/${encodeURIComponent(
            campusId
          )}/closure-requests/${encodeURIComponent(closureId)}/decision`,
          { method: "POST", token, body }
        ),

  // Project Owner Governance
  getOwnerOverview: (token: string) =>
    isSamplePreviewActive()
      ? previewApi.getOwnerOverview()
      : apiFetch<OwnerOverview>("/owner/overview", { token }),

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
    isSamplePreviewActive()
      ? previewApi.createOwnerProposal(body)
      : apiFetch<OwnerOverview>("/owner/proposals", {
          method: "POST",
          token,
          body,
        }),

  castOwnerVote: (
    token: string,
    proposalId: string,
    body: { vote: "approve" | "reject" }
  ) =>
    isSamplePreviewActive()
      ? previewApi.castOwnerVote(proposalId, body)
      : apiFetch<OwnerOverview>(
          `/owner/proposals/${encodeURIComponent(proposalId)}/vote`,
          { method: "POST", token, body }
        ),
};
