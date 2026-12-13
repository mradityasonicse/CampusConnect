-- CampusConnect Phase 5.3.2.2 — fail-closed security baseline.
-- DRAFT / NOT APPROVED FOR EXECUTION. No statement in this file was executed.
-- RLS is enabled and forced on every application table. No policies or runtime
-- table grants are intentionally added: lifecycle and authorization semantics
-- still require implementation and adversarial review before any path is opened.

REVOKE ALL ON SCHEMA campus_private
  FROM PUBLIC, anon, authenticated, service_role,
       campusconnect_runtime, campusconnect_directory_reader;

REVOKE ALL ON ALL TABLES IN SCHEMA campus_private
  FROM PUBLIC, anon, authenticated, service_role,
       campusconnect_runtime, campusconnect_directory_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA campus_private
  FROM PUBLIC, anon, authenticated, service_role,
       campusconnect_runtime, campusconnect_directory_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA campus_private
  FROM PUBLIC, anon, authenticated, service_role,
       campusconnect_runtime, campusconnect_directory_reader;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA campus_private
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role,
    campusconnect_runtime, campusconnect_directory_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA campus_private
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role,
    campusconnect_runtime, campusconnect_directory_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA campus_private
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role,
    campusconnect_runtime, campusconnect_directory_reader;

ALTER TABLE campus_private.campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.campuses FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.app_users FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.app_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.app_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.user_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.user_role_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.admin_role_authorization_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.admin_role_authorization_events FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.departments FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.designations FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.subjects FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.buildings FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.rooms FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_registration_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_registration_applications FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_registration_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_registration_review_events FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profile_state_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profile_state_events FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profile_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_profile_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_revision_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_revision_subjects FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.profile_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.profile_review_events FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_private_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_private_contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.admin_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.admin_audit_events FORCE ROW LEVEL SECURITY;

-- Bootstrap/role-authorization attestations are also closed by default. No
-- runtime principal or Data API role may create/alter these records at launch.

-- RLS without applicable policies is default-deny. Do not add API exposure,
-- anon/authenticated grants, runtime grants, functions, or transition policies
-- until the associated schema and authorization blockers are reviewed.
