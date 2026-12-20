import type {
  AdminAuditEvent,
  AdminAuditEventPage,
  AdminSensitiveReviewHistoryItem,
  AdminSensitiveReviewQueueItem,
  AdminTaxonomyBundle,
  AdminTeacherProfileSummary,
  AdminTimetableOverview,
  BuildingAdmin,
  CampusPublic,
  ClosureRequest,
  DayOfWeek,
  MeResponse,
  NotificationEvent,
  OwnerAdminAccount,
  OwnerConsoleData,
  OwnerInstitutionSettings,
  OwnerOverview,
  OwnerSystemChangeRequest,
  PhotoStageResponse,
  PrivateContact,
  PublicCampusScheduleSlot,
  PublicCampusTimetableOverview,
  PublicTaxonomyCatalog,
  PublicTeacherDirectoryItem,
  PublicTeacherDirectoryPage,
  PublicTeacherTimetable,
  RegistrationApplication,
  RoomOption,
  TaxonomyItemAdmin,
  TeacherInvitation,
  TeacherInvitationCreateResponse,
  TeacherInvitationVerify,
  TeacherPortalState,
  TeacherTimetableEntry,
  TeacherTimetablePortal,
  TimetableEntryType,
  TimetableExceptionType,
} from "./types";

export type PreviewPersona = "dual" | "teacher" | "admin" | "student" | "owner";
const PREVIEW_PERSONA_KEY = "campusconnect_ui_preview_persona";

export function getSamplePreviewPersona(): PreviewPersona {
  if (typeof window === "undefined") return "dual";
  try {
    const val = window.sessionStorage.getItem(PREVIEW_PERSONA_KEY);
    if (
      val === "teacher" ||
      val === "admin" ||
      val === "student" ||
      val === "owner" ||
      val === "dual"
    ) {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return "dual";
}

export function setSamplePreviewPersona(persona: PreviewPersona): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PREVIEW_PERSONA_KEY, persona);
  } catch {
    // Ignore storage errors
  }
}
const PREVIEW_STORAGE_KEY = "campusconnect_ui_preview";
export const SAMPLE_PREVIEW_TOKEN = "sample-preview-token";

export function buildSampleMe(persona: PreviewPersona): MeResponse {
  if (persona === "student") {
    return {
      ...sampleMe,
      display_name: "Public Visitor / Student",
      roles: [],
      teacher_profile_id: null,
    };
  }
  if (persona === "teacher") {
    return {
      ...sampleMe,
      display_name: "Dr. Kavita Deshmukh (Teacher)",
      roles: sampleMe.roles.filter((r) => r.role_key === "teacher"),
    };
  }
  if (persona === "admin") {
    return {
      ...sampleMe,
      display_name: "Campus Admin (Preview)",
      roles: sampleMe.roles.filter((r) => r.role_key === "campus_admin"),
      teacher_profile_id: null,
    };
  }
  if (persona === "owner") {
    return {
      ...sampleMe,
      display_name: "Project Owner 1 (MFA Verified)",
      is_owner: true,
      mfa_verified: true,
      aal: "aal2",
      roles: [],
      teacher_profile_id: null,
    };
  }
  return { ...sampleMe, is_owner: true, mfa_verified: true, aal: "aal2" };
}

export function isSamplePreviewActive(): boolean {
  // Explicit user-triggered client-side demo sandbox (isolated in browser memory/sessionStorage;
  // never touches real Supabase Auth, backend API, or PostgreSQL RLS).
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PREVIEW_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSamplePreviewActive(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, "1");
    } else {
      window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
}

const CAMPUS_ID = "10000000-0000-4000-8000-000000000001";
const DEPT_CS_ID = "20000000-0000-4000-8000-000000000001";
const DEPT_MATH_ID = "20000000-0000-4000-8000-000000000002";
const DEPT_PHY_ID = "20000000-0000-4000-8000-000000000003";

const DESIG_PROF_ID = "30000000-0000-4000-8000-000000000001";
const DESIG_ASSOC_ID = "30000000-0000-4000-8000-000000000002";

const SUBJ_DS_ID = "40000000-0000-4000-8000-000000000001";
const SUBJ_ALGO_ID = "40000000-0000-4000-8000-000000000002";
const SUBJ_CALC_ID = "40000000-0000-4000-8000-000000000003";
const SUBJ_QM_ID = "40000000-0000-4000-8000-000000000004";

const BLDG_MAIN_ID = "50000000-0000-4000-8000-000000000001";
const ROOM_204_ID = "60000000-0000-4000-8000-000000000001";
const ROOM_305_ID = "60000000-0000-4000-8000-000000000002";

const TEACHER_PROFILE_ID = "70000000-0000-4000-8000-000000000001";
const TEACHER_USER_ID = "80000000-0000-4000-8000-000000000001";
const REV_1_ID = "90000000-0000-4000-8000-000000000001";
const REV_SENS_ID = "90000000-0000-4000-8000-000000000002";

const sampleCampus: CampusPublic = {
  id: CAMPUS_ID,
  name: "Rungta International Skills University (Demo)",
  slug: "rungta-demo",
  timezone: "Asia/Kolkata",
  teacher_invites_only: true,
  operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
};

const sampleTaxonomy: AdminTaxonomyBundle = {
  departments: [
    {
      id: DEPT_CS_ID,
      campus_id: CAMPUS_ID,
      name: "Computer Science",
      code: "CSE",
      description: "Computing systems, algorithms, and software architecture.",
      department_id: null,
      is_active: true,
    },
    {
      id: DEPT_MATH_ID,
      campus_id: CAMPUS_ID,
      name: "Mathematics",
      code: "MATH",
      description: "Pure and applied mathematical sciences.",
      department_id: null,
      is_active: true,
    },
    {
      id: DEPT_PHY_ID,
      campus_id: CAMPUS_ID,
      name: "Physics",
      code: "PHY",
      description: "Quantum optics and condensed matter physics.",
      department_id: null,
      is_active: true,
    },
  ],
  designations: [
    {
      id: DESIG_PROF_ID,
      campus_id: CAMPUS_ID,
      name: "Professor",
      code: "PROF",
      description: null,
      department_id: null,
      is_active: true,
    },
    {
      id: DESIG_ASSOC_ID,
      campus_id: CAMPUS_ID,
      name: "Associate Professor",
      code: "ASSOC",
      description: null,
      department_id: null,
      is_active: true,
    },
  ],
  subjects: [
    {
      id: SUBJ_DS_ID,
      campus_id: CAMPUS_ID,
      department_id: DEPT_CS_ID,
      name: "Distributed Systems",
      code: "CS401",
      description: null,
      is_active: true,
    },
    {
      id: SUBJ_ALGO_ID,
      campus_id: CAMPUS_ID,
      department_id: DEPT_CS_ID,
      name: "Algorithms & Complexity",
      code: "CS302",
      description: null,
      is_active: true,
    },
    {
      id: SUBJ_CALC_ID,
      campus_id: CAMPUS_ID,
      department_id: DEPT_MATH_ID,
      name: "Linear Algebra",
      code: "MA201",
      description: null,
      is_active: true,
    },
    {
      id: SUBJ_QM_ID,
      campus_id: CAMPUS_ID,
      department_id: DEPT_PHY_ID,
      name: "Quantum Mechanics",
      code: "PH301",
      description: null,
      is_active: true,
    },
  ],
  buildings: [
    {
      id: BLDG_MAIN_ID,
      campus_id: CAMPUS_ID,
      name: "Turing Academic Block",
      code: "TAB",
      address: "North Academic Quad (Internal Only)",
      latitude: null,
      longitude: null,
      is_active: true,
    },
  ],
  rooms: [
    {
      id: ROOM_204_ID,
      building_id: BLDG_MAIN_ID,
      building_name: "Turing Academic Block",
      room_code: "TAB-204",
      floor_label: "2nd Floor",
      public_label: "Lecture Hall 204",
      room_type: "classroom",
      is_active: true,
    },
    {
      id: ROOM_305_ID,
      building_id: BLDG_MAIN_ID,
      building_name: "Turing Academic Block",
      room_code: "TAB-305",
      floor_label: "3rd Floor",
      public_label: "Systems Lab 305",
      room_type: "lab",
      is_active: true,
    },
  ],
};

let sampleDirectoryItems: PublicTeacherDirectoryItem[] = [
  {
    id: TEACHER_PROFILE_ID,
    campus_slug: sampleCampus.slug,
    campus_name: sampleCampus.name,
    full_name: "Dr. Kavita Deshmukh",
    photo_url: null,
    designation: "Professor",
    department: "Computer Science",
    educational_qualifications: "Ph.D. in Distributed Systems, M.Tech CSE",
    subjects: ["Distributed Systems", "Algorithms & Complexity"],
    biography:
      "Teaches fault-tolerant distributed computing, consensus protocols, and undergraduate algorithms.",
    updated_at: "2026-12-12T10:00:00Z",
  },
  {
    id: "70000000-0000-4000-8000-000000000002",
    campus_slug: sampleCampus.slug,
    campus_name: sampleCampus.name,
    full_name: "Prof. Ananya Sen",
    photo_url: null,
    designation: "Associate Professor",
    department: "Physics",
    educational_qualifications: "Ph.D. Quantum Optics, M.Sc. Physics",
    subjects: ["Quantum Mechanics"],
    biography:
      "Focuses on experimental quantum optics and foundational quantum information courses.",
    updated_at: "2026-12-11T15:30:00Z",
  },
  {
    id: "70000000-0000-4000-8000-000000000003",
    campus_slug: sampleCampus.slug,
    campus_name: sampleCampus.name,
    full_name: "Dr. Rohan Kulkarni",
    photo_url: null,
    designation: "Professor",
    department: "Mathematics",
    educational_qualifications: "Ph.D. Applied Mathematics, M.Sc. Mathematics",
    subjects: ["Linear Algebra"],
    biography:
      "Specializes in numerical linear algebra, spectral graph theory, and optimization.",
    updated_at: "2026-12-10T09:15:00Z",
  },
];

let samplePortalState: TeacherPortalState = {
  profile_id: TEACHER_PROFILE_ID,
  campus_id: CAMPUS_ID,
  campus_name: sampleCampus.name,
  publication_state: "published",
  published_revision_id: REV_1_ID,
  current_revision_no: 2,
  suspension_reason: null,
  archive_reason: null,
  published_revision: {
    id: REV_1_ID,
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    revision_no: 2,
    revision_kind: "direct_publication",
    review_status: "not_required",
    base_published_revision_id: null,
    changed_sensitive_fields: [],
    full_name: "Dr. Kavita Deshmukh",
    educational_qualifications: "Ph.D. in Distributed Systems, M.Tech CSE",
    biography:
      "Teaches fault-tolerant distributed computing, consensus protocols, and undergraduate algorithms.",
    employment_information: "Full-time Faculty, joined Fall 2021 (Internal)",
    teaching_interests: "Consensus algorithms, PostgreSQL internals, verification",
    profile_photo_object_key: null,
    office_room_id: ROOM_204_ID,
    department_id: DEPT_CS_ID,
    designation_id: DESIG_PROF_ID,
    subjects: [
      { subject_id: SUBJ_DS_ID, name: "Distributed Systems", is_primary: true },
      { subject_id: SUBJ_ALGO_ID, name: "Algorithms & Complexity", is_primary: false },
    ],
    submitted_at: "2026-12-12T10:00:00Z",
    created_at: "2026-12-12T10:00:00Z",
  },
  active_sensitive_request: null,
  active_sensitive_requests: [],
  sensitive_request_history: [
    {
      id: "90000000-0000-4000-8000-000000000010",
      profile_id: TEACHER_PROFILE_ID,
      campus_id: CAMPUS_ID,
      revision_no: 1,
      revision_kind: "sensitive_change_request",
      review_status: "approved",
      base_published_revision_id: null,
      changed_sensitive_fields: ["educational_qualifications"],
      full_name: "Dr. Kavita Deshmukh",
      educational_qualifications: "Ph.D. in Distributed Systems, M.Tech CSE",
      biography: null,
      employment_information: null,
      teaching_interests: null,
      profile_photo_object_key: null,
      office_room_id: null,
      department_id: DEPT_CS_ID,
      designation_id: DESIG_PROF_ID,
      subjects: [],
      submitted_at: "2026-12-09T10:00:00Z",
      created_at: "2026-12-09T10:00:00Z",
    },
  ],
  recent_reviews: [
    {
      id: "a1000000-0000-4000-8000-000000000001",
      revision_id: REV_1_ID,
      decision: "approved",
      teacher_message: "Initial qualifications verified during onboarding.",
      reviewed_at: "2026-12-09T11:20:00Z",
    },
  ],
  private_contact: {
    contact_email: "kavita.private.sample@example.test",
    contact_phone: "+91-90000-00001",
    updated_at: "2026-12-12T10:00:00Z",
  },
  available_rooms: sampleTaxonomy.rooms,
};

let sampleRegistrations: RegistrationApplication[] = [
  {
    id: "b1000000-0000-4000-8000-000000000001",
    user_id: "80000000-0000-4000-8000-000000000099",
    campus_id: CAMPUS_ID,
    campus_name: sampleCampus.name,
    status: "pending_approval",
    email_verified_at: "2026-12-13T08:00:00Z",
    submitted_at: "2026-12-13T08:05:00Z",
    initial_full_name: "Dr. Vikramaditya Joshi (Sample Applicant)",
    initial_educational_qualifications:
      "Ph.D. in Artificial Intelligence, B.Tech Computer Engineering",
    supersedes_application_id: null,
    decision: null,
    teacher_message: null,
    reviewed_at: null,
    created_at: "2026-12-13T08:05:00Z",
    updated_at: "2026-12-13T08:05:00Z",
  },
];

let samplePendingReviews: AdminSensitiveReviewQueueItem[] = [
  {
    revision_id: REV_SENS_ID,
    profile_id: "70000000-0000-4000-8000-000000000002",
    profile_owner_user_id: "80000000-0000-4000-8000-000000000002",
    campus_id: CAMPUS_ID,
    changed_sensitive_fields: ["educational_qualifications"],
    current_full_name: "Prof. Ananya Sen",
    requested_full_name: "Prof. Ananya Sen",
    current_educational_qualifications: "Ph.D. Quantum Optics, M.Sc. Physics",
    requested_educational_qualifications:
      "Ph.D. Quantum Optics, Post-Doctoral Fellowship (ETH), M.Sc. Physics",
    submitted_at: "2026-12-13T09:15:00Z",
  },
];

let sampleAdminTeachers: AdminTeacherProfileSummary[] = [
  {
    profile_id: TEACHER_PROFILE_ID,
    user_id: TEACHER_USER_ID,
    campus_id: CAMPUS_ID,
    publication_state: "published",
    published_revision_id: REV_1_ID,
    current_revision_no: 2,
    full_name: "Dr. Kavita Deshmukh",
    department_name: "Computer Science",
    designation_name: "Professor",
    suspension_reason: null,
    archive_reason: null,
    updated_at: "2026-12-12T10:00:00Z",
  },
  {
    profile_id: "70000000-0000-4000-8000-000000000002",
    user_id: "80000000-0000-4000-8000-000000000002",
    campus_id: CAMPUS_ID,
    publication_state: "published",
    published_revision_id: "90000000-0000-4000-8000-000000000008",
    current_revision_no: 1,
    full_name: "Prof. Ananya Sen",
    department_name: "Physics",
    designation_name: "Associate Professor",
    suspension_reason: null,
    archive_reason: null,
    updated_at: "2026-12-11T15:30:00Z",
  },
];

let sampleClosureRequests: ClosureRequest[] = [
  {
    id: "f1000000-0000-4000-8000-000000000001",
    user_id: "80000000-0000-4000-8000-000000000077",
    campus_id: CAMPUS_ID,
    profile_id: "70000000-0000-4000-8000-000000000003",
    status: "pending_review",
    email_confirmed_at: "2026-12-13T07:30:00Z",
    reason: "Sabbatical completion and transfer to external research institute.",
    requested_at: "2026-12-13T07:35:00Z",
    cancelled_at: null,
    reviewed_by: null,
    reviewed_at: null,
    reviewer_message: null,
  },
];

let sampleNotifications: NotificationEvent[] = [
  {
    id: "n1000000-0000-4000-8000-000000000001",
    recipient_user_id: TEACHER_USER_ID,
    event_type: "registration_decision",
    channel: "email",
    status: "sent",
    subject: "Teacher registration approved",
    body_preview: "Initial qualifications verified during onboarding.",
    created_at: "2026-12-09T11:20:00Z",
  },
];

const OWNER_1_ID = "01000000-0000-4000-8000-000000000001";
const OWNER_2_ID = "01000000-0000-4000-8000-000000000002";
const OWNER_3_ID = "01000000-0000-4000-8000-000000000003";

let sampleOwnerOverview: OwnerOverview = {
  owners: [
    {
      id: OWNER_1_ID,
      user_id: TEACHER_USER_ID,
      display_name: "Project Owner 1 (Primary)",
      mfa_verified_at: "2026-12-01T09:00:00Z",
      status: "active",
      created_at: "2026-12-01T09:00:00Z",
    },
    {
      id: OWNER_2_ID,
      user_id: "80000000-0000-4000-8000-000000000012",
      display_name: "Project Owner 2 (Security Lead)",
      mfa_verified_at: "2026-12-01T09:05:00Z",
      status: "active",
      created_at: "2026-12-01T09:05:00Z",
    },
    {
      id: OWNER_3_ID,
      user_id: "80000000-0000-4000-8000-000000000013",
      display_name: "Project Owner 3 (Academic Dean)",
      mfa_verified_at: "2026-12-01T09:10:00Z",
      status: "active",
      created_at: "2026-12-01T09:10:00Z",
    },
  ],
  proposals: [
    {
      id: "02000000-0000-4000-8000-000000000001",
      proposal_type: "appoint_campus_admin",
      target_user_id: "80000000-0000-4000-8000-000000000055",
      campus_id: CAMPUS_ID,
      proposed_by_owner_id: OWNER_2_ID,
      status: "open",
      required_threshold: "two_thirds",
      reason: "Appoint backup campus administrator for Spring semester registration review.",
      created_at: "2026-12-13T10:00:00Z",
      decided_at: null,
      votes: [
        {
          id: "03000000-0000-4000-8000-000000000001",
          owner_id: OWNER_2_ID,
          owner_name: "Project Owner 2 (Security Lead)",
          vote: "approve",
          voted_at: "2026-12-13T10:00:00Z",
        },
      ],
    },
  ],
  active_campus_admins: [
    {
      id: "e1000000-0000-4000-8000-000000000002",
      role_key: "campus_admin",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      campus_slug: sampleCampus.slug,
      assigned_at: "2026-12-09T11:00:00Z",
    },
  ],
};
let sampleProfileReviewHistory: AdminSensitiveReviewHistoryItem[] = [];
const sampleTeacherFreeTimeRoom: Record<string, string> = {
  [TEACHER_PROFILE_ID]: ROOM_204_ID,
  "70000000-0000-4000-8000-000000000002": ROOM_305_ID,
  "70000000-0000-4000-8000-000000000003": ROOM_204_ID,
};
const sampleDecidedReviewItems: Record<string, AdminSensitiveReviewQueueItem> = {};

let sampleOwnerConsoleData: OwnerConsoleData = {
  admin_accounts: [
    {
      id: "adm-0001",
      user_id: "80000000-0000-4000-8000-000000000021",
      full_name: "Dr. Rajeev Sharma",
      email: "rajeev.admin@rungta.edu.example",
      role_key: "campus_admin",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      department_name: "All Departments",
      status: "active",
      mfa_enabled: true,
      permissions: [
        "manage_teachers",
        "approve_registrations",
        "approve_sensitive_changes",
        "manage_closures",
        "redo_decisions_6h",
        "manage_timetables",
        "manage_taxonomy",
        "view_audit_logs",
      ],
      created_at: "2026-11-12T08:00:00Z",
      last_active_at: new Date(Date.now() - 18 * 60_000).toISOString(),
    },
    {
      id: "adm-0002",
      user_id: "80000000-0000-4000-8000-000000000022",
      full_name: "Prof. Meena Verma",
      email: "meena.cse@rungta.edu.example",
      role_key: "dept_admin",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      department_name: "Computer Science",
      status: "active",
      mfa_enabled: true,
      permissions: [
        "manage_teachers",
        "approve_registrations",
        "manage_timetables",
        "view_audit_logs",
      ],
      created_at: "2026-11-28T10:30:00Z",
      last_active_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    },
    {
      id: "adm-0003",
      user_id: "80000000-0000-4000-8000-000000000023",
      full_name: "Mr. Arvind Patel",
      email: "arvind.legacy@rungta.edu.example",
      role_key: "campus_admin",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      department_name: "Physics",
      status: "deactivated",
      mfa_enabled: false,
      permissions: ["view_audit_logs"],
      created_at: "2026-09-02T09:15:00Z",
      last_active_at: "2026-11-20T16:40:00Z",
    },
  ],
  role_permissions: {
    owner: [
      "manage_admins",
      "assign_roles",
      "approve_system_changes",
      "manage_settings",
      "manage_teachers",
      "approve_registrations",
      "approve_sensitive_changes",
      "manage_closures",
      "redo_decisions_6h",
      "manage_timetables",
      "manage_taxonomy",
      "view_audit_logs",
    ],
    campus_admin: [
      "manage_teachers",
      "approve_registrations",
      "approve_sensitive_changes",
      "manage_closures",
      "redo_decisions_6h",
      "manage_timetables",
      "manage_taxonomy",
      "view_audit_logs",
    ],
    dept_admin: [
      "manage_teachers",
      "approve_registrations",
      "manage_timetables",
      "view_audit_logs",
    ],
    teacher: ["edit_own_profile", "edit_own_timetable", "set_free_time_building"],
    student: ["browse_directory", "view_timetables", "view_free_slots"],
  },
  faculty_and_dept_admins: [
    {
      id: TEACHER_PROFILE_ID,
      full_name: "Dr. Kavita Deshmukh",
      email: "kavita.cse@rungta.edu.example",
      department: "Computer Science",
      designation: "Professor",
      is_dept_admin: true,
      status: "active",
      free_time_building: "Turing Academic Block · Lecture Hall 204",
    },
    {
      id: "70000000-0000-4000-8000-000000000002",
      full_name: "Prof. Ananya Sen",
      email: "ananya.phy@rungta.edu.example",
      department: "Physics",
      designation: "Associate Professor",
      is_dept_admin: false,
      status: "active",
      free_time_building: "Turing Academic Block · Systems Lab 305",
    },
    {
      id: "70000000-0000-4000-8000-000000000003",
      full_name: "Dr. Rohan Kulkarni",
      email: "rohan.math@rungta.edu.example",
      department: "Mathematics",
      designation: "Professor",
      is_dept_admin: false,
      status: "active",
      free_time_building: "Turing Academic Block · Lecture Hall 204",
    },
  ],
  system_change_requests: [
    {
      id: "scr-0001",
      title: "Enforce AAL2 TOTP MFA for All Campus Administrators",
      category: "security",
      requested_by: "Security Governance Policy",
      impact: "critical",
      summary:
        "Require every Campus Admin and Owner session to pass 6-digit TOTP MFA verification before approving teacher changes or closures.",
      status: "pending",
      created_at: new Date(Date.now() - 45 * 60_000).toISOString(),
      decided_at: null,
    },
    {
      id: "scr-0002",
      title: "Enable Open Student Portal Access (No Login Wall)",
      category: "access_control",
      requested_by: "Student Welfare Committee",
      impact: "high",
      summary:
        "Allow students to browse teacher profiles, free-time sitting buildings, and timetables anonymously without creating an account.",
      status: "approved",
      created_at: new Date(Date.now() - 4 * 3600_000).toISOString(),
      decided_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    },
    {
      id: "scr-0003",
      title: "Extend Admin Decision Redo / Undo Window to 6 Hours",
      category: "policy",
      requested_by: "Academic Operations Lead",
      impact: "high",
      summary:
        "Grant Campus Administrators a 6-hour reversible grace window for teacher account closures, approvals, and rejections with full audit logging.",
      status: "pending",
      created_at: new Date(Date.now() - 90 * 60_000).toISOString(),
      decided_at: null,
    },
  ],
  system_audit_logs: [
    {
      id: "sys-aud-1",
      actor_user_id: OWNER_1_ID,
      campus_id: CAMPUS_ID,
      action: "student_portal_opened",
      entity_type: "institution_setting",
      entity_id: null,
      occurred_at: new Date(Date.now() - 25 * 60_000).toISOString(),
      request_id: "req-open-001",
      before_data: { student_portal_open_access: false },
      after_data: { student_portal_open_access: true },
      reason: "Removed login barrier for student portal discovery",
    },
    {
      id: "sys-aud-2",
      actor_user_id: OWNER_2_ID,
      campus_id: CAMPUS_ID,
      action: "admin_account_created",
      entity_type: "admin_account",
      entity_id: null,
      occurred_at: new Date(Date.now() - 5 * 3600_000).toISOString(),
      request_id: "req-adm-002",
      before_data: null,
      after_data: { role_key: "dept_admin", department: "Computer Science" },
      reason: "Assigned CSE department admin from Owner Console",
    },
    {
      id: "sys-aud-3",
      actor_user_id: TEACHER_USER_ID,
      campus_id: CAMPUS_ID,
      action: "teacher_registration_approved",
      entity_type: "teacher_registration_application",
      entity_id: "b1000000-0000-4000-8000-000000000000",
      occurred_at: "2026-12-09T11:20:00Z",
      request_id: "d1000000-0000-4000-8000-000000000001",
      before_data: null,
      after_data: { decision: "approved" },
      reason: "Verified doctoral degree and onboarding credentials (Sample)",
    },
  ],
  system_health: [
    {
      id: "h-api",
      service: "FastAPI Core Gateway",
      status: "healthy",
      uptime_pct: 99.96,
      latency_ms: 42,
      requests_24h: 18420,
      error_rate_pct: 0.08,
    },
    {
      id: "h-db",
      service: "PostgreSQL + RLS Engine",
      status: "healthy",
      uptime_pct: 99.99,
      latency_ms: 14,
      requests_24h: 52190,
      error_rate_pct: 0.01,
    },
    {
      id: "h-auth",
      service: "Supabase Auth & TOTP MFA",
      status: "healthy",
      uptime_pct: 99.94,
      latency_ms: 68,
      requests_24h: 3480,
      error_rate_pct: 0.12,
    },
    {
      id: "h-storage",
      service: "Media & Profile Assets",
      status: "healthy",
      uptime_pct: 99.91,
      latency_ms: 54,
      requests_24h: 6120,
      error_rate_pct: 0.05,
    },
  ],
  api_usage: [
    { endpoint: "/api/v1/teachers", method: "GET", calls_24h: 8240, avg_ms: 31, error_pct: 0.04 },
    { endpoint: "/api/v1/timetables/overview", method: "GET", calls_24h: 5410, avg_ms: 46, error_pct: 0.06 },
    { endpoint: "/api/v1/teacher/timetable", method: "PUT", calls_24h: 1180, avg_ms: 72, error_pct: 0.15 },
    { endpoint: "/api/v1/admin/campuses/*/decision", method: "POST", calls_24h: 490, avg_ms: 88, error_pct: 0.1 },
    { endpoint: "/api/v1/owner/overview", method: "GET", calls_24h: 210, avg_ms: 59, error_pct: 0.0 },
  ],
  user_growth: {
    "7d": [
      { label: "Mon", students: 1210, teachers: 74, admins: 6, total: 1290 },
      { label: "Tue", students: 1265, teachers: 75, admins: 6, total: 1346 },
      { label: "Wed", students: 1340, teachers: 76, admins: 7, total: 1423 },
      { label: "Thu", students: 1412, teachers: 78, admins: 7, total: 1497 },
      { label: "Fri", students: 1488, teachers: 79, admins: 7, total: 1574 },
      { label: "Sat", students: 1540, teachers: 81, admins: 7, total: 1628 },
      { label: "Sun", students: 1618, teachers: 82, admins: 8, total: 1708 },
    ],
    "30d": [
      { label: "Wk 1", students: 920, teachers: 62, admins: 5, total: 987 },
      { label: "Wk 2", students: 1140, teachers: 68, admins: 6, total: 1214 },
      { label: "Wk 3", students: 1385, teachers: 75, admins: 7, total: 1467 },
      { label: "Wk 4", students: 1618, teachers: 82, admins: 8, total: 1708 },
    ],
    "90d": [
      { label: "Oct", students: 610, teachers: 48, admins: 4, total: 662 },
      { label: "Nov", students: 1095, teachers: 66, admins: 6, total: 1167 },
      { label: "Dec", students: 1618, teachers: 82, admins: 8, total: 1708 },
    ],
    "1y": [
      { label: "Q1", students: 280, teachers: 30, admins: 3, total: 313 },
      { label: "Q2", students: 540, teachers: 44, admins: 4, total: 588 },
      { label: "Q3", students: 980, teachers: 61, admins: 6, total: 1047 },
      { label: "Q4", students: 1618, teachers: 82, admins: 8, total: 1708 },
    ],
  },
  settings: {
    institution_name: "Rungta International Skills University",
    campus_code: "RISU-BHILAI",
    support_email: "campusconnect@rungta.edu.example",
    student_portal_open_access: true,
    faculty_invite_only: true,
    admin_redo_window_hours: 6,
    require_mfa_owner: true,
    require_mfa_admin: true,
    require_mfa_teacher: false,
    session_timeout_minutes: 60,
    maintenance_mode: false,
    operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
  },
};

let sampleAuditEvents: AdminAuditEvent[] = [
  {
    id: "c1000000-0000-4000-8000-000000000001",
    actor_user_id: TEACHER_USER_ID,
    campus_id: CAMPUS_ID,
    action: "teacher_registration_approved",
    entity_type: "teacher_registration_application",
    entity_id: "b1000000-0000-4000-8000-000000000000",
    occurred_at: "2026-12-09T11:20:00Z",
    request_id: "d1000000-0000-4000-8000-000000000001",
    before_data: null,
    after_data: { decision: "approved" },
    reason: "Verified doctoral degree and onboarding credentials (Sample)",
  },
];

let sampleTimetableVersion = 3;
let sampleTimetableEntries: TeacherTimetableEntry[] = [
  {
    id: "f1000000-0000-4000-8000-000000000001",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "mon",
    start_time: "09:00:00",
    end_time: "10:00:00",
    entry_type: "lecture",
    subject_id: SUBJ_DS_ID,
    subject_name: "Distributed Systems",
    subject_label: null,
    class_course: "B.Tech CSE",
    class_section: "Sem 6 · Sec A",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Lecture Hall 301",
    room_type: "classroom",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: "Bring Raft consensus slides",
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:00:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000004",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "mon",
    start_time: "14:00:00",
    end_time: "15:00:00",
    entry_type: "office_hour",
    subject_id: SUBJ_DS_ID,
    subject_name: "Distributed Systems",
    subject_label: "Student Mentoring & Free Slot",
    class_course: "B.Tech CSE",
    class_section: "Open",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:05:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000005",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "tue",
    start_time: "10:00:00",
    end_time: "11:00:00",
    entry_type: "lecture",
    subject_id: SUBJ_ALGO_ID,
    subject_name: "Algorithms & Complexity",
    subject_label: null,
    class_course: "B.Tech CSE",
    class_section: "Sem 4 · Sec B",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-204",
    room_public_label: "Lecture Hall 204",
    room_type: "classroom",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:10:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000006",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "tue",
    start_time: "12:00:00",
    end_time: "13:00:00",
    entry_type: "free_period",
    subject_id: null,
    subject_name: null,
    subject_label: "Free Slot (Walk-ins Welcome)",
    class_course: null,
    class_section: null,
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:12:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000002",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "wed",
    start_time: "14:00:00",
    end_time: "16:00:00",
    entry_type: "lab",
    subject_id: SUBJ_ALGO_ID,
    subject_name: "Algorithms & Complexity",
    subject_label: null,
    class_course: "B.Tech CSE",
    class_section: "Batch B2",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_305_ID,
    room_code: "LAB-305",
    room_public_label: "Systems Lab 305",
    room_type: "lab",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:15:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000007",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "wed",
    start_time: "10:00:00",
    end_time: "11:00:00",
    entry_type: "office_hour",
    subject_id: SUBJ_ALGO_ID,
    subject_name: "Algorithms & Complexity",
    subject_label: "Project Guidance",
    class_course: "B.Tech CSE",
    class_section: "Open",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:16:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000008",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "thu",
    start_time: "11:00:00",
    end_time: "12:00:00",
    entry_type: "lecture",
    subject_id: SUBJ_DS_ID,
    subject_name: "Distributed Systems",
    subject_label: null,
    class_course: "B.Tech CSE",
    class_section: "Sem 6 · Sec A",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-204",
    room_public_label: "Lecture Hall 204",
    room_type: "classroom",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:18:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000009",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "thu",
    start_time: "15:00:00",
    end_time: "16:00:00",
    entry_type: "free_period",
    subject_id: null,
    subject_name: null,
    subject_label: "Free Slot (Student Doubt Solving)",
    class_course: null,
    class_section: null,
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:19:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000003",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "fri",
    start_time: "11:00:00",
    end_time: "12:00:00",
    entry_type: "office_hour",
    subject_id: SUBJ_DS_ID,
    subject_name: "Distributed Systems",
    subject_label: "Student Office Hours",
    class_course: "B.Tech / M.Tech",
    class_section: "Open Consultation",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:20:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
  {
    id: "f1000000-0000-4000-8000-000000000010",
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    day_of_week: "sat",
    start_time: "10:00:00",
    end_time: "11:00:00",
    entry_type: "office_hour",
    subject_id: SUBJ_DS_ID,
    subject_name: "Distributed Systems",
    subject_label: "Weekend Project Review",
    class_course: "B.Tech CSE",
    class_section: "Final Year",
    building_id: BLDG_MAIN_ID,
    building_name: "Block A",
    building_code: "A",
    room_id: ROOM_204_ID,
    room_code: "CSE-301",
    room_public_label: "Faculty Cabin 301",
    room_type: "office",
    effective_from: null,
    effective_until: null,
    status: "published",
    needs_location_review: false,
    internal_notes: null,
    entry_version: 1,
    exceptions: [],
    created_at: "2026-12-10T09:22:00Z",
    updated_at: "2026-12-14T08:00:00Z",
  },
];

let sampleInvitations: TeacherInvitation[] = [
  {
    id: "f2000000-0000-4000-8000-000000000001",
    campus_id: CAMPUS_ID,
    invited_email: "new.faculty@sunrise.edu.in",
    invited_full_name: "Dr. Vikram Patel",
    status: "pending",
    notes: "Department of Computer Science — Spring term",
    invited_by: TEACHER_USER_ID,
    accepted_user_id: null,
    accepted_application_id: null,
    expires_at: "2026-12-25T23:59:59Z",
    accepted_at: null,
    revoked_at: null,
    created_at: "2026-12-13T10:00:00Z",
  },
];

export const sampleMe: MeResponse = {
  user_id: TEACHER_USER_ID,
  display_name: "Dr. Kavita Deshmukh (Sample Preview)",
  account_status: "active",
  email_verified: true,
  mfa_verified: true,
  aal: "aal2",
  roles: [
    {
      id: "e1000000-0000-4000-8000-000000000001",
      role_key: "teacher",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      campus_slug: sampleCampus.slug,
      assigned_at: "2026-12-09T11:20:00Z",
    },
    {
      id: "e1000000-0000-4000-8000-000000000002",
      role_key: "campus_admin",
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      campus_slug: sampleCampus.slug,
      assigned_at: "2026-12-09T11:00:00Z",
    },
  ],
  teacher_profile_id: TEACHER_PROFILE_ID,
  latest_registration: null,
};

export const previewApi = {
  listCampuses: async (): Promise<CampusPublic[]> => [sampleCampus],

  getPublicTaxonomy: async (): Promise<PublicTaxonomyCatalog> => ({
    campus: sampleCampus,
    departments: sampleTaxonomy.departments
      .filter((d) => d.is_active)
      .map((d) => ({
        id: d.id,
        campus_id: d.campus_id,
        name: d.name,
        code: d.code,
        department_id: null,
      })),
    designations: sampleTaxonomy.designations
      .filter((g) => g.is_active)
      .map((g) => ({
        id: g.id,
        campus_id: g.campus_id,
        name: g.name,
        code: g.code,
        department_id: null,
      })),
    subjects: sampleTaxonomy.subjects
      .filter((s) => s.is_active)
      .map((s) => ({
        id: s.id,
        campus_id: s.campus_id,
        name: s.name,
        code: s.code,
        department_id: s.department_id,
      })),
  }),

  searchTeachers: async (params: {
    q?: string;
    department?: string;
    designation?: string;
    subject?: string;
    page?: number;
    page_size?: number;
  }): Promise<PublicTeacherDirectoryPage> => {
    const q = params.q?.trim().toLowerCase() ?? "";
    const filtered = sampleDirectoryItems
      .filter((t) => {
        if (
          params.department &&
          (t.department ?? "").toLowerCase() !==
            params.department.trim().toLowerCase()
        ) {
          return false;
        }
        if (
          params.designation &&
          (t.designation ?? "").toLowerCase() !==
            params.designation.trim().toLowerCase()
        ) {
          return false;
        }
        if (
          params.subject &&
          !t.subjects.some(
            (s) => s.toLowerCase() === params.subject!.trim().toLowerCase()
          )
        ) {
          return false;
        }
        if (q) {
          const hay = [
            t.full_name,
            t.department ?? "",
            t.designation ?? "",
            ...t.subjects,
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name));

    const page = params.page ?? 1;
    const pageSize = params.page_size ?? 12;
    const total = filtered.length;
    const totalPages = Math.ceil(total / pageSize);
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      items,
      pagination: {
        page,
        page_size: pageSize,
        total,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_previous: page > 1,
      },
    };
  },

  getTeacher: async (id: string): Promise<PublicTeacherDirectoryItem> => {
    const found = sampleDirectoryItems.find((t) => t.id === id);
    if (!found) {
      throw new Error("Sample faculty profile not found.");
    }
    return found;
  },

  getMe: async (): Promise<MeResponse> => sampleMe,

  listMyRegistrations: async (): Promise<RegistrationApplication[]> =>
    sampleRegistrations,

  getTeacherPortal: async (): Promise<TeacherPortalState> => samplePortalState,

  publishDirect: async (body: {
    biography: string | null;
    employment_information: string | null;
    teaching_interests: string | null;
    profile_photo_object_key: string | null;
    office_room_id: string | null;
    department_id: string | null;
    designation_id: string | null;
    subject_ids: string[];
    primary_subject_id: string | null;
  }): Promise<TeacherPortalState> => {
    const rev = samplePortalState.published_revision!;
    const deptName =
      sampleTaxonomy.departments.find((d) => d.id === body.department_id)?.name ??
      null;
    const desigName =
      sampleTaxonomy.designations.find((g) => g.id === body.designation_id)
        ?.name ?? null;
    const mappedSubjects = body.subject_ids
      .map((id) => {
        const s = sampleTaxonomy.subjects.find((item) => item.id === id);
        if (!s) return null;
        return {
          subject_id: s.id,
          name: s.name,
          is_primary: s.id === body.primary_subject_id,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    samplePortalState = {
      ...samplePortalState,
      current_revision_no: samplePortalState.current_revision_no + 1,
      published_revision: {
        ...rev,
        revision_no: samplePortalState.current_revision_no + 1,
        biography: body.biography,
        employment_information: body.employment_information,
        teaching_interests: body.teaching_interests,
        profile_photo_object_key: body.profile_photo_object_key,
        office_room_id: body.office_room_id,
        department_id: body.department_id,
        designation_id: body.designation_id,
        subjects: mappedSubjects,
      },
    };
    sampleDirectoryItems = sampleDirectoryItems.map((item) =>
      item.id === TEACHER_PROFILE_ID
        ? {
            ...item,
            department: deptName,
            designation: desigName,
            biography: body.biography,
            subjects: mappedSubjects.map((s) => s.name),
            updated_at: new Date().toISOString(),
          }
        : item
    );
    return samplePortalState;
  },

  setVisibility: async (
    publication_state: "published" | "unpublished"
  ): Promise<TeacherPortalState> => {
    samplePortalState = { ...samplePortalState, publication_state };
    return samplePortalState;
  },

  upsertSensitiveRequest: async (body: {
    base_published_revision_id: string;
    full_name: string;
    educational_qualifications: string;
    submit_now: boolean;
  }): Promise<TeacherPortalState> => {
    const rev = samplePortalState.published_revision!;
    const changed: string[] = [];
    if (body.full_name !== rev.full_name) changed.push("full_name");
    if (body.educational_qualifications !== rev.educational_qualifications) {
      changed.push("educational_qualifications");
    }
    samplePortalState = {
      ...samplePortalState,
      active_sensitive_request: {
        ...rev,
        id: "90000000-0000-4000-8000-000000000099",
        revision_no: samplePortalState.current_revision_no + 1,
        revision_kind: "sensitive_change_request",
        review_status: body.submit_now ? "pending_review" : "draft",
        base_published_revision_id: body.base_published_revision_id,
        changed_sensitive_fields:
          changed.length > 0 ? changed : ["educational_qualifications"],
        full_name: body.full_name,
        educational_qualifications: body.educational_qualifications,
        submitted_at: body.submit_now ? new Date().toISOString() : null,
      },
    };
    return samplePortalState;
  },

  deleteSensitiveDraft: async (): Promise<TeacherPortalState> => {
    samplePortalState = {
      ...samplePortalState,
      active_sensitive_request: null,
    };
    return samplePortalState;
  },

  updatePrivateContact: async (body: {
    contact_email: string | null;
    contact_phone: string | null;
  }): Promise<PrivateContact> => {
    const contact: PrivateContact = {
      contact_email: body.contact_email,
      contact_phone: body.contact_phone,
      updated_at: new Date().toISOString(),
    };
    samplePortalState = { ...samplePortalState, private_contact: contact };
    return contact;
  },

  listAdminRegistrations: async (
    statusFilter?: string
  ): Promise<RegistrationApplication[]> =>
    statusFilter
      ? sampleRegistrations.filter((r) => r.status === statusFilter)
      : sampleRegistrations,

  decideRegistration: async (
    applicationId: string,
    body: { decision: "approved" | "rejected"; teacher_message?: string | null }
  ): Promise<RegistrationApplication> => {
    sampleRegistrations = sampleRegistrations.map((app) =>
      app.id === applicationId
        ? {
            ...app,
            status: body.decision,
            decision: body.decision,
            teacher_message: body.teacher_message ?? null,
            reviewed_at: new Date().toISOString(),
          }
        : app
    );
    const updated = sampleRegistrations.find((a) => a.id === applicationId)!;
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action:
          body.decision === "approved"
            ? "teacher_registration_approved"
            : "teacher_registration_rejected",
        entity_type: "teacher_registration_application",
        entity_id: applicationId,
        occurred_at: new Date().toISOString(),
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { decision: body.decision },
        reason: body.teacher_message ?? "Sample preview review",
      },
      ...sampleAuditEvents,
    ];
    return updated;
  },

  listAdminProfileReviews: async (): Promise<
    AdminSensitiveReviewQueueItem[]
  > => samplePendingReviews,

  decideProfileReview: async (
    revisionId: string,
    body: {
      decision: "approved" | "rejected" | "changes_requested";
      teacher_message?: string | null;
    }
  ): Promise<Record<string, unknown>> => {
    const existing = samplePendingReviews.find((r) => r.revision_id === revisionId);
    if (existing) {
      sampleDecidedReviewItems[revisionId] = existing;
      sampleProfileReviewHistory = [
        {
          revision_id: existing.revision_id,
          profile_id: existing.profile_id,
          current_full_name: existing.current_full_name,
          requested_full_name: existing.requested_full_name,
          changed_sensitive_fields: existing.changed_sensitive_fields,
          decision: body.decision,
          teacher_message: body.teacher_message ?? null,
          reviewed_at: new Date().toISOString(),
        },
        ...sampleProfileReviewHistory.filter((h) => h.revision_id !== revisionId),
      ];
    }
    samplePendingReviews = samplePendingReviews.filter(
      (r) => r.revision_id !== revisionId
    );
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `profile_review_${body.decision}`,
        entity_type: "teacher_profile_revision",
        entity_id: revisionId,
        occurred_at: new Date().toISOString(),
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { decision: body.decision },
        reason: body.teacher_message ?? "Sample sensitive change decision",
      },
      ...sampleAuditEvents,
    ];
    return { revision_id: revisionId, decision: body.decision };
  },

  listAdminProfileReviewHistory: async (): Promise<
    AdminSensitiveReviewHistoryItem[]
  > => sampleProfileReviewHistory,

  redoRegistrationDecision: async (
    applicationId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected";
      reason: string;
    }
  ): Promise<RegistrationApplication> => {
    const now = new Date().toISOString();
    sampleRegistrations = sampleRegistrations.map((app) =>
      app.id === applicationId
        ? {
            ...app,
            status:
              body.new_decision === "reopen"
                ? "pending_approval"
                : body.new_decision,
            decision:
              body.new_decision === "reopen" ? null : body.new_decision,
            teacher_message: body.reason,
            reviewed_at: body.new_decision === "reopen" ? null : now,
            updated_at: now,
          }
        : app
    );
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `registration_decision_redo_${body.new_decision}`,
        entity_type: "teacher_registration_application",
        entity_id: applicationId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { new_decision: body.new_decision },
        reason: body.reason,
      },
      ...sampleAuditEvents,
    ];
    return sampleRegistrations.find((a) => a.id === applicationId)!;
  },

  redoProfileReviewDecision: async (
    revisionId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected" | "changes_requested";
      reason: string;
    }
  ): Promise<Record<string, unknown>> => {
    const now = new Date().toISOString();
    if (body.new_decision === "reopen") {
      const orig = sampleDecidedReviewItems[revisionId];
      if (orig && !samplePendingReviews.some((r) => r.revision_id === revisionId)) {
        samplePendingReviews = [orig, ...samplePendingReviews];
      }
      sampleProfileReviewHistory = sampleProfileReviewHistory.filter(
        (h) => h.revision_id !== revisionId
      );
    } else {
      sampleProfileReviewHistory = sampleProfileReviewHistory.map((h) =>
        h.revision_id === revisionId
          ? {
              ...h,
              decision: body.new_decision as
                | "approved"
                | "rejected"
                | "changes_requested",
              teacher_message: body.reason,
              reviewed_at: now,
            }
          : h
      );
    }
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `profile_review_redo_${body.new_decision}`,
        entity_type: "teacher_profile_revision",
        entity_id: revisionId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { new_decision: body.new_decision },
        reason: body.reason,
      },
      ...sampleAuditEvents,
    ];
    return { revision_id: revisionId, status: body.new_decision };
  },

  listAdminTeachers: async (): Promise<AdminTeacherProfileSummary[]> =>
    sampleAdminTeachers,

  addAdminTeacher: async (body: {
    full_name: string;
    department_name: string;
    designation_name: string;
    educational_qualifications: string;
    office_room_id?: string | null;
  }): Promise<AdminTeacherProfileSummary> => {
    const profileId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const created: AdminTeacherProfileSummary = {
      profile_id: profileId,
      user_id: userId,
      campus_id: CAMPUS_ID,
      publication_state: "published",
      published_revision_id: crypto.randomUUID(),
      current_revision_no: 1,
      full_name: body.full_name,
      department_name: body.department_name || null,
      designation_name: body.designation_name || null,
      suspension_reason: null,
      archive_reason: null,
      updated_at: now,
    };
    sampleAdminTeachers = [created, ...sampleAdminTeachers];
    sampleDirectoryItems = [
      {
        id: profileId,
        campus_slug: sampleCampus.slug,
        campus_name: sampleCampus.name,
        full_name: body.full_name,
        photo_url: null,
        designation: body.designation_name || null,
        department: body.department_name || null,
        educational_qualifications: body.educational_qualifications,
        subjects: [],
        biography: "Added directly by Campus Administrator.",
        updated_at: now,
      },
      ...sampleDirectoryItems,
    ];
    if (body.office_room_id) {
      sampleTeacherFreeTimeRoom[profileId] = body.office_room_id;
    }
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: "teacher_added_by_admin",
        entity_type: "teacher_profile",
        entity_id: profileId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { full_name: body.full_name, department: body.department_name },
        reason: "Direct faculty onboarding by Campus Admin",
      },
      ...sampleAuditEvents,
    ];
    return created;
  },

  updateAdminTeacherState: async (
    profileId: string,
    body: { action: "suspended" | "reinstated" | "archived"; reason: string }
  ): Promise<AdminTeacherProfileSummary> => {
    const now = new Date().toISOString();
    const nextState =
      body.action === "suspended"
        ? "suspended"
        : body.action === "reinstated"
          ? "published"
          : "archived";
    sampleAdminTeachers = sampleAdminTeachers.map((t) =>
      t.profile_id === profileId
        ? {
            ...t,
            previous_publication_state: t.publication_state,
            last_state_action: body.action,
            last_state_changed_at: now,
            publication_state: nextState,
            suspension_reason:
              body.action === "suspended" ? body.reason : null,
            archive_reason: body.action === "archived" ? body.reason : null,
            updated_at: now,
          }
        : t
    );
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `profile_${body.action}`,
        entity_type: "teacher_profile",
        entity_id: profileId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { action: body.action },
        reason: body.reason,
      },
      ...sampleAuditEvents,
    ];
    return sampleAdminTeachers.find((t) => t.profile_id === profileId)!;
  },

  redoTeacherState: async (
    profileId: string,
    body: { reason: string }
  ): Promise<AdminTeacherProfileSummary> => {
    const now = new Date().toISOString();
    sampleAdminTeachers = sampleAdminTeachers.map((t) => {
      if (t.profile_id !== profileId) return t;
      const restored = t.previous_publication_state ?? "published";
      return {
        ...t,
        publication_state: restored,
        suspension_reason: null,
        archive_reason: null,
        last_state_action: null,
        previous_publication_state: null,
        last_state_changed_at: null,
        updated_at: now,
      };
    });
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: "profile_state_redo_within_6h",
        entity_type: "teacher_profile",
        entity_id: profileId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { restored: true },
        reason: body.reason,
      },
      ...sampleAuditEvents,
    ];
    return sampleAdminTeachers.find((t) => t.profile_id === profileId)!;
  },

  getAdminTaxonomy: async (): Promise<AdminTaxonomyBundle> => sampleTaxonomy,

  createDepartment: async (body: { name: string }): Promise<TaxonomyItemAdmin> => {
    const created: TaxonomyItemAdmin = {
      id: crypto.randomUUID(),
      campus_id: CAMPUS_ID,
      name: body.name,
      code: null,
      description: null,
      department_id: null,
      is_active: true,
    };
    sampleTaxonomy.departments = [...sampleTaxonomy.departments, created];
    return created;
  },

  updateDepartment: async (
    id: string,
    body: { is_active?: boolean; name?: string }
  ): Promise<TaxonomyItemAdmin> => {
    sampleTaxonomy.departments = sampleTaxonomy.departments.map((d) =>
      d.id === id ? { ...d, ...body } : d
    );
    return sampleTaxonomy.departments.find((d) => d.id === id)!;
  },

  createDesignation: async (body: { name: string }): Promise<TaxonomyItemAdmin> => {
    const created: TaxonomyItemAdmin = {
      id: crypto.randomUUID(),
      campus_id: CAMPUS_ID,
      name: body.name,
      code: null,
      description: null,
      department_id: null,
      is_active: true,
    };
    sampleTaxonomy.designations = [...sampleTaxonomy.designations, created];
    return created;
  },

  updateDesignation: async (
    id: string,
    body: { is_active?: boolean; name?: string }
  ): Promise<TaxonomyItemAdmin> => {
    sampleTaxonomy.designations = sampleTaxonomy.designations.map((g) =>
      g.id === id ? { ...g, ...body } : g
    );
    return sampleTaxonomy.designations.find((g) => g.id === id)!;
  },

  createSubject: async (body: {
    name: string;
    department_id?: string | null;
  }): Promise<TaxonomyItemAdmin> => {
    const created: TaxonomyItemAdmin = {
      id: crypto.randomUUID(),
      campus_id: CAMPUS_ID,
      name: body.name,
      code: null,
      description: null,
      department_id: body.department_id ?? null,
      is_active: true,
    };
    sampleTaxonomy.subjects = [...sampleTaxonomy.subjects, created];
    return created;
  },

  updateSubject: async (
    id: string,
    body: { is_active?: boolean; name?: string }
  ): Promise<TaxonomyItemAdmin> => {
    sampleTaxonomy.subjects = sampleTaxonomy.subjects.map((s) =>
      s.id === id ? { ...s, ...body } : s
    );
    return sampleTaxonomy.subjects.find((s) => s.id === id)!;
  },

  createBuilding: async (body: {
    name: string;
    code?: string | null;
    address?: string | null;
  }): Promise<BuildingAdmin> => {
    const created: BuildingAdmin = {
      id: crypto.randomUUID(),
      campus_id: CAMPUS_ID,
      name: body.name,
      code: body.code ?? null,
      address: body.address ?? null,
      latitude: null,
      longitude: null,
      is_active: true,
    };
    sampleTaxonomy.buildings = [...sampleTaxonomy.buildings, created];
    return created;
  },

  updateBuilding: async (
    buildingId: string,
    body: { is_active?: boolean; name?: string; code?: string | null }
  ): Promise<BuildingAdmin> => {
    sampleTaxonomy.buildings = sampleTaxonomy.buildings.map((b) =>
      b.id === buildingId ? { ...b, ...body } : b
    );
    if (body.is_active === false) {
      sampleTimetableEntries = sampleTimetableEntries.map((e) =>
        e.building_id === buildingId ? { ...e, needs_location_review: true } : e
      );
    }
    return sampleTaxonomy.buildings.find((b) => b.id === buildingId)!;
  },

  createRoom: async (body: {
    building_id: string;
    room_code: string;
    floor_label?: string | null;
    public_label?: string | null;
    room_type?: "classroom" | "lab" | "office" | "other";
  }): Promise<RoomOption> => {
    const b = sampleTaxonomy.buildings.find((x) => x.id === body.building_id);
    const created: RoomOption = {
      id: crypto.randomUUID(),
      building_id: body.building_id,
      building_name: b?.name ?? "",
      room_code: body.room_code,
      floor_label: body.floor_label ?? null,
      public_label: body.public_label ?? null,
      room_type: body.room_type ?? "classroom",
      is_active: true,
    };
    sampleTaxonomy.rooms = [...sampleTaxonomy.rooms, created];
    return created;
  },

  updateRoom: async (
    roomId: string,
    body: {
      is_active?: boolean;
      room_type?: "classroom" | "lab" | "office" | "other";
      public_label?: string | null;
    }
  ): Promise<RoomOption> => {
    sampleTaxonomy.rooms = sampleTaxonomy.rooms.map((r) =>
      r.id === roomId ? { ...r, ...body } : r
    );
    if (body.is_active === false) {
      sampleTimetableEntries = sampleTimetableEntries.map((e) =>
        e.room_id === roomId ? { ...e, needs_location_review: true } : e
      );
    }
    return sampleTaxonomy.rooms.find((r) => r.id === roomId)!;
  },

  listTeacherInvitations: async (): Promise<TeacherInvitation[]> =>
    sampleInvitations,

  createTeacherInvitation: async (body: {
    invited_email: string;
    invited_full_name?: string | null;
    expires_in_days?: number;
    notes?: string | null;
  }): Promise<TeacherInvitationCreateResponse> => {
    const token = `sample-invite-${crypto.randomUUID().slice(0, 12)}`;
    const inv: TeacherInvitation = {
      id: crypto.randomUUID(),
      campus_id: CAMPUS_ID,
      invited_email: body.invited_email,
      invited_full_name: body.invited_full_name ?? null,
      status: "pending",
      notes: body.notes ?? null,
      invited_by: TEACHER_USER_ID,
      accepted_user_id: null,
      accepted_application_id: null,
      expires_at: new Date(
        Date.now() + (body.expires_in_days ?? 7) * 86_400_000
      ).toISOString(),
      accepted_at: null,
      revoked_at: null,
      created_at: new Date().toISOString(),
    };
    sampleInvitations = [inv, ...sampleInvitations];
    return { invitation: inv, invite_token: token };
  },

  revokeTeacherInvitation: async (
    invitationId: string
  ): Promise<TeacherInvitation> => {
    sampleInvitations = sampleInvitations.map((inv) =>
      inv.id === invitationId
        ? { ...inv, status: "revoked", revoked_at: new Date().toISOString() }
        : inv
    );
    return sampleInvitations.find((inv) => inv.id === invitationId)!;
  },

  verifyTeacherInvitation: async (
    token: string
  ): Promise<TeacherInvitationVerify> => {
    if (!token.trim()) {
      throw new Error("Invitation token is required.");
    }
    return {
      id: sampleInvitations[0].id,
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      campus_slug: sampleCampus.slug,
      invited_email: sampleInvitations[0].invited_email,
      invited_full_name: sampleInvitations[0].invited_full_name,
      status: "pending",
      expires_at: sampleInvitations[0].expires_at,
    };
  },

  listAuditEvents: async (page = 1, pageSize = 25): Promise<AdminAuditEventPage> => ({
    items: sampleAuditEvents.slice((page - 1) * pageSize, page * pageSize),
    pagination: {
      page,
      page_size: pageSize,
      total: sampleAuditEvents.length,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    },
  }),

  upsertPerFieldSensitiveRequest: async (body: {
    field_name: "full_name" | "educational_qualifications";
    base_published_revision_id: string;
    proposed_value: string;
    submit_now: boolean;
  }): Promise<TeacherPortalState> => {
    const rev = samplePortalState.published_revision!;
    const existingList = samplePortalState.active_sensitive_requests ?? [];
    const filtered = existingList.filter(
      (r) => !r.changed_sensitive_fields.includes(body.field_name)
    );
    const created = {
      ...rev,
      id: crypto.randomUUID(),
      revision_no: samplePortalState.current_revision_no + 1,
      revision_kind: "sensitive_change_request" as const,
      review_status: body.submit_now
        ? ("pending_review" as const)
        : ("draft" as const),
      base_published_revision_id: body.base_published_revision_id,
      changed_sensitive_fields: [body.field_name],
      full_name:
        body.field_name === "full_name" ? body.proposed_value : rev.full_name,
      educational_qualifications:
        body.field_name === "educational_qualifications"
          ? body.proposed_value
          : rev.educational_qualifications,
      submitted_at: body.submit_now ? new Date().toISOString() : null,
    };
    samplePortalState = {
      ...samplePortalState,
      active_sensitive_request: created,
      active_sensitive_requests: [created, ...filtered],
      sensitive_request_history: [
        created,
        ...(samplePortalState.sensitive_request_history ?? []),
      ],
    };
    if (body.submit_now) {
      sampleNotifications = [
        {
          id: crypto.randomUUID(),
          recipient_user_id: TEACHER_USER_ID,
          event_type: "sensitive_request_submitted",
          channel: "email",
          status: "queued",
          subject: `Sensitive change submitted: ${body.field_name}`,
          body_preview: "Queued for campus administrator review.",
          created_at: new Date().toISOString(),
        },
        ...sampleNotifications,
      ];
    }
    return samplePortalState;
  },

  cancelSensitiveRequest: async (
    revisionId: string
  ): Promise<TeacherPortalState> => {
    const existingList = samplePortalState.active_sensitive_requests ?? [];
    const remaining = existingList.filter((r) => r.id !== revisionId);
    samplePortalState = {
      ...samplePortalState,
      active_sensitive_request: remaining[0] ?? null,
      active_sensitive_requests: remaining,
      sensitive_request_history: (
        samplePortalState.sensitive_request_history ?? []
      ).map((r) =>
        r.id === revisionId ? { ...r, review_status: "cancelled" as const } : r
      ),
    };
    sampleNotifications = [
      {
        id: crypto.randomUUID(),
        recipient_user_id: TEACHER_USER_ID,
        event_type: "sensitive_request_cancelled",
        channel: "email",
        status: "queued",
        subject: "Sensitive change request cancelled",
        body_preview: "Pending request was cancelled before review.",
        created_at: new Date().toISOString(),
      },
      ...sampleNotifications,
    ];
    return samplePortalState;
  },

  stagePhoto: async (body: {
    filename: string;
    content_type: string;
  }): Promise<PhotoStageResponse> => ({
    object_key: `faculty-photo/${crypto.randomUUID().replace(/-/g, "")}-${body.filename}`,
    content_type: body.content_type,
    max_size_bytes: 2_097_152,
  }),

  listMyClosureRequests: async (): Promise<ClosureRequest[]> =>
    sampleClosureRequests.filter((c) => c.user_id === TEACHER_USER_ID),

  submitClosureRequest: async (body: {
    reason: string;
  }): Promise<ClosureRequest> => {
    const created: ClosureRequest = {
      id: crypto.randomUUID(),
      user_id: TEACHER_USER_ID,
      campus_id: CAMPUS_ID,
      profile_id: TEACHER_PROFILE_ID,
      status: "pending_review",
      email_confirmed_at: new Date().toISOString(),
      reason: body.reason,
      requested_at: new Date().toISOString(),
      cancelled_at: null,
      reviewed_by: null,
      reviewed_at: null,
      reviewer_message: null,
    };
    sampleClosureRequests = [created, ...sampleClosureRequests];
    sampleNotifications = [
      {
        id: crypto.randomUUID(),
        recipient_user_id: TEACHER_USER_ID,
        event_type: "closure_submitted",
        channel: "email",
        status: "queued",
        subject: "Account closure request submitted",
        body_preview: "Pending campus administrator review.",
        created_at: new Date().toISOString(),
      },
      ...sampleNotifications,
    ];
    return created;
  },

  cancelClosureRequest: async (closureId: string): Promise<ClosureRequest> => {
    sampleClosureRequests = sampleClosureRequests.map((c) =>
      c.id === closureId
        ? {
            ...c,
            status: "cancelled",
            cancelled_at: new Date().toISOString(),
          }
        : c
    );
    return sampleClosureRequests.find((c) => c.id === closureId)!;
  },

  listNotifications: async (): Promise<NotificationEvent[]> =>
    sampleNotifications,

  listAdminClosureRequests: async (): Promise<ClosureRequest[]> =>
    sampleClosureRequests,

  decideClosureRequest: async (
    closureId: string,
    body: { decision: "approved" | "rejected"; reviewer_message: string }
  ): Promise<ClosureRequest> => {
    const now = new Date().toISOString();
    sampleClosureRequests = sampleClosureRequests.map((c) =>
      c.id === closureId
        ? {
            ...c,
            status: body.decision,
            reviewed_by: TEACHER_USER_ID,
            reviewed_at: now,
            reviewer_message: body.reviewer_message,
          }
        : c
    );
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `closure_${body.decision}`,
        entity_type: "account_closure_request",
        entity_id: closureId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: { status: "pending_review" },
        after_data: { status: body.decision },
        reason: body.reviewer_message,
      },
      ...sampleAuditEvents,
    ];
    return sampleClosureRequests.find((c) => c.id === closureId)!;
  },

  redoClosureDecision: async (
    closureId: string,
    body: {
      new_decision: "reopen" | "approved" | "rejected";
      reason: string;
    }
  ): Promise<ClosureRequest> => {
    const now = new Date().toISOString();
    sampleClosureRequests = sampleClosureRequests.map((c) =>
      c.id === closureId
        ? {
            ...c,
            status:
              body.new_decision === "reopen"
                ? "pending_review"
                : body.new_decision,
            reviewed_at: body.new_decision === "reopen" ? null : now,
            reviewer_message: body.reason,
          }
        : c
    );
    sampleAuditEvents = [
      {
        id: crypto.randomUUID(),
        actor_user_id: TEACHER_USER_ID,
        campus_id: CAMPUS_ID,
        action: `closure_decision_redo_${body.new_decision}`,
        entity_type: "account_closure_request",
        entity_id: closureId,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { status: body.new_decision },
        reason: body.reason,
      },
      ...sampleAuditEvents,
    ];
    return sampleClosureRequests.find((c) => c.id === closureId)!;
  },

  getOwnerConsoleData: async (): Promise<OwnerConsoleData> =>
    sampleOwnerConsoleData,

  createOwnerAdminAccount: async (body: {
    full_name: string;
    email: string;
    role_key: "campus_admin" | "dept_admin";
    department_name?: string | null;
    permissions: string[];
  }): Promise<OwnerConsoleData> => {
    const now = new Date().toISOString();
    const created: OwnerAdminAccount = {
      id: `adm-${crypto.randomUUID().slice(0, 6)}`,
      user_id: crypto.randomUUID(),
      full_name: body.full_name,
      email: body.email,
      role_key: body.role_key,
      campus_id: CAMPUS_ID,
      campus_name: sampleCampus.name,
      department_name: body.department_name || "All Departments",
      status: "active",
      mfa_enabled: false,
      permissions: body.permissions,
      created_at: now,
      last_active_at: now,
    };
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      admin_accounts: [created, ...sampleOwnerConsoleData.admin_accounts],
      system_audit_logs: [
        {
          id: crypto.randomUUID(),
          actor_user_id: OWNER_1_ID,
          campus_id: CAMPUS_ID,
          action: "admin_account_created",
          entity_type: "admin_account",
          entity_id: null,
          occurred_at: now,
          request_id: crypto.randomUUID(),
          before_data: null,
          after_data: { email: body.email, role_key: body.role_key },
          reason: `Created ${body.role_key} account for ${body.full_name}`,
        },
        ...sampleOwnerConsoleData.system_audit_logs,
      ],
    };
    return sampleOwnerConsoleData;
  },

  toggleOwnerAdminStatus: async (
    adminId: string
  ): Promise<OwnerConsoleData> => {
    const now = new Date().toISOString();
    const target = sampleOwnerConsoleData.admin_accounts.find(
      (a) => a.id === adminId
    );
    const toggledName = target?.full_name ?? "Admin Account";
    const nextStatus: "active" | "deactivated" =
      target?.status === "active" ? "deactivated" : "active";
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      admin_accounts: sampleOwnerConsoleData.admin_accounts.map((a) =>
        a.id === adminId ? { ...a, status: nextStatus } : a
      ),
    };
    sampleOwnerConsoleData.system_audit_logs = [
      {
        id: crypto.randomUUID(),
        actor_user_id: OWNER_1_ID,
        campus_id: CAMPUS_ID,
        action:
          nextStatus === "active"
            ? "admin_account_reactivated"
            : "admin_account_deactivated",
        entity_type: "admin_account",
        entity_id: null,
        occurred_at: now,
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { status: nextStatus },
        reason: `${toggledName} set to ${nextStatus}`,
      },
      ...sampleOwnerConsoleData.system_audit_logs,
    ];
    return sampleOwnerConsoleData;
  },

  updateRolePermissions: async (
    roleKey: string,
    permission: string
  ): Promise<OwnerConsoleData> => {
    const current = sampleOwnerConsoleData.role_permissions[roleKey] ?? [];
    const exists = current.includes(permission);
    const updated = exists
      ? current.filter((p) => p !== permission)
      : [...current, permission];
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      role_permissions: {
        ...sampleOwnerConsoleData.role_permissions,
        [roleKey]: updated,
      },
      system_audit_logs: [
        {
          id: crypto.randomUUID(),
          actor_user_id: OWNER_1_ID,
          campus_id: CAMPUS_ID,
          action: "rbac_permission_updated",
          entity_type: "role_permissions",
          entity_id: null,
          occurred_at: new Date().toISOString(),
          request_id: crypto.randomUUID(),
          before_data: { role_key: roleKey, permission, enabled: exists },
          after_data: { role_key: roleKey, permission, enabled: !exists },
          reason: `${!exists ? "Granted" : "Revoked"} ${permission} on ${roleKey}`,
        },
        ...sampleOwnerConsoleData.system_audit_logs,
      ],
    };
    return sampleOwnerConsoleData;
  },

  toggleDeptAdmin: async (memberId: string): Promise<OwnerConsoleData> => {
    let targetName = "";
    let nextFlag = false;
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      faculty_and_dept_admins: sampleOwnerConsoleData.faculty_and_dept_admins.map(
        (m) => {
          if (m.id !== memberId) return m;
          targetName = m.full_name;
          nextFlag = !m.is_dept_admin;
          return { ...m, is_dept_admin: nextFlag };
        }
      ),
    };
    sampleOwnerConsoleData.system_audit_logs = [
      {
        id: crypto.randomUUID(),
        actor_user_id: OWNER_1_ID,
        campus_id: CAMPUS_ID,
        action: nextFlag ? "dept_admin_promoted" : "dept_admin_revoked",
        entity_type: "teacher_profile",
        entity_id: memberId,
        occurred_at: new Date().toISOString(),
        request_id: crypto.randomUUID(),
        before_data: null,
        after_data: { is_dept_admin: nextFlag },
        reason: `${targetName} department admin status updated`,
      },
      ...sampleOwnerConsoleData.system_audit_logs,
    ];
    return sampleOwnerConsoleData;
  },

  decideSystemChange: async (
    changeId: string,
    decision: "approved" | "rejected"
  ): Promise<OwnerConsoleData> => {
    const now = new Date().toISOString();
    const target = sampleOwnerConsoleData.system_change_requests.find(
      (c) => c.id === changeId
    );
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      system_change_requests: sampleOwnerConsoleData.system_change_requests.map(
        (c): OwnerSystemChangeRequest =>
          c.id === changeId ? { ...c, status: decision, decided_at: now } : c
      ),
      system_audit_logs: [
        {
          id: crypto.randomUUID(),
          actor_user_id: OWNER_1_ID,
          campus_id: CAMPUS_ID,
          action: `system_change_${decision}`,
          entity_type: "system_change_request",
          entity_id: null,
          occurred_at: now,
          request_id: crypto.randomUUID(),
          before_data: { status: "pending" },
          after_data: { status: decision },
          reason: target?.title ?? "System change decision",
        },
        ...sampleOwnerConsoleData.system_audit_logs,
      ],
    };
    return sampleOwnerConsoleData;
  },

  updateOwnerSettings: async (
    patch: Partial<OwnerInstitutionSettings>
  ): Promise<OwnerConsoleData> => {
    const now = new Date().toISOString();
    sampleOwnerConsoleData = {
      ...sampleOwnerConsoleData,
      settings: {
        ...sampleOwnerConsoleData.settings,
        ...patch,
      },
      system_audit_logs: [
        {
          id: crypto.randomUUID(),
          actor_user_id: OWNER_1_ID,
          campus_id: CAMPUS_ID,
          action: "institution_settings_updated",
          entity_type: "institution_settings",
          entity_id: null,
          occurred_at: now,
          request_id: crypto.randomUUID(),
          before_data: null,
          after_data: patch as Record<string, unknown>,
          reason: "Updated institution-wide configuration from Owner Console",
        },
        ...sampleOwnerConsoleData.system_audit_logs,
      ],
    };
    return sampleOwnerConsoleData;
  },

  getOwnerOverview: async (): Promise<OwnerOverview> => sampleOwnerOverview,

  createOwnerProposal: async (body: {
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
  }): Promise<OwnerOverview> => {
    const threshold =
      body.proposal_type === "appoint_campus_admin" ||
      body.proposal_type === "revoke_campus_admin"
        ? "two_thirds"
        : "unanimous";
    const prop = {
      id: crypto.randomUUID(),
      proposal_type: body.proposal_type,
      target_user_id: body.target_user_id,
      campus_id: body.campus_id ?? CAMPUS_ID,
      proposed_by_owner_id: OWNER_1_ID,
      status: "open" as const,
      required_threshold: threshold as "two_thirds" | "unanimous",
      reason: body.reason,
      created_at: new Date().toISOString(),
      decided_at: null,
      votes: [
        {
          id: crypto.randomUUID(),
          owner_id: OWNER_1_ID,
          owner_name: "Project Owner 1 (Primary)",
          vote: "approve" as const,
          voted_at: new Date().toISOString(),
        },
      ],
    };
    sampleOwnerOverview = {
      ...sampleOwnerOverview,
      proposals: [prop, ...sampleOwnerOverview.proposals],
    };
    return sampleOwnerOverview;
  },

  castOwnerVote: async (
    proposalId: string,
    body: { vote: "approve" | "reject" }
  ): Promise<OwnerOverview> => {
    sampleOwnerOverview = {
      ...sampleOwnerOverview,
      proposals: sampleOwnerOverview.proposals.map((p) => {
        if (p.id !== proposalId) return p;
        const already = p.votes.some((v) => v.owner_id === OWNER_1_ID);
        const votes = already
          ? p.votes
          : [
              ...p.votes,
              {
                id: crypto.randomUUID(),
                owner_id: OWNER_1_ID,
                owner_name: "Project Owner 1 (Primary)",
                vote: body.vote,
                voted_at: new Date().toISOString(),
              },
            ];
        const approvals = votes.filter((v) => v.vote === "approve").length;
        const needed = p.required_threshold === "two_thirds" ? 2 : 3;
        return {
          ...p,
          votes,
          status: approvals >= needed ? ("executed" as const) : p.status,
          decided_at: approvals >= needed ? new Date().toISOString() : p.decided_at,
        };
      }),
    };
    return sampleOwnerOverview;
  },

  getTeacherTimetable: async (
    teacherId: string
  ): Promise<PublicTeacherTimetable> => {
    const teacher = sampleDirectoryItems.find((t) => t.id === teacherId);
    if (!teacher) {
      throw new Error("Teacher not found");
    }
    const entries =
      teacherId === TEACHER_PROFILE_ID
        ? sampleTimetableEntries.filter((e) => e.status === "published")
        : [];
    const sittingRoomId =
      teacherId === TEACHER_PROFILE_ID
        ? samplePortalState.published_revision?.office_room_id ??
          sampleTeacherFreeTimeRoom[teacherId]
        : sampleTeacherFreeTimeRoom[teacherId];
    const sittingRoom = sittingRoomId
      ? sampleTaxonomy.rooms.find((r) => r.id === sittingRoomId)
      : null;
    const sittingBuilding = sittingRoom
      ? sampleTaxonomy.buildings.find((b) => b.id === sittingRoom.building_id)
      : null;
    return {
      teacher_id: teacher.id,
      teacher_full_name: teacher.full_name,
      campus_id: CAMPUS_ID,
      campus_slug: sampleCampus.slug,
      campus_name: sampleCampus.name,
      campus_timezone: sampleCampus.timezone,
      operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
      timetable_version: sampleTimetableVersion,
      last_updated_at: "2026-12-14T08:00:00Z",
      has_published_timetable: entries.length > 0,
      free_time_location: sittingRoom
        ? {
            building_name: sittingRoom.building_name,
            building_code: sittingBuilding?.code ?? null,
            room_code: sittingRoom.room_code,
            room_label: sittingRoom.public_label,
            floor_label: sittingRoom.floor_label,
            hours_note:
              teacherId === TEACHER_PROFILE_ID
                ? "Mon–Fri · Free periods & Office Hours"
                : "Available in cabin between lectures",
          }
        : null,
      slots: entries.map((e) => ({
        entry_id: e.id,
        day_of_week: e.day_of_week,
        start_time: e.start_time,
        end_time: e.end_time,
        entry_type: e.entry_type,
        subject_name: e.subject_name,
        class_course: e.class_course,
        class_section: e.class_section,
        building_name: e.building_name,
        building_code: e.building_code,
        room_code: e.room_code,
        room_public_label: e.room_public_label,
        room_type: e.room_type,
        effective_from: e.effective_from,
        effective_until: e.effective_until,
        needs_location_review: e.needs_location_review,
        exceptions: e.exceptions,
        updated_at: e.updated_at,
      })),
    };
  },

  getMyTimetable: async (): Promise<TeacherTimetablePortal> => ({
    profile_id: TEACHER_PROFILE_ID,
    campus_id: CAMPUS_ID,
    campus_name: sampleCampus.name,
    campus_timezone: sampleCampus.timezone,
    operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
    timetable_version: sampleTimetableVersion,
    last_updated_at: new Date().toISOString(),
    entries: sampleTimetableEntries,
    room_conflicts: [],
    available_buildings: sampleTaxonomy.buildings.map((b) => ({
      id: b.id,
      name: b.name,
      code: b.code,
      is_active: b.is_active,
    })),
    available_rooms: sampleTaxonomy.rooms,
    available_subjects: sampleTaxonomy.subjects.map((s) => ({
      id: s.id,
      campus_id: s.campus_id,
      name: s.name,
      code: s.code,
      department_id: s.department_id,
    })),
    audit_history: [],
  }),

  createTimetableEntry: async (body: {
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
  }): Promise<TeacherTimetablePortal> => {
    const b = sampleTaxonomy.buildings.find((x) => x.id === body.building_id);
    const r = sampleTaxonomy.rooms.find((x) => x.id === body.room_id);
    const s = sampleTaxonomy.subjects.find((x) => x.id === body.subject_id);
    const now = new Date().toISOString();
    const created: TeacherTimetableEntry = {
      id: crypto.randomUUID(),
      profile_id: TEACHER_PROFILE_ID,
      campus_id: CAMPUS_ID,
      day_of_week: body.day_of_week,
      start_time: body.start_time,
      end_time: body.end_time,
      entry_type: body.entry_type,
      subject_id: body.subject_id ?? null,
      subject_name: s?.name ?? body.subject_label ?? null,
      subject_label: body.subject_label ?? null,
      class_course: body.class_course ?? null,
      class_section: body.class_section ?? null,
      building_id: body.building_id ?? null,
      building_name: b?.name ?? null,
      building_code: b?.code ?? null,
      room_id: body.room_id ?? null,
      room_code: r?.room_code ?? null,
      room_public_label: r?.public_label ?? null,
      room_type: r?.room_type ?? null,
      effective_from: body.effective_from ?? null,
      effective_until: body.effective_until ?? null,
      status: body.status,
      needs_location_review: false,
      internal_notes: body.internal_notes ?? null,
      entry_version: 1,
      exceptions: [],
      created_at: now,
      updated_at: now,
    };
    sampleTimetableEntries = [...sampleTimetableEntries, created];
    sampleTimetableVersion += 1;
    return previewApi.getMyTimetable();
  },

  updateTimetableEntry: async (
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
  ): Promise<TeacherTimetablePortal> => {
    const b = sampleTaxonomy.buildings.find((x) => x.id === body.building_id);
    const r = sampleTaxonomy.rooms.find((x) => x.id === body.room_id);
    const s = sampleTaxonomy.subjects.find((x) => x.id === body.subject_id);
    sampleTimetableEntries = sampleTimetableEntries.map((e) =>
      e.id === entryId
        ? {
            ...e,
            ...body,
            subject_name: s?.name ?? body.subject_label ?? null,
            building_name: b?.name ?? null,
            building_code: b?.code ?? null,
            room_code: r?.room_code ?? null,
            room_public_label: r?.public_label ?? null,
            room_type: r?.room_type ?? null,
            needs_location_review: false,
            entry_version: e.entry_version + 1,
            updated_at: new Date().toISOString(),
          }
        : e
    );
    sampleTimetableVersion += 1;
    return previewApi.getMyTimetable();
  },

  deleteTimetableEntry: async (
    entryId: string
  ): Promise<TeacherTimetablePortal> => {
    sampleTimetableEntries = sampleTimetableEntries.filter(
      (e) => e.id !== entryId
    );
    sampleTimetableVersion += 1;
    return previewApi.getMyTimetable();
  },

  publishTeacherTimetable: async (): Promise<TeacherTimetablePortal> => {
    sampleTimetableEntries = sampleTimetableEntries.map((e) => ({
      ...e,
      status: "published",
      updated_at: new Date().toISOString(),
    }));
    sampleTimetableVersion += 1;
    return previewApi.getMyTimetable();
  },

  createTimetableException: async (
    entryId: string,
    body: {
      exception_date: string;
      exception_type: TimetableExceptionType;
      public_note?: string | null;
    }
  ): Promise<TeacherTimetablePortal> => {
    sampleTimetableEntries = sampleTimetableEntries.map((e) =>
      e.id === entryId
        ? {
            ...e,
            exceptions: [
              ...e.exceptions,
              {
                exception_id: crypto.randomUUID(),
                entry_id: entryId,
                exception_date: body.exception_date,
                exception_type: body.exception_type,
                replacement_building_name: null,
                replacement_building_code: null,
                replacement_room_code: null,
                replacement_room_public_label: null,
                replacement_start_time: null,
                replacement_end_time: null,
                public_note: body.public_note ?? null,
              },
            ],
          }
        : e
    );
    return previewApi.getMyTimetable();
  },

  deleteTimetableException: async (
    exceptionId: string
  ): Promise<TeacherTimetablePortal> => {
    sampleTimetableEntries = sampleTimetableEntries.map((e) => ({
      ...e,
      exceptions: e.exceptions.filter((ex) => ex.exception_id !== exceptionId),
    }));
    return previewApi.getMyTimetable();
  },

  getAdminTimetables: async (): Promise<AdminTimetableOverview> => ({
    campus_id: CAMPUS_ID,
    campus_name: sampleCampus.name,
    campus_timezone: sampleCampus.timezone,
    operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
    teacher_timetables: [
      {
        profile_id: TEACHER_PROFILE_ID,
        teacher_full_name: "Dr. Kavita Deshmukh",
        publication_state: "published",
        timetable_version: sampleTimetableVersion,
        last_updated_at: new Date().toISOString(),
        published_count: sampleTimetableEntries.filter(
          (e) => e.status === "published"
        ).length,
        draft_count: sampleTimetableEntries.filter((e) => e.status === "draft")
          .length,
        needs_location_review_count: sampleTimetableEntries.filter(
          (e) => e.needs_location_review
        ).length,
        slots: sampleTimetableEntries,
      },
    ],
    room_conflicts: [],
  }),

  getCampusTimetableOverview: async (params: {
    campus_slug?: string;
    day_of_week?: DayOfWeek;
    department?: string;
  } = {}): Promise<PublicCampusTimetableOverview> => {
    const operatingDays: DayOfWeek[] = [
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
    ];
    const selectedDay: DayOfWeek =
      params.day_of_week && operatingDays.includes(params.day_of_week)
        ? params.day_of_week
        : "mon";
    const deptFilter = params.department?.trim().toLowerCase() || "";
    const teachers = sampleDirectoryItems
      .filter(
        (t) =>
          !deptFilter || (t.department ?? "").toLowerCase() === deptFilter
      )
      .map((t) => ({
        id: t.id,
        full_name: t.full_name,
        department: t.department,
        designation: t.designation,
        published_slot_count:
          t.id === TEACHER_PROFILE_ID
            ? sampleTimetableEntries.filter((e) => e.status === "published")
                .length
            : 0,
      }));
    const primaryTeacher = sampleDirectoryItems.find(
      (t) => t.id === TEACHER_PROFILE_ID
    );
    const matchingEntries: PublicCampusScheduleSlot[] =
      !primaryTeacher ||
      (deptFilter &&
        (primaryTeacher.department ?? "").toLowerCase() !== deptFilter)
        ? []
        : sampleTimetableEntries
            .filter(
              (e) =>
                e.status === "published" && e.day_of_week === selectedDay
            )
            .sort((a, b) => a.start_time.localeCompare(b.start_time))
            .map((e) => ({
              entry_id: e.id,
              teacher_id: primaryTeacher.id,
              teacher_full_name: primaryTeacher.full_name,
              department: primaryTeacher.department,
              day_of_week: e.day_of_week,
              start_time: e.start_time,
              end_time: e.end_time,
              entry_type: e.entry_type,
              subject_name: e.subject_name ?? e.subject_label,
              class_course: e.class_course,
              class_section: e.class_section,
              building_name: e.building_name,
              building_code: e.building_code,
              room_code: e.room_code,
              room_public_label: e.room_public_label,
              room_type: e.room_type ?? null,
            }));

    return {
      campus_id: CAMPUS_ID,
      campus_slug: sampleCampus.slug,
      campus_name: sampleCampus.name,
      campus_timezone: sampleCampus.timezone,
      operating_days: operatingDays,
      selected_day: selectedDay,
      teachers,
      classes: matchingEntries.filter(
        (s) =>
          s.entry_type !== "free_period" &&
          s.entry_type !== "office_hour" &&
          s.entry_type !== "break"
      ),
      free_slots: matchingEntries.filter(
        (s) => s.entry_type === "free_period" || s.entry_type === "office_hour"
      ),
    };
  },
};
