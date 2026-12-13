-- CampusConnect Phase 5.5 — Least-privilege RLS policies, runtime grants, and
-- identity-boundary helpers.
-- Additive migration on top of the Phase 5.4 fail-closed baseline.
-- Zero grants to PUBLIC, anon, authenticated, or service_role.

-- ============================================================================
-- 1. Identity & Authorization Helper Functions (campus_private only)
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.current_actor_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_uid uuid;
  v_claims text;
  v_sub text;
BEGIN
  -- Prefer Supabase auth.uid() when available in transaction-local context.
  BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
      RETURN v_uid;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  IF v_claims IS NULL THEN
    RETURN NULL;
  END IF;

  BEGIN
    v_sub := v_claims::jsonb ->> 'sub';
    IF v_sub IS NULL OR btrim(v_sub) = '' THEN
      RETURN NULL;
    END IF;
    RETURN v_sub::uuid;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION campus_private.is_active_app_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT p_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM campus_private.app_users AS u
        WHERE u.id = p_user_id
          AND u.account_status = 'active'
     );
$$;

CREATE OR REPLACE FUNCTION campus_private.is_active_campus_admin(p_campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT campus_private.current_actor_id() IS NOT NULL
     AND p_campus_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM campus_private.user_role_assignments AS ra
         JOIN campus_private.app_users AS u ON u.id = ra.user_id
         JOIN campus_private.campuses AS c ON c.id = ra.campus_id
        WHERE ra.user_id = campus_private.current_actor_id()
          AND ra.campus_id = p_campus_id
          AND ra.role_key = 'campus_admin'
          AND ra.revoked_at IS NULL
          AND u.account_status = 'active'
          AND c.is_active
     );
$$;

CREATE OR REPLACE FUNCTION campus_private.is_active_teacher(p_campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT campus_private.current_actor_id() IS NOT NULL
     AND p_campus_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM campus_private.user_role_assignments AS ra
         JOIN campus_private.app_users AS u ON u.id = ra.user_id
         JOIN campus_private.campuses AS c ON c.id = ra.campus_id
        WHERE ra.user_id = campus_private.current_actor_id()
          AND ra.campus_id = p_campus_id
          AND ra.role_key = 'teacher'
          AND ra.revoked_at IS NULL
          AND u.account_status = 'active'
          AND c.is_active
     );
$$;

CREATE OR REPLACE FUNCTION campus_private.owns_teacher_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT campus_private.current_actor_id() IS NOT NULL
     AND p_profile_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM campus_private.teacher_profiles AS p
         JOIN campus_private.app_users AS u ON u.id = p.user_id
        WHERE p.id = p_profile_id
          AND p.user_id = campus_private.current_actor_id()
          AND u.account_status = 'active'
     );
$$;

CREATE OR REPLACE FUNCTION campus_private.profile_campus_id(p_profile_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT p.campus_id
    FROM campus_private.teacher_profiles AS p
   WHERE p.id = p_profile_id;
$$;

REVOKE ALL ON FUNCTION campus_private.current_actor_id()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION campus_private.is_active_app_user(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION campus_private.is_active_campus_admin(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION campus_private.is_active_teacher(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION campus_private.owns_teacher_profile(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION campus_private.profile_campus_id(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION campus_private.current_actor_id() TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.is_active_app_user(uuid) TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.is_active_campus_admin(uuid) TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.is_active_teacher(uuid) TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.owns_teacher_profile(uuid) TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.profile_campus_id(uuid) TO campusconnect_runtime;

-- ============================================================================
-- 2. Schema & Table Grants (Least Privilege for campusconnect_runtime)
--    campusconnect_directory_reader gets NO direct table grants; it only
--    reads explicit allowlisted views created in the next migration.
-- ============================================================================

GRANT USAGE ON SCHEMA campus_private TO campusconnect_runtime, campusconnect_directory_reader;

GRANT SELECT ON campus_private.campuses TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.app_users TO campusconnect_runtime;
GRANT SELECT ON campus_private.app_roles TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.user_role_assignments TO campusconnect_runtime;
-- admin_role_authorization_events remains inaccessible to runtime roles.

GRANT SELECT, INSERT, UPDATE ON campus_private.departments TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.designations TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.subjects TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.buildings TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.rooms TO campusconnect_runtime;

GRANT SELECT, INSERT, UPDATE ON campus_private.teacher_registration_applications TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.teacher_registration_review_events TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.teacher_profiles TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.teacher_profile_state_events TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON campus_private.teacher_profile_revisions TO campusconnect_runtime;
GRANT SELECT, INSERT, DELETE ON campus_private.teacher_revision_subjects TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.profile_review_events TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.teacher_private_contacts TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.admin_audit_events TO campusconnect_runtime;

-- ============================================================================
-- 3. RLS Policies (Scoped strictly TO campusconnect_runtime)
-- ============================================================================

-- campuses: active campuses visible to runtime actors; inactive only to campus_admin
CREATE POLICY campuses_select_runtime
  ON campus_private.campuses
  FOR SELECT
  TO campusconnect_runtime
  USING (
    is_active
    OR campus_private.is_active_campus_admin(id)
  );

-- app_users: self-provisioning, self-read, self-update; campus_admin can read campus users
CREATE POLICY app_users_select_self_or_admin
  ON campus_private.app_users
  FOR SELECT
  TO campusconnect_runtime
  USING (
    id = campus_private.current_actor_id()
    OR EXISTS (
      SELECT 1
        FROM campus_private.teacher_registration_applications AS a
       WHERE a.user_id = app_users.id
         AND campus_private.is_active_campus_admin(a.campus_id)
    )
    OR EXISTS (
      SELECT 1
        FROM campus_private.user_role_assignments AS ra
       WHERE ra.user_id = app_users.id
         AND campus_private.is_active_campus_admin(ra.campus_id)
    )
  );

CREATE POLICY app_users_insert_self
  ON campus_private.app_users
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    id = campus_private.current_actor_id()
    AND account_status = 'active'
  );

CREATE POLICY app_users_update_self
  ON campus_private.app_users
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    id = campus_private.current_actor_id()
    AND account_status = 'active'
  )
  WITH CHECK (
    id = campus_private.current_actor_id()
    AND account_status IN ('active', 'closed')
  );

-- app_roles: catalog lookup
CREATE POLICY app_roles_select_runtime
  ON campus_private.app_roles
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.current_actor_id() IS NOT NULL);

-- user_role_assignments: read own or campus roles; admin may only grant/revoke teacher role
CREATE POLICY user_role_assignments_select_self_or_admin
  ON campus_private.user_role_assignments
  FOR SELECT
  TO campusconnect_runtime
  USING (
    user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY user_role_assignments_insert_teacher_by_admin
  ON campus_private.user_role_assignments
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    role_key = 'teacher'
    AND assigned_by = campus_private.current_actor_id()
    AND assigned_by <> user_id
    AND campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY user_role_assignments_revoke_teacher_by_admin
  ON campus_private.user_role_assignments
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    role_key = 'teacher'
    AND revoked_at IS NULL
    AND campus_private.is_active_campus_admin(campus_id)
  )
  WITH CHECK (
    role_key = 'teacher'
    AND revoked_at IS NOT NULL
    AND revoked_by = campus_private.current_actor_id()
    AND revoked_by <> user_id
    AND campus_private.is_active_campus_admin(campus_id)
  );

-- departments, designations, subjects: active readable by authenticated runtime; admin writes
CREATE POLICY departments_select_runtime
  ON campus_private.departments
  FOR SELECT
  TO campusconnect_runtime
  USING (
    (is_active AND campus_private.is_active_app_user(campus_private.current_actor_id()))
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY departments_insert_admin
  ON campus_private.departments
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY departments_update_admin
  ON campus_private.departments
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY designations_select_runtime
  ON campus_private.designations
  FOR SELECT
  TO campusconnect_runtime
  USING (
    (is_active AND campus_private.is_active_app_user(campus_private.current_actor_id()))
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY designations_insert_admin
  ON campus_private.designations
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY designations_update_admin
  ON campus_private.designations
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY subjects_select_runtime
  ON campus_private.subjects
  FOR SELECT
  TO campusconnect_runtime
  USING (
    (is_active AND campus_private.is_active_app_user(campus_private.current_actor_id()))
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY subjects_insert_admin
  ON campus_private.subjects
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY subjects_update_admin
  ON campus_private.subjects
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

-- buildings & rooms: strictly internal; only active teachers & campus admins in campus
CREATE POLICY buildings_select_teacher_or_admin
  ON campus_private.buildings
  FOR SELECT
  TO campusconnect_runtime
  USING (
    (is_active AND campus_private.is_active_teacher(campus_id))
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY buildings_insert_admin
  ON campus_private.buildings
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY buildings_update_admin
  ON campus_private.buildings
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY rooms_select_teacher_or_admin
  ON campus_private.rooms
  FOR SELECT
  TO campusconnect_runtime
  USING (
    (is_active AND campus_private.is_active_teacher(campus_id))
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY rooms_insert_admin
  ON campus_private.rooms
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

CREATE POLICY rooms_update_admin
  ON campus_private.rooms
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

-- teacher_registration_applications
CREATE POLICY registration_apps_select_owner_or_admin
  ON campus_private.teacher_registration_applications
  FOR SELECT
  TO campusconnect_runtime
  USING (
    user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY registration_apps_insert_owner
  ON campus_private.teacher_registration_applications
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    user_id = campus_private.current_actor_id()
    AND campus_private.is_active_app_user(user_id)
    AND status IN ('pending_verification', 'pending_approval')
  );

CREATE POLICY registration_apps_update_owner_or_admin
  ON campus_private.teacher_registration_applications
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    (user_id = campus_private.current_actor_id() AND status = 'pending_verification')
    OR (status = 'pending_approval'
        AND user_id <> campus_private.current_actor_id()
        AND campus_private.is_active_campus_admin(campus_id))
  )
  WITH CHECK (
    (user_id = campus_private.current_actor_id() AND status IN ('pending_verification', 'pending_approval'))
    OR (status IN ('approved', 'rejected')
        AND user_id <> campus_private.current_actor_id()
        AND campus_private.is_active_campus_admin(campus_id))
  );

-- teacher_registration_review_events (append-only)
CREATE POLICY registration_review_events_select_owner_or_admin
  ON campus_private.teacher_registration_review_events
  FOR SELECT
  TO campusconnect_runtime
  USING (
    applicant_user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY registration_review_events_insert_admin
  ON campus_private.teacher_registration_review_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    administrator_user_id = campus_private.current_actor_id()
    AND applicant_user_id <> campus_private.current_actor_id()
    AND campus_private.is_active_campus_admin(campus_id)
  );

-- teacher_profiles
CREATE POLICY teacher_profiles_select_owner_or_admin
  ON campus_private.teacher_profiles
  FOR SELECT
  TO campusconnect_runtime
  USING (
    user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY teacher_profiles_insert_admin_on_approval
  ON campus_private.teacher_profiles
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    user_id <> campus_private.current_actor_id()
    AND campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY teacher_profiles_update_owner_or_admin
  ON campus_private.teacher_profiles
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    (user_id = campus_private.current_actor_id()
     AND campus_private.is_active_teacher(campus_id)
     AND publication_state IN ('unpublished', 'published'))
    OR campus_private.is_active_campus_admin(campus_id)
  )
  WITH CHECK (
    (user_id = campus_private.current_actor_id()
     AND campus_private.is_active_teacher(campus_id)
     AND publication_state IN ('unpublished', 'published'))
    OR campus_private.is_active_campus_admin(campus_id)
  );

-- teacher_profile_state_events (append-only)
CREATE POLICY profile_state_events_select_owner_or_admin
  ON campus_private.teacher_profile_state_events
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY profile_state_events_insert_admin
  ON campus_private.teacher_profile_state_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    actor_user_id = campus_private.current_actor_id()
    AND campus_private.is_active_campus_admin(campus_id)
  );

-- teacher_profile_revisions
CREATE POLICY profile_revisions_select_owner_or_admin
  ON campus_private.teacher_profile_revisions
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY profile_revisions_insert_owner_or_admin
  ON campus_private.teacher_profile_revisions
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    (campus_private.owns_teacher_profile(profile_id)
     AND campus_private.is_active_teacher(campus_id)
     AND revision_kind IN ('direct_publication', 'sensitive_change_request'))
    OR (campus_private.is_active_campus_admin(campus_id)
        AND NOT campus_private.owns_teacher_profile(profile_id)
        AND revision_kind IN ('registration_initial', 'sensitive_merge_publication'))
  );

CREATE POLICY profile_revisions_update_owner_or_admin
  ON campus_private.teacher_profile_revisions
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    (campus_private.owns_teacher_profile(profile_id)
     AND revision_kind = 'sensitive_change_request'
     AND review_status = 'draft')
    OR (campus_private.is_active_campus_admin(campus_id)
        AND NOT campus_private.owns_teacher_profile(profile_id)
        AND revision_kind = 'sensitive_change_request'
        AND review_status = 'pending_review')
  )
  WITH CHECK (
    (campus_private.owns_teacher_profile(profile_id)
     AND revision_kind = 'sensitive_change_request'
     AND review_status IN ('draft', 'pending_review'))
    OR (campus_private.is_active_campus_admin(campus_id)
        AND NOT campus_private.owns_teacher_profile(profile_id)
        AND revision_kind = 'sensitive_change_request'
        AND review_status IN ('approved', 'rejected', 'changes_requested'))
  );

CREATE POLICY profile_revisions_delete_draft_owner
  ON campus_private.teacher_profile_revisions
  FOR DELETE
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    AND revision_kind = 'sensitive_change_request'
    AND review_status = 'draft'
  );

-- teacher_revision_subjects
CREATE POLICY revision_subjects_select_owner_or_admin
  ON campus_private.teacher_revision_subjects
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(
      (SELECT r.profile_id FROM campus_private.teacher_profile_revisions AS r WHERE r.id = revision_id)
    )
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY revision_subjects_insert_owner_or_admin
  ON campus_private.teacher_revision_subjects
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    campus_private.owns_teacher_profile(
      (SELECT r.profile_id FROM campus_private.teacher_profile_revisions AS r WHERE r.id = revision_id)
    )
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY revision_subjects_delete_owner
  ON campus_private.teacher_revision_subjects
  FOR DELETE
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(
      (SELECT r.profile_id FROM campus_private.teacher_profile_revisions AS r WHERE r.id = revision_id)
    )
  );

-- profile_review_events (append-only)
CREATE POLICY profile_review_events_select_owner_or_admin
  ON campus_private.profile_review_events
  FOR SELECT
  TO campusconnect_runtime
  USING (
    profile_owner_user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY profile_review_events_insert_admin
  ON campus_private.profile_review_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    reviewer_user_id = campus_private.current_actor_id()
    AND profile_owner_user_id <> campus_private.current_actor_id()
    AND campus_private.is_active_campus_admin(campus_id)
  );

-- teacher_private_contacts: strictly owner-only until admin access purposes are approved
CREATE POLICY teacher_private_contacts_select_owner_only
  ON campus_private.teacher_private_contacts
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.owns_teacher_profile(profile_id));

CREATE POLICY teacher_private_contacts_insert_owner_only
  ON campus_private.teacher_private_contacts
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.owns_teacher_profile(profile_id));

CREATE POLICY teacher_private_contacts_update_owner_only
  ON campus_private.teacher_private_contacts
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.owns_teacher_profile(profile_id))
  WITH CHECK (campus_private.owns_teacher_profile(profile_id));

-- admin_audit_events (append-only)
CREATE POLICY admin_audit_events_select_admin
  ON campus_private.admin_audit_events
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_id IS NOT NULL
    AND campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY admin_audit_events_insert_admin
  ON campus_private.admin_audit_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    actor_user_id = campus_private.current_actor_id()
    AND campus_id IS NOT NULL
    AND campus_private.is_active_campus_admin(campus_id)
  );
