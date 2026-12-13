-- CampusConnect Phase 5.3.2.2 — local-only schema draft.
-- DRAFT / NOT APPROVED FOR EXECUTION. No statement in this file was executed.
-- Application objects are placed in a schema that is not listed in the current
-- Supabase Data API exposed-schema configuration. The next migration also
-- revokes API-role grants and enables/forces RLS.
-- No legacy Teacher Locator records, identifiers, or seed data are included.
-- Owner/operator must provision runtime credentials outside migration source.

CREATE ROLE campusconnect_runtime
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

CREATE ROLE campusconnect_directory_reader
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

CREATE SCHEMA campus_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA campus_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE campus_private.campuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  slug text NOT NULL CHECK (slug = lower(btrim(slug)) AND length(slug) BETWEEN 1 AND 100),
  timezone text NOT NULL CHECK (length(btrim(timezone)) BETWEEN 1 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campuses_slug_uq UNIQUE (slug)
);

CREATE TABLE campus_private.app_users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 200),
  account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  anonymized_at timestamptz,
  CONSTRAINT app_users_closed_at_ck CHECK (
    (account_status = 'closed' AND closed_at IS NOT NULL AND anonymized_at IS NOT NULL
      AND display_name = 'Closed account')
    OR (account_status <> 'closed' AND closed_at IS NULL AND anonymized_at IS NULL)
  ),
  CONSTRAINT app_users_anonymized_state_ck CHECK (
    anonymized_at IS NULL OR account_status = 'closed'
  )
);

CREATE TABLE campus_private.app_roles (
  role_key text PRIMARY KEY CHECK (role_key IN ('teacher', 'campus_admin', 'platform_admin')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  is_assignable boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO campus_private.app_roles (role_key, description, is_assignable) VALUES
  ('teacher', 'Approved teacher account for the initial campus.', true),
  ('campus_admin', 'Campus-scoped administrator; performs registration and sensitive-change decisions.', true),
  ('platform_admin', 'Deferred catalog role; not assignable and has no launch permissions.', false);

-- Owner-authorized campus-admin assignment/revocation attestations. This table
-- is not writable by either runtime role; later policies/grants must keep it
-- restricted to an owner-controlled operation. The operator reference is an
-- audit identifier, never a credential or secret.
CREATE TABLE campus_private.admin_role_authorization_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL CHECK (action IN (
    'initial_bootstrap', 'appoint_campus_admin', 'revoke_campus_admin'
  )),
  target_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  role_key text NOT NULL DEFAULT 'campus_admin' CHECK (role_key = 'campus_admin'),
  owner_operator_reference text NOT NULL
    CHECK (length(btrim(owner_operator_reference)) BETWEEN 1 AND 500),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 4000),
  authorized_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL UNIQUE,
  CONSTRAINT admin_role_authorization_event_target_uq
    UNIQUE (id, target_user_id, campus_id, role_key, action)
);
CREATE UNIQUE INDEX admin_role_initial_bootstrap_once_uq
  ON campus_private.admin_role_authorization_events ((action))
  WHERE action = 'initial_bootstrap';
CREATE INDEX admin_role_authorization_target_time_idx
  ON campus_private.admin_role_authorization_events (target_user_id, authorized_at DESC);
CREATE INDEX admin_role_authorization_campus_time_idx
  ON campus_private.admin_role_authorization_events (campus_id, authorized_at DESC);

CREATE TABLE campus_private.user_role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  role_key text NOT NULL REFERENCES campus_private.app_roles(role_key) ON DELETE RESTRICT,
  campus_id uuid REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  grant_authorization_event_id uuid,
  grant_authorization_action text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  revocation_authorization_event_id uuid,
  revocation_authorization_action text,
  assignment_reason text NOT NULL CHECK (length(btrim(assignment_reason)) BETWEEN 1 AND 2000),
  CONSTRAINT user_role_assignments_actor_ck CHECK (assigned_by IS NULL OR assigned_by <> user_id),
  CONSTRAINT user_role_assignments_grant_authority_ck CHECK (
    (role_key = 'campus_admin' AND assigned_by IS NULL
      AND grant_authorization_event_id IS NOT NULL
      AND grant_authorization_action IS NOT NULL
      AND grant_authorization_action IN ('initial_bootstrap', 'appoint_campus_admin'))
    OR (role_key <> 'campus_admin' AND assigned_by IS NOT NULL
      AND grant_authorization_event_id IS NULL AND grant_authorization_action IS NULL)
  ),
  CONSTRAINT user_role_assignments_revocation_ck CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_authorization_event_id IS NULL
      AND revocation_authorization_action IS NULL)
    OR (revoked_at IS NOT NULL AND role_key = 'campus_admin' AND revoked_by IS NULL
      AND revocation_authorization_event_id IS NOT NULL
      AND revocation_authorization_action IS NOT NULL
      AND revocation_authorization_action = 'revoke_campus_admin')
    OR (revoked_at IS NOT NULL AND role_key <> 'campus_admin' AND revoked_by IS NOT NULL
      AND revoked_by <> user_id AND revocation_authorization_event_id IS NULL
      AND revocation_authorization_action IS NULL)
  ),
  CONSTRAINT user_role_assignments_scope_ck CHECK (
    role_key IN ('teacher', 'campus_admin') AND campus_id IS NOT NULL
  ),
  CONSTRAINT user_role_assignment_grant_owner_event_fk
    FOREIGN KEY (grant_authorization_event_id, user_id, campus_id, role_key,
      grant_authorization_action)
    REFERENCES campus_private.admin_role_authorization_events
      (id, target_user_id, campus_id, role_key, action)
    ON DELETE RESTRICT,
  CONSTRAINT user_role_assignment_revoke_owner_event_fk
    FOREIGN KEY (revocation_authorization_event_id, user_id, campus_id, role_key,
      revocation_authorization_action)
    REFERENCES campus_private.admin_role_authorization_events
      (id, target_user_id, campus_id, role_key, action)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX user_role_assignments_grant_event_uq
  ON campus_private.user_role_assignments (grant_authorization_event_id)
  WHERE grant_authorization_event_id IS NOT NULL;
CREATE UNIQUE INDEX user_role_assignments_revoke_event_uq
  ON campus_private.user_role_assignments (revocation_authorization_event_id)
  WHERE revocation_authorization_event_id IS NOT NULL;
CREATE UNIQUE INDEX user_role_assignments_active_campus_uq
  ON campus_private.user_role_assignments (user_id, role_key, campus_id)
  WHERE revoked_at IS NULL AND campus_id IS NOT NULL;
CREATE UNIQUE INDEX user_role_assignments_active_global_uq
  ON campus_private.user_role_assignments (user_id, role_key)
  WHERE revoked_at IS NULL AND campus_id IS NULL;
CREATE INDEX user_role_assignments_active_user_idx
  ON campus_private.user_role_assignments (user_id)
  WHERE revoked_at IS NULL;
CREATE INDEX user_role_assignments_active_campus_role_idx
  ON campus_private.user_role_assignments (campus_id, role_key)
  WHERE revoked_at IS NULL;

CREATE FUNCTION campus_private.guard_user_role_assignment_history()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'role assignment history cannot be deleted'
      USING ERRCODE = '55000';
  END IF;
  IF OLD.revoked_at IS NOT NULL
     OR (to_jsonb(NEW) - ARRAY['revoked_at', 'revoked_by',
          'revocation_authorization_event_id', 'revocation_authorization_action'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['revoked_at', 'revoked_by',
          'revocation_authorization_event_id', 'revocation_authorization_action'])
     OR NEW.revoked_at IS NULL THEN
    RAISE EXCEPTION 'role assignment is immutable except for one revocation transition'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER user_role_assignment_immutable
  BEFORE UPDATE OR DELETE ON campus_private.user_role_assignments
  FOR EACH ROW EXECUTE FUNCTION campus_private.guard_user_role_assignment_history();

CREATE FUNCTION campus_private.validate_role_assignment_target()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_account_status text;
  v_assignable boolean;
BEGIN
  SELECT u.account_status, r.is_assignable INTO v_account_status, v_assignable
    FROM campus_private.app_users AS u
    JOIN campus_private.app_roles AS r ON r.role_key = NEW.role_key
   WHERE u.id = NEW.user_id;
  IF NOT FOUND OR v_account_status <> 'active' OR v_assignable IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'roles may only be assigned to active accounts when the role is assignable'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.role_key = 'teacher' AND NOT EXISTS (
    SELECT 1 FROM campus_private.teacher_registration_applications AS a
      JOIN campus_private.teacher_profiles AS p
        ON p.registration_application_id = a.id
       AND p.user_id = a.user_id AND p.campus_id = a.campus_id
     WHERE a.user_id = NEW.user_id AND a.campus_id = NEW.campus_id
       AND a.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'teacher role requires an approved registration and matching profile'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.role_key = 'campus_admin' AND NOT EXISTS (
    SELECT 1 FROM campus_private.campuses AS c
     WHERE c.id = NEW.campus_id AND c.is_active
  ) THEN
    RAISE EXCEPTION 'campus administrator role requires an active campus'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER user_role_assignment_target_guard
  BEFORE INSERT ON campus_private.user_role_assignments
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_role_assignment_target();

CREATE TABLE campus_private.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 50),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT departments_id_campus_uq UNIQUE (id, campus_id)
);
CREATE UNIQUE INDEX departments_campus_name_uq
  ON campus_private.departments (campus_id, lower(btrim(name)));
CREATE UNIQUE INDEX departments_campus_code_uq
  ON campus_private.departments (campus_id, code) WHERE code IS NOT NULL;
CREATE INDEX departments_active_campus_idx
  ON campus_private.departments (campus_id, is_active);

CREATE TABLE campus_private.designations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 50),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT designations_id_campus_uq UNIQUE (id, campus_id)
);
CREATE UNIQUE INDEX designations_campus_name_uq
  ON campus_private.designations (campus_id, lower(btrim(name)));
CREATE UNIQUE INDEX designations_campus_code_uq
  ON campus_private.designations (campus_id, code) WHERE code IS NOT NULL;
CREATE INDEX designations_active_campus_idx
  ON campus_private.designations (campus_id, is_active);

CREATE TABLE campus_private.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  department_id uuid,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 50),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subjects_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT subjects_department_campus_fk
    FOREIGN KEY (department_id, campus_id)
    REFERENCES campus_private.departments (id, campus_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX subjects_campus_name_uq
  ON campus_private.subjects (campus_id, lower(btrim(name)));
CREATE UNIQUE INDEX subjects_campus_code_uq
  ON campus_private.subjects (campus_id, code) WHERE code IS NOT NULL;
CREATE INDEX subjects_campus_department_active_idx
  ON campus_private.subjects (campus_id, department_id, is_active);

CREATE TABLE campus_private.buildings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 50),
  address text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT buildings_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT buildings_latitude_ck CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT buildings_longitude_ck CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  CONSTRAINT buildings_coordinate_pair_ck CHECK ((latitude IS NULL) = (longitude IS NULL))
);
CREATE UNIQUE INDEX buildings_campus_name_uq
  ON campus_private.buildings (campus_id, lower(btrim(name)));
CREATE UNIQUE INDEX buildings_campus_code_uq
  ON campus_private.buildings (campus_id, code) WHERE code IS NOT NULL;
CREATE INDEX buildings_active_campus_idx
  ON campus_private.buildings (campus_id, is_active);

CREATE TABLE campus_private.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  building_id uuid NOT NULL,
  room_code text NOT NULL CHECK (length(btrim(room_code)) BETWEEN 1 AND 50),
  floor_label text,
  public_label text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rooms_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT rooms_building_code_uq UNIQUE (building_id, room_code),
  CONSTRAINT rooms_building_campus_fk
    FOREIGN KEY (building_id, campus_id)
    REFERENCES campus_private.buildings (id, campus_id) ON DELETE RESTRICT
);
CREATE INDEX rooms_active_building_idx
  ON campus_private.rooms (building_id, is_active);

-- Registration approval is distinct from profile-change review. The initial
-- Full Name and Educational Qualifications below are explicitly covered by
-- this one-time registration decision; Auth email itself is never copied.
CREATE TABLE campus_private.teacher_registration_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('pending_verification', 'pending_approval', 'approved', 'rejected')),
  email_verified_at timestamptz,
  submitted_at timestamptz,
  initial_full_name text NOT NULL CHECK (length(btrim(initial_full_name)) BETWEEN 1 AND 200),
  initial_educational_qualifications text
    CHECK (initial_educational_qualifications IS NULL
      OR length(initial_educational_qualifications) <= 10000),
  supersedes_application_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_registration_applications_id_user_campus_uq UNIQUE (id, user_id, campus_id),
  CONSTRAINT teacher_registration_applications_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT teacher_registration_applications_verify_state_ck CHECK (
    (status = 'pending_verification' AND submitted_at IS NULL)
    OR (status IN ('pending_approval', 'approved', 'rejected')
      AND email_verified_at IS NOT NULL AND submitted_at IS NOT NULL)
  ),
  CONSTRAINT teacher_registration_qualifications_required_ck CHECK (
    status NOT IN ('pending_approval', 'approved')
    OR (initial_educational_qualifications IS NOT NULL
      AND length(btrim(initial_educational_qualifications)) BETWEEN 1 AND 10000)
  ),
  CONSTRAINT teacher_registration_applications_supersedes_fk
    FOREIGN KEY (supersedes_application_id, user_id, campus_id)
    REFERENCES campus_private.teacher_registration_applications (id, user_id, campus_id)
    ON DELETE RESTRICT
);
CREATE UNIQUE INDEX teacher_registration_one_active_application_uq
  ON campus_private.teacher_registration_applications (user_id)
  WHERE status IN ('pending_verification', 'pending_approval');
CREATE INDEX teacher_registration_pending_campus_idx
  ON campus_private.teacher_registration_applications (campus_id, submitted_at, id)
  WHERE status = 'pending_approval';
CREATE INDEX teacher_registration_user_history_idx
  ON campus_private.teacher_registration_applications (user_id, created_at DESC);

CREATE TABLE campus_private.teacher_registration_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  applicant_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  administrator_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  teacher_message text,
  internal_notes text,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL,
  resulting_profile_id uuid,
  resulting_revision_id uuid,
  CONSTRAINT teacher_registration_review_request_id_uq UNIQUE (request_id),
  CONSTRAINT teacher_registration_one_decision_uq UNIQUE (application_id),
  CONSTRAINT teacher_registration_event_application_fk
    FOREIGN KEY (application_id, applicant_user_id, campus_id)
    REFERENCES campus_private.teacher_registration_applications (id, user_id, campus_id)
    ON DELETE RESTRICT,
  CONSTRAINT teacher_registration_no_self_approval_ck
    CHECK (administrator_user_id <> applicant_user_id),
  CONSTRAINT teacher_registration_result_ck CHECK (
    (decision = 'approved' AND resulting_profile_id IS NOT NULL AND resulting_revision_id IS NOT NULL)
    OR (decision = 'rejected' AND resulting_profile_id IS NULL AND resulting_revision_id IS NULL)
  ),
  CONSTRAINT teacher_registration_rejection_message_ck CHECK (
    (decision = 'rejected' AND teacher_message IS NOT NULL
      AND length(btrim(teacher_message)) BETWEEN 1 AND 2000)
    OR (decision = 'approved' AND (teacher_message IS NULL
      OR length(btrim(teacher_message)) BETWEEN 1 AND 2000))
  ),
  CONSTRAINT teacher_registration_internal_notes_ck CHECK (
    internal_notes IS NULL OR length(btrim(internal_notes)) BETWEEN 1 AND 4000
  )
);
CREATE INDEX teacher_registration_events_admin_time_idx
  ON campus_private.teacher_registration_review_events (administrator_user_id, reviewed_at DESC);
CREATE INDEX teacher_registration_events_campus_time_idx
  ON campus_private.teacher_registration_review_events (campus_id, reviewed_at DESC);

CREATE TABLE campus_private.teacher_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  registration_application_id uuid NOT NULL UNIQUE,
  publication_state text NOT NULL DEFAULT 'unpublished'
    CHECK (publication_state IN ('unpublished', 'published', 'suspended', 'archived')),
  published_revision_id uuid,
  current_revision_no integer NOT NULL DEFAULT 0 CHECK (current_revision_no >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  suspended_at timestamptz,
  suspension_reason text,
  archived_at timestamptz,
  archive_reason text,
  CONSTRAINT teacher_profiles_id_user_uq UNIQUE (id, user_id),
  CONSTRAINT teacher_profiles_id_user_campus_uq UNIQUE (id, user_id, campus_id),
  CONSTRAINT teacher_profiles_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT teacher_profiles_registration_owner_campus_fk
    FOREIGN KEY (registration_application_id, user_id, campus_id)
    REFERENCES campus_private.teacher_registration_applications (id, user_id, campus_id)
    ON DELETE RESTRICT,
  CONSTRAINT teacher_profiles_publication_pointer_ck CHECK (
    (publication_state = 'published' AND published_revision_id IS NOT NULL)
    OR (publication_state = 'unpublished' AND published_revision_id IS NULL)
    OR publication_state IN ('suspended', 'archived')
  ),
  CONSTRAINT teacher_profiles_suspension_ck CHECK (
    (suspended_at IS NULL AND suspension_reason IS NULL)
    OR (suspended_at IS NOT NULL AND suspension_reason IS NOT NULL
      AND length(btrim(suspension_reason)) BETWEEN 1 AND 2000
      AND publication_state = 'suspended')
  ),
  CONSTRAINT teacher_profiles_archive_ck CHECK (
    (archived_at IS NULL AND archive_reason IS NULL)
    OR (archived_at IS NOT NULL AND archive_reason IS NOT NULL
      AND length(btrim(archive_reason)) BETWEEN 1 AND 2000
      AND publication_state = 'archived')
  ),
  CONSTRAINT teacher_profiles_suspension_archive_exclusive_ck CHECK (
    NOT (suspended_at IS NOT NULL AND archived_at IS NOT NULL)
  ),
  CONSTRAINT teacher_profiles_state_reason_consistency_ck CHECK (
    (publication_state = 'suspended' AND suspended_at IS NOT NULL AND archived_at IS NULL)
    OR (publication_state = 'archived' AND archived_at IS NOT NULL AND suspended_at IS NULL)
    OR (publication_state IN ('unpublished', 'published')
      AND suspended_at IS NULL AND archived_at IS NULL)
  )
);
CREATE INDEX teacher_profiles_campus_publication_idx
  ON campus_private.teacher_profiles (campus_id, publication_state);
CREATE INDEX teacher_profiles_published_order_idx
  ON campus_private.teacher_profiles (campus_id, updated_at DESC)
  WHERE publication_state = 'published';

-- Append-only profile state history. RLS is enabled in the lockdown migration;
-- later policy work must allow only authorized insertion and no update/delete.
CREATE TABLE campus_private.teacher_profile_state_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('suspended', 'reinstated', 'archived')),
  reason text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL UNIQUE,
  CONSTRAINT teacher_profile_state_event_reason_ck CHECK (
    (action IN ('suspended', 'archived') AND reason IS NOT NULL
      AND length(btrim(reason)) BETWEEN 1 AND 2000)
    OR (action = 'reinstated' AND reason IS NOT NULL
      AND length(btrim(reason)) BETWEEN 1 AND 2000)
  ),
  CONSTRAINT teacher_profile_state_event_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles(id, campus_id) ON DELETE RESTRICT
);
CREATE INDEX teacher_profile_state_event_history_idx
  ON campus_private.teacher_profile_state_events (profile_id, occurred_at DESC);
CREATE INDEX teacher_profile_state_event_actor_idx
  ON campus_private.teacher_profile_state_events (actor_user_id, occurred_at DESC);

CREATE TABLE campus_private.teacher_profile_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  revision_no integer NOT NULL CHECK (revision_no > 0),
  submitted_by uuid,
  submitted_at timestamptz,
  revision_kind text NOT NULL CHECK (revision_kind IN (
    'registration_initial', 'direct_publication',
    'sensitive_change_request', 'sensitive_merge_publication'
  )),
  review_status text NOT NULL
    CHECK (review_status IN (
      'draft', 'pending_review', 'changes_requested', 'rejected', 'approved', 'not_required'
    )),
  base_published_revision_id uuid,
  changed_sensitive_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
  supersedes_revision_id uuid,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 200),
  educational_qualifications text,
  biography text,
  employment_information text,
  teaching_interests text,
  profile_photo_object_key text,
  office_room_id uuid,
  department_id uuid,
  designation_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_profile_revisions_profile_revision_uq UNIQUE (profile_id, revision_no),
  CONSTRAINT teacher_profile_revisions_profile_id_uq UNIQUE (profile_id, id),
  CONSTRAINT teacher_profile_revisions_id_campus_uq UNIQUE (id, campus_id),
  CONSTRAINT teacher_profile_revisions_kind_status_ck CHECK (
    (revision_kind = 'registration_initial' AND review_status = 'approved')
    OR (revision_kind = 'direct_publication' AND review_status = 'not_required')
    OR (revision_kind = 'sensitive_merge_publication' AND review_status = 'approved')
    OR (revision_kind = 'sensitive_change_request'
      AND review_status IN ('draft', 'pending_review', 'changes_requested', 'rejected', 'approved'))
  ),
  CONSTRAINT teacher_profile_revisions_initial_required_ck CHECK (
    revision_kind <> 'registration_initial'
    OR (educational_qualifications IS NOT NULL
      AND length(btrim(educational_qualifications)) BETWEEN 1 AND 10000)
  ),
  CONSTRAINT teacher_profile_revisions_submit_state_ck CHECK (
    (revision_kind = 'sensitive_change_request' AND review_status = 'draft'
      AND submitted_by IS NULL AND submitted_at IS NULL)
    OR (revision_kind = 'sensitive_change_request' AND review_status <> 'draft'
      AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL)
    OR (revision_kind <> 'sensitive_change_request'
      AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL)
  ),
  CONSTRAINT teacher_profile_revisions_changed_fields_ck CHECK (
    changed_sensitive_fields <@ ARRAY['full_name', 'educational_qualifications']::text[]
    AND ((revision_kind = 'sensitive_change_request' AND cardinality(changed_sensitive_fields) > 0)
      OR (revision_kind = 'sensitive_merge_publication' AND cardinality(changed_sensitive_fields) > 0)
      OR (revision_kind IN ('registration_initial', 'direct_publication')
        AND cardinality(changed_sensitive_fields) = 0))
  ),
  CONSTRAINT teacher_profile_revisions_base_version_ck CHECK (
    (revision_kind = 'registration_initial' AND base_published_revision_id IS NULL)
    OR (revision_kind <> 'registration_initial' AND base_published_revision_id IS NOT NULL)
  ),
  CONSTRAINT teacher_profile_revisions_submitted_owner_fk
    FOREIGN KEY (profile_id, submitted_by)
    REFERENCES campus_private.teacher_profiles (id, user_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_supersedes_fk
    FOREIGN KEY (profile_id, supersedes_revision_id)
    REFERENCES campus_private.teacher_profile_revisions (profile_id, id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_base_version_fk
    FOREIGN KEY (profile_id, base_published_revision_id)
    REFERENCES campus_private.teacher_profile_revisions (profile_id, id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_department_campus_fk
    FOREIGN KEY (department_id, campus_id)
    REFERENCES campus_private.departments (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_designation_campus_fk
    FOREIGN KEY (designation_id, campus_id)
    REFERENCES campus_private.designations (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_room_campus_fk
    FOREIGN KEY (office_room_id, campus_id)
    REFERENCES campus_private.rooms (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_profile_revisions_name_length_ck CHECK (length(full_name) <= 200),
  CONSTRAINT teacher_profile_revisions_qualifications_length_ck CHECK (
    educational_qualifications IS NULL OR length(educational_qualifications) <= 10000
  ),
  CONSTRAINT teacher_profile_revisions_biography_length_ck CHECK (
    biography IS NULL OR length(biography) <= 10000
  ),
  CONSTRAINT teacher_profile_revisions_photo_key_ck CHECK (
    profile_photo_object_key IS NULL OR length(btrim(profile_photo_object_key)) BETWEEN 1 AND 1000
  )
);
CREATE UNIQUE INDEX teacher_profile_one_active_revision_uq
  ON campus_private.teacher_profile_revisions (profile_id)
  WHERE revision_kind = 'sensitive_change_request'
    AND review_status IN ('draft', 'pending_review');
CREATE INDEX teacher_profile_pending_review_idx
  ON campus_private.teacher_profile_revisions (submitted_at, profile_id)
  WHERE revision_kind = 'sensitive_change_request' AND review_status = 'pending_review';
CREATE INDEX teacher_profile_revision_history_idx
  ON campus_private.teacher_profile_revisions (profile_id, created_at DESC);

ALTER TABLE campus_private.teacher_profiles
  ADD CONSTRAINT teacher_profiles_published_revision_fk
  FOREIGN KEY (id, published_revision_id)
  REFERENCES campus_private.teacher_profile_revisions (profile_id, id)
  ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE campus_private.teacher_registration_review_events
  ADD CONSTRAINT teacher_registration_result_profile_owner_campus_fk
  FOREIGN KEY (resulting_profile_id, applicant_user_id, campus_id)
  REFERENCES campus_private.teacher_profiles (id, user_id, campus_id) ON DELETE RESTRICT;

ALTER TABLE campus_private.teacher_registration_review_events
  ADD CONSTRAINT teacher_registration_result_same_profile_fk
  FOREIGN KEY (resulting_profile_id, resulting_revision_id)
  REFERENCES campus_private.teacher_profile_revisions (profile_id, id) ON DELETE RESTRICT;

CREATE TABLE campus_private.teacher_revision_subjects (
  revision_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (revision_id, subject_id),
  CONSTRAINT teacher_revision_subjects_revision_campus_fk
    FOREIGN KEY (revision_id, campus_id)
    REFERENCES campus_private.teacher_profile_revisions (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_revision_subjects_subject_campus_fk
    FOREIGN KEY (subject_id, campus_id)
    REFERENCES campus_private.subjects (id, campus_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX teacher_revision_one_primary_subject_uq
  ON campus_private.teacher_revision_subjects (revision_id) WHERE is_primary;
CREATE INDEX teacher_revision_subject_reverse_idx
  ON campus_private.teacher_revision_subjects (subject_id, revision_id);

CREATE TABLE campus_private.profile_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  reviewer_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  profile_owner_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected', 'changes_requested')),
  teacher_message text,
  internal_notes text,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  correlation_id uuid NOT NULL UNIQUE,
  CONSTRAINT profile_review_one_decision_uq UNIQUE (revision_id),
  CONSTRAINT profile_review_revision_fk
    FOREIGN KEY (profile_id, revision_id)
    REFERENCES campus_private.teacher_profile_revisions (profile_id, id) ON DELETE RESTRICT,
  CONSTRAINT profile_review_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT profile_review_revision_campus_fk
    FOREIGN KEY (revision_id, campus_id)
    REFERENCES campus_private.teacher_profile_revisions (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT profile_review_owner_fk
    FOREIGN KEY (profile_id, profile_owner_user_id)
    REFERENCES campus_private.teacher_profiles (id, user_id) ON DELETE RESTRICT,
  CONSTRAINT profile_review_no_self_approval_ck
    CHECK (reviewer_user_id <> profile_owner_user_id),
  CONSTRAINT profile_review_teacher_message_ck CHECK (
    (decision IN ('rejected', 'changes_requested') AND teacher_message IS NOT NULL
      AND length(btrim(teacher_message)) BETWEEN 1 AND 2000)
    OR (decision = 'approved' AND (teacher_message IS NULL
      OR length(btrim(teacher_message)) BETWEEN 1 AND 2000))
  ),
  CONSTRAINT profile_review_internal_notes_ck CHECK (
    internal_notes IS NULL OR length(btrim(internal_notes)) BETWEEN 1 AND 4000
  )
);
CREATE INDEX profile_review_profile_time_idx
  ON campus_private.profile_review_events (profile_id, reviewed_at DESC);
CREATE INDEX profile_review_actor_time_idx
  ON campus_private.profile_review_events (reviewer_user_id, reviewed_at DESC);
CREATE INDEX profile_review_campus_time_idx
  ON campus_private.profile_review_events (campus_id, reviewed_at DESC);

-- Kept separate from revisions so contact fields cannot accidentally enter a
-- public revision projection. contact_email is not copied from auth.users.email.
CREATE TABLE campus_private.teacher_private_contacts (
  profile_id uuid PRIMARY KEY,
  campus_id uuid NOT NULL,
  contact_email text,
  contact_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_private_contacts_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_private_contacts_email_length_ck CHECK (
    contact_email IS NULL OR length(btrim(contact_email)) BETWEEN 3 AND 320
  ),
  CONSTRAINT teacher_private_contacts_phone_length_ck CHECK (
    contact_phone IS NULL OR length(btrim(contact_phone)) BETWEEN 3 AND 50
  )
);

CREATE TABLE campus_private.admin_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES campus_private.app_users(id) ON DELETE SET NULL,
  campus_id uuid REFERENCES campus_private.campuses(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN (
    'campus_admin_bootstrapped', 'role_assigned', 'role_revoked',
    'teacher_registration_approved', 'teacher_registration_rejected',
    'profile_review_approved', 'profile_review_rejected', 'profile_review_changes_requested',
    'profile_suspended', 'profile_reinstated', 'profile_archived',
    'account_deactivated', 'taxonomy_changed'
  )),
  entity_type text NOT NULL CHECK (entity_type IN (
    'campus', 'user_role_assignment', 'teacher_registration_application',
    'teacher_profile', 'teacher_profile_revision', 'account', 'taxonomy'
  )),
  entity_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL,
  before_data jsonb CHECK (before_data IS NULL OR jsonb_typeof(before_data) = 'object'),
  after_data jsonb CHECK (after_data IS NULL OR jsonb_typeof(after_data) = 'object'),
  reason text CHECK (reason IS NULL OR length(btrim(reason)) <= 4000)
);
CREATE INDEX admin_audit_occurred_idx
  ON campus_private.admin_audit_events (occurred_at DESC);
CREATE INDEX admin_audit_actor_time_idx
  ON campus_private.admin_audit_events (actor_user_id, occurred_at DESC);
CREATE INDEX admin_audit_entity_time_idx
  ON campus_private.admin_audit_events (entity_type, entity_id, occurred_at DESC);
CREATE INDEX admin_audit_campus_time_idx
  ON campus_private.admin_audit_events (campus_id, occurred_at DESC);

-- These triggers enforce row-history invariants only. They do not establish
-- the identity or authority of the SQL caller. Runtime grants and policies
-- remain absent until the approved identity boundary is reviewed.
CREATE FUNCTION campus_private.reject_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'append-only history cannot be updated or deleted'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER admin_role_authorization_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.admin_role_authorization_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();
CREATE TRIGGER teacher_registration_review_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.teacher_registration_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();
CREATE TRIGGER teacher_profile_state_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.teacher_profile_state_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();
CREATE TRIGGER profile_review_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.profile_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();
CREATE TRIGGER admin_audit_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.admin_audit_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();

-- These checks validate the referenced actor's campus-admin record; because
-- they accept row values, they are not a substitute for trusted caller
-- identity. The lockdown migration grants no direct inserts to runtime roles.
CREATE FUNCTION campus_private.validate_review_actor_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_actor_id uuid;
  v_owner_id uuid;
  v_campus_id uuid;
  v_authorized boolean;
BEGIN
  IF TG_TABLE_NAME = 'teacher_registration_review_events' THEN
    v_actor_id := NEW.administrator_user_id;
    v_owner_id := NEW.applicant_user_id;
    v_campus_id := NEW.campus_id;
    IF NOT EXISTS (
      SELECT 1 FROM campus_private.teacher_registration_applications AS a
       WHERE a.id = NEW.application_id AND a.user_id = NEW.applicant_user_id
         AND a.campus_id = NEW.campus_id AND a.status = 'pending_approval'
         AND a.email_verified_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'registration review requires a verified pending application'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    v_actor_id := NEW.reviewer_user_id;
    v_owner_id := NEW.profile_owner_user_id;
    v_campus_id := NEW.campus_id;
    IF NOT EXISTS (
      SELECT 1 FROM campus_private.teacher_profile_revisions AS r
        JOIN campus_private.teacher_profiles AS p ON p.id = r.profile_id
       WHERE r.id = NEW.revision_id AND r.profile_id = NEW.profile_id
         AND r.campus_id = NEW.campus_id AND r.revision_kind = 'sensitive_change_request'
         AND r.review_status = 'pending_review' AND p.user_id = NEW.profile_owner_user_id
         AND p.campus_id = NEW.campus_id
    ) THEN
      RAISE EXCEPTION 'review event must target an owned pending sensitive revision'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  IF v_actor_id = v_owner_id THEN
    RAISE EXCEPTION 'teachers cannot review their own applications or revisions'
      USING ERRCODE = '42501';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM campus_private.user_role_assignments AS ra
      JOIN campus_private.app_users AS u ON u.id = ra.user_id
      JOIN campus_private.campuses AS c ON c.id = ra.campus_id
     WHERE ra.user_id = v_actor_id AND ra.role_key = 'campus_admin'
       AND ra.campus_id = v_campus_id AND ra.revoked_at IS NULL
       AND u.account_status = 'active' AND c.is_active
  ) INTO v_authorized;
  IF NOT v_authorized THEN
    RAISE EXCEPTION 'review actor must be an active campus administrator for the record campus'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER registration_review_actor_scope
  BEFORE INSERT ON campus_private.teacher_registration_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_review_actor_scope();
CREATE TRIGGER profile_review_actor_scope
  BEFORE INSERT ON campus_private.profile_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_review_actor_scope();

CREATE FUNCTION campus_private.guard_teacher_profile_revision_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.revision_kind = 'sensitive_change_request' AND OLD.review_status = 'draft' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'submitted and published profile revisions cannot be deleted'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.revision_kind <> 'sensitive_change_request' THEN
    RAISE EXCEPTION 'published revision content is immutable'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.review_status = 'draft' THEN
    IF NEW.revision_kind <> OLD.revision_kind
       OR NEW.review_status NOT IN ('draft', 'pending_review') THEN
      RAISE EXCEPTION 'a draft can only remain a draft or be submitted'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.review_status = 'pending_review'
     AND NEW.review_status IN ('approved', 'rejected', 'changes_requested')
     AND (to_jsonb(NEW) - 'review_status') IS NOT DISTINCT FROM
         (to_jsonb(OLD) - 'review_status') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'submitted revision content and reviewed history are immutable'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER teacher_profile_revision_immutability
  BEFORE UPDATE OR DELETE ON campus_private.teacher_profile_revisions
  FOR EACH ROW EXECUTE FUNCTION campus_private.guard_teacher_profile_revision_mutation();

CREATE FUNCTION campus_private.guard_teacher_revision_subject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_revision_id uuid;
  v_review_status text;
BEGIN
  v_revision_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
  SELECT r.review_status INTO v_review_status
    FROM campus_private.teacher_profile_revisions AS r
   WHERE r.id = v_revision_id;
  IF v_review_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'subject links may only change while the parent revision is a draft'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_revision_subject_draft_only
  BEFORE INSERT OR UPDATE OR DELETE ON campus_private.teacher_revision_subjects
  FOR EACH ROW EXECUTE FUNCTION campus_private.guard_teacher_revision_subject_mutation();

CREATE FUNCTION campus_private.guard_teacher_profile_state_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_revision campus_private.teacher_profile_revisions%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.publication_state <> 'unpublished' THEN
    RAISE EXCEPTION 'teacher profiles must begin unpublished'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.publication_state = 'archived'
       AND (NEW.publication_state <> 'archived'
         OR NEW.published_revision_id IS DISTINCT FROM OLD.published_revision_id) THEN
      RAISE EXCEPTION 'archived profiles are terminal'
        USING ERRCODE = '23514';
    END IF;
    IF OLD.publication_state IS DISTINCT FROM NEW.publication_state AND NOT (
      (OLD.publication_state = 'unpublished' AND NEW.publication_state = 'published')
      OR (OLD.publication_state = 'published' AND NEW.publication_state IN ('suspended', 'archived'))
      OR (OLD.publication_state = 'suspended' AND NEW.publication_state IN ('published', 'archived'))
      OR (OLD.publication_state = 'unpublished' AND NEW.publication_state = 'archived')
    ) THEN
      RAISE EXCEPTION 'invalid teacher profile publication transition'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.publication_state IN ('published', 'suspended') THEN
    SELECT * INTO v_revision
      FROM campus_private.teacher_profile_revisions AS r
     WHERE r.profile_id = NEW.id AND r.id = NEW.published_revision_id;
    IF NOT FOUND OR v_revision.review_status NOT IN ('approved', 'not_required')
       OR v_revision.educational_qualifications IS NULL
       OR length(btrim(v_revision.educational_qualifications)) = 0 THEN
      RAISE EXCEPTION 'publication requires a current approved revision with qualifications'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_profile_state_transition_guard
  BEFORE INSERT OR UPDATE ON campus_private.teacher_profiles
  FOR EACH ROW EXECUTE FUNCTION campus_private.guard_teacher_profile_state_transition();

CREATE FUNCTION campus_private.require_profile_review_event_for_decision()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.review_status = 'pending_review'
     AND NEW.review_status IN ('approved', 'rejected', 'changes_requested')
     AND NOT EXISTS (
       SELECT 1 FROM campus_private.profile_review_events AS e
        WHERE e.revision_id = NEW.id AND e.profile_id = NEW.profile_id
          AND e.campus_id = NEW.campus_id AND e.decision = NEW.review_status
          AND e.correlation_id IS NOT NULL
          AND e.reviewed_at >= transaction_timestamp()
     ) THEN
    RAISE EXCEPTION 'revision decision and review event must commit together'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER profile_review_event_required
  AFTER UPDATE ON campus_private.teacher_profile_revisions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_profile_review_event_for_decision();

CREATE FUNCTION campus_private.validate_registration_review_authority()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_application campus_private.teacher_registration_applications%ROWTYPE;
  v_authorized boolean;
BEGIN
  SELECT * INTO v_application
    FROM campus_private.teacher_registration_applications AS a
   WHERE a.id = NEW.application_id AND a.user_id = NEW.applicant_user_id
     AND a.campus_id = NEW.campus_id
   FOR UPDATE;
  IF NOT FOUND OR v_application.status <> 'pending_approval'
     OR v_application.email_verified_at IS NULL THEN
    RAISE EXCEPTION 'review requires a verified pending registration application'
      USING ERRCODE = '23514';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM campus_private.user_role_assignments AS ra
      JOIN campus_private.app_users AS u ON u.id = ra.user_id
      JOIN campus_private.campuses AS c ON c.id = ra.campus_id
     WHERE ra.user_id = NEW.administrator_user_id AND ra.role_key = 'campus_admin'
       AND ra.campus_id = NEW.campus_id AND ra.revoked_at IS NULL
       AND u.account_status = 'active' AND c.is_active
  ) INTO v_authorized;
  IF NOT v_authorized THEN
    RAISE EXCEPTION 'review actor must hold active campus-admin authority for this campus'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.decision = 'approved' AND NOT EXISTS (
    SELECT 1
      FROM campus_private.teacher_profiles AS p
      JOIN campus_private.teacher_profile_revisions AS r
        ON r.profile_id = p.id AND r.id = NEW.resulting_revision_id
     WHERE p.id = NEW.resulting_profile_id AND p.user_id = NEW.applicant_user_id
       AND p.campus_id = NEW.campus_id AND p.registration_application_id = NEW.application_id
       AND r.revision_kind = 'registration_initial' AND r.review_status = 'approved'
       AND r.full_name = v_application.initial_full_name
       AND r.educational_qualifications = v_application.initial_educational_qualifications
  ) THEN
    RAISE EXCEPTION 'approval must link the applicant to the matching qualified initial profile revision'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_registration_review_scope
  BEFORE INSERT ON campus_private.teacher_registration_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_registration_review_authority();

CREATE FUNCTION campus_private.require_registration_decision_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_expected_status text;
  v_expected_audit text;
BEGIN
  v_expected_status := CASE NEW.decision WHEN 'approved' THEN 'approved' ELSE 'rejected' END;
  v_expected_audit := CASE NEW.decision
    WHEN 'approved' THEN 'teacher_registration_approved'
    ELSE 'teacher_registration_rejected' END;
  IF NOT EXISTS (
    SELECT 1 FROM campus_private.teacher_registration_applications AS a
     WHERE a.id = NEW.application_id AND a.user_id = NEW.applicant_user_id
       AND a.campus_id = NEW.campus_id AND a.status = v_expected_status
  ) OR NOT EXISTS (
    SELECT 1 FROM campus_private.admin_audit_events AS a
     WHERE a.request_id = NEW.request_id AND a.actor_user_id = NEW.administrator_user_id
       AND a.campus_id = NEW.campus_id AND a.action = v_expected_audit
       AND a.entity_type = 'teacher_registration_application'
       AND a.entity_id = NEW.application_id
  ) THEN
    RAISE EXCEPTION 'registration decision, application state, and audit must commit together'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.decision = 'approved' AND NOT EXISTS (
    SELECT 1 FROM campus_private.teacher_profiles AS p
     WHERE p.id = NEW.resulting_profile_id AND p.user_id = NEW.applicant_user_id
       AND p.campus_id = NEW.campus_id AND p.publication_state = 'published'
       AND p.published_revision_id = NEW.resulting_revision_id
  ) THEN
    RAISE EXCEPTION 'approved registration, initial publication, and audit must commit together'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER teacher_registration_decision_audit_required
  AFTER INSERT ON campus_private.teacher_registration_review_events
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_registration_decision_audit();

CREATE FUNCTION campus_private.validate_profile_review_authority()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_authorized boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM campus_private.teacher_profile_revisions AS r
      JOIN campus_private.teacher_profiles AS p ON p.id = r.profile_id
     WHERE r.id = NEW.revision_id AND r.profile_id = NEW.profile_id
       AND r.campus_id = NEW.campus_id AND r.revision_kind = 'sensitive_change_request'
       AND r.review_status = 'pending_review'
       AND p.user_id = NEW.profile_owner_user_id AND p.campus_id = NEW.campus_id
       AND p.user_id <> NEW.reviewer_user_id
  ) THEN
    RAISE EXCEPTION 'review event must decide a pending sensitive revision owned by another user'
      USING ERRCODE = '23514';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM campus_private.user_role_assignments AS ra
      JOIN campus_private.app_users AS u ON u.id = ra.user_id
      JOIN campus_private.campuses AS c ON c.id = ra.campus_id
     WHERE ra.user_id = NEW.reviewer_user_id AND ra.role_key = 'campus_admin'
       AND ra.campus_id = NEW.campus_id AND ra.revoked_at IS NULL
       AND u.account_status = 'active' AND c.is_active
  ) INTO v_authorized;
  IF NOT v_authorized THEN
    RAISE EXCEPTION 'review actor must hold active campus-admin authority for this campus'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profile_review_scope
  BEFORE INSERT ON campus_private.profile_review_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_profile_review_authority();

CREATE FUNCTION campus_private.require_profile_review_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_expected_audit text;
BEGIN
  v_expected_audit := CASE NEW.decision
    WHEN 'approved' THEN 'profile_review_approved'
    WHEN 'rejected' THEN 'profile_review_rejected'
    ELSE 'profile_review_changes_requested' END;
  IF NOT EXISTS (
    SELECT 1 FROM campus_private.teacher_profile_revisions AS r
     WHERE r.id = NEW.revision_id AND r.profile_id = NEW.profile_id
       AND r.review_status = NEW.decision
  ) OR NOT EXISTS (
    SELECT 1 FROM campus_private.admin_audit_events AS a
     WHERE a.request_id = NEW.correlation_id AND a.actor_user_id = NEW.reviewer_user_id
       AND a.campus_id = NEW.campus_id AND a.action = v_expected_audit
       AND a.entity_type = 'teacher_profile_revision' AND a.entity_id = NEW.revision_id
  ) THEN
    RAISE EXCEPTION 'profile review, revision state, and audit must commit together'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER profile_review_audit_required
  AFTER INSERT ON campus_private.profile_review_events
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_profile_review_audit();

CREATE FUNCTION campus_private.require_profile_state_event_and_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_state_action text;
  v_audit_action text;
BEGIN
  IF OLD.publication_state IS NOT DISTINCT FROM NEW.publication_state
     OR (OLD.publication_state = 'unpublished' AND NEW.publication_state = 'published') THEN
    RETURN NULL;
  END IF;
  v_state_action := CASE NEW.publication_state
    WHEN 'suspended' THEN 'suspended'
    WHEN 'published' THEN 'reinstated'
    WHEN 'archived' THEN 'archived'
    ELSE NULL END;
  v_audit_action := CASE NEW.publication_state
    WHEN 'suspended' THEN 'profile_suspended'
    WHEN 'published' THEN 'profile_reinstated'
    WHEN 'archived' THEN 'profile_archived'
    ELSE NULL END;
  IF v_state_action IS NULL OR NOT EXISTS (
    SELECT 1 FROM campus_private.teacher_profile_state_events AS e
     WHERE e.profile_id = NEW.id AND e.campus_id = NEW.campus_id
       AND e.action = v_state_action AND e.occurred_at >= transaction_timestamp()
       AND e.request_id IS NOT NULL AND e.reason IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM campus_private.admin_audit_events AS a
          WHERE a.request_id = e.request_id AND a.actor_user_id = e.actor_user_id
            AND a.campus_id = e.campus_id AND a.action = v_audit_action
            AND a.entity_type = 'teacher_profile' AND a.entity_id = NEW.id
            AND a.reason = e.reason AND a.occurred_at >= transaction_timestamp()
       )
  ) THEN
    RAISE EXCEPTION 'profile state, reason-bearing event, and audit must commit together'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER teacher_profile_state_event_audit_required
  AFTER UPDATE ON campus_private.teacher_profiles
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_profile_state_event_and_audit();

CREATE FUNCTION campus_private.require_admin_role_event_and_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_assignment_id uuid;
  v_audit_action text;
  v_event_id uuid;
BEGIN
  IF NEW.action IN ('initial_bootstrap', 'appoint_campus_admin') THEN
    SELECT ra.id INTO v_assignment_id
      FROM campus_private.user_role_assignments AS ra
     WHERE ra.grant_authorization_event_id = NEW.id
       AND ra.user_id = NEW.target_user_id AND ra.campus_id = NEW.campus_id
       AND ra.role_key = NEW.role_key AND ra.revoked_at IS NULL;
    v_audit_action := CASE NEW.action
      WHEN 'initial_bootstrap' THEN 'campus_admin_bootstrapped'
      ELSE 'role_assigned' END;
  ELSE
    SELECT ra.id INTO v_assignment_id
      FROM campus_private.user_role_assignments AS ra
     WHERE ra.revocation_authorization_event_id = NEW.id
       AND ra.user_id = NEW.target_user_id AND ra.campus_id = NEW.campus_id
       AND ra.role_key = NEW.role_key AND ra.revoked_at IS NOT NULL;
    v_audit_action := 'role_revoked';
  END IF;
  IF v_assignment_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM campus_private.admin_audit_events AS a
     WHERE a.request_id = NEW.request_id AND a.campus_id = NEW.campus_id
       AND a.action = v_audit_action AND a.entity_type = 'user_role_assignment'
       AND a.entity_id = v_assignment_id
  ) THEN
    RAISE EXCEPTION 'administrator role change, authorization event, and audit must commit together'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER admin_role_change_audit_required
  AFTER INSERT ON campus_private.admin_role_authorization_events
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_admin_role_event_and_audit();

CREATE FUNCTION campus_private.prevent_last_campus_admin_revocation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.role_key = 'campus_admin' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM campus_private.user_role_assignments AS other
        WHERE other.campus_id = OLD.campus_id AND other.role_key = 'campus_admin'
          AND other.revoked_at IS NULL AND other.id <> OLD.id
     ) THEN
    RAISE EXCEPTION 'the last active campus administrator cannot be revoked'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER campus_admin_last_assignment_required
  AFTER UPDATE ON campus_private.user_role_assignments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.prevent_last_campus_admin_revocation();

-- Optional feature tables (favorites, feedback, notifications, analytics) and
-- deferred AI tables are intentionally absent from the initial launch schema.
