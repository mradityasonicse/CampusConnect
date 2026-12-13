-- CampusConnect Phase 5.5 — Sensitive-field merge guards, merged revision lineage,
-- allowlisted public directory & taxonomy views, and owner-only admin bootstrap.
-- Additive migration on top of Phase 5.4 + 20261213000100.

-- ============================================================================
-- 1. Sensitive-Field Diff & Direct Publication Guard
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.guard_revision_sensitive_field_integrity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_base campus_private.teacher_profile_revisions%ROWTYPE;
  v_actual_changed text[] := ARRAY[]::text[];
BEGIN
  IF NEW.revision_kind = 'registration_initial' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_base
    FROM campus_private.teacher_profile_revisions AS r
   WHERE r.profile_id = NEW.profile_id
     AND r.id = NEW.base_published_revision_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'base_published_revision_id must reference a revision of the same profile'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.full_name IS DISTINCT FROM v_base.full_name THEN
    v_actual_changed := array_append(v_actual_changed, 'full_name');
  END IF;
  IF NEW.educational_qualifications IS DISTINCT FROM v_base.educational_qualifications THEN
    v_actual_changed := array_append(v_actual_changed, 'educational_qualifications');
  END IF;

  IF NEW.revision_kind = 'direct_publication' THEN
    IF cardinality(v_actual_changed) > 0 THEN
      RAISE EXCEPTION 'direct_publication cannot alter sensitive fields (full_name, educational_qualifications)'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.revision_kind = 'sensitive_change_request' THEN
    IF cardinality(v_actual_changed) = 0 THEN
      RAISE EXCEPTION 'sensitive_change_request must modify full_name or educational_qualifications'
        USING ERRCODE = '23514';
    END IF;
    IF NOT (NEW.changed_sensitive_fields <@ v_actual_changed
            AND v_actual_changed <@ NEW.changed_sensitive_fields) THEN
      RAISE EXCEPTION 'changed_sensitive_fields must match actual sensitive field changes'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_profile_revision_sensitive_integrity
  BEFORE INSERT OR UPDATE ON campus_private.teacher_profile_revisions
  FOR EACH ROW EXECUTE FUNCTION campus_private.guard_revision_sensitive_field_integrity();

-- Allow subject links to be attached during the creating transaction of a
-- direct_publication or sensitive_merge_publication snapshot, while keeping
-- post-commit snapshots immutable.
CREATE OR REPLACE FUNCTION campus_private.guard_teacher_revision_subject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_revision campus_private.teacher_profile_revisions%ROWTYPE;
  v_revision_id uuid;
BEGIN
  v_revision_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
  SELECT * INTO v_revision
    FROM campus_private.teacher_profile_revisions AS r
   WHERE r.id = v_revision_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'referenced profile revision does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF v_revision.review_status = 'draft' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT'
     AND v_revision.revision_kind IN ('direct_publication', 'sensitive_merge_publication')
     AND v_revision.created_at >= transaction_timestamp() THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'subject links may only change while the parent revision is a draft or during initial publication snapshot creation'
    USING ERRCODE = '55000';
END;
$$;

-- ============================================================================
-- 2. Result Merged Revision Lineage on profile_review_events
-- ============================================================================

ALTER TABLE campus_private.profile_review_events
  ADD COLUMN IF NOT EXISTS resulting_merged_revision_id uuid;

ALTER TABLE campus_private.profile_review_events
  ADD CONSTRAINT profile_review_resulting_merged_revision_fk
  FOREIGN KEY (profile_id, resulting_merged_revision_id)
  REFERENCES campus_private.teacher_profile_revisions (profile_id, id)
  ON DELETE RESTRICT;

ALTER TABLE campus_private.profile_review_events
  ADD CONSTRAINT profile_review_resulting_merged_ck
  CHECK (
    (decision = 'approved' AND resulting_merged_revision_id IS NOT NULL)
    OR (decision <> 'approved' AND resulting_merged_revision_id IS NULL)
  );

CREATE OR REPLACE FUNCTION campus_private.require_profile_review_merged_lineage()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.decision = 'approved' AND NOT EXISTS (
    SELECT 1
      FROM campus_private.teacher_profile_revisions AS r
     WHERE r.profile_id = NEW.profile_id
       AND r.id = NEW.resulting_merged_revision_id
       AND r.revision_kind = 'sensitive_merge_publication'
       AND r.review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'approved profile review must reference a sensitive_merge_publication revision'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER profile_review_merged_lineage_required
  AFTER INSERT ON campus_private.profile_review_events
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION campus_private.require_profile_review_merged_lineage();

-- ============================================================================
-- 3. Search Index for Directory Sorting & Filtering
-- ============================================================================

CREATE INDEX IF NOT EXISTS teacher_profile_revisions_full_name_az_idx
  ON campus_private.teacher_profile_revisions (campus_id, lower(btrim(full_name)), id);

-- ============================================================================
-- 4. Allowlisted Public Views (Zero PII, Zero Location, Zero Drafts)
-- ============================================================================

CREATE OR REPLACE VIEW campus_private.public_campus_catalog
WITH (security_barrier = true) AS
SELECT
  c.id,
  c.name,
  c.slug,
  c.timezone
FROM campus_private.campuses AS c
WHERE c.is_active = true;

CREATE OR REPLACE VIEW campus_private.public_taxonomy_departments
WITH (security_barrier = true) AS
SELECT
  d.id,
  d.campus_id,
  d.name,
  d.code
FROM campus_private.departments AS d
JOIN campus_private.campuses AS c ON c.id = d.campus_id
WHERE d.is_active = true
  AND c.is_active = true;

CREATE OR REPLACE VIEW campus_private.public_taxonomy_designations
WITH (security_barrier = true) AS
SELECT
  g.id,
  g.campus_id,
  g.name,
  g.code
FROM campus_private.designations AS g
JOIN campus_private.campuses AS c ON c.id = g.campus_id
WHERE g.is_active = true
  AND c.is_active = true;

CREATE OR REPLACE VIEW campus_private.public_taxonomy_subjects
WITH (security_barrier = true) AS
SELECT
  s.id,
  s.campus_id,
  s.department_id,
  s.name,
  s.code
FROM campus_private.subjects AS s
JOIN campus_private.campuses AS c ON c.id = s.campus_id
WHERE s.is_active = true
  AND c.is_active = true;

CREATE OR REPLACE VIEW campus_private.public_teacher_directory
WITH (security_barrier = true) AS
SELECT
  p.id AS profile_id,
  p.campus_id,
  c.slug AS campus_slug,
  c.name AS campus_name,
  r.full_name,
  r.profile_photo_object_key,
  g.name AS designation,
  d.name AS department,
  r.educational_qualifications,
  COALESCE(
    ARRAY(
      SELECT s.name
        FROM campus_private.teacher_revision_subjects AS rs
        JOIN campus_private.subjects AS s
          ON s.id = rs.subject_id
         AND s.campus_id = rs.campus_id
       WHERE rs.revision_id = r.id
         AND s.is_active = true
       ORDER BY rs.is_primary DESC, lower(btrim(s.name)) ASC
    ),
    ARRAY[]::text[]
  ) AS subjects,
  r.biography,
  p.updated_at
FROM campus_private.teacher_profiles AS p
JOIN campus_private.campuses AS c
  ON c.id = p.campus_id
JOIN campus_private.app_users AS u
  ON u.id = p.user_id
JOIN campus_private.teacher_profile_revisions AS r
  ON r.profile_id = p.id
 AND r.id = p.published_revision_id
LEFT JOIN campus_private.departments AS d
  ON d.id = r.department_id
 AND d.campus_id = r.campus_id
 AND d.is_active = true
LEFT JOIN campus_private.designations AS g
  ON g.id = r.designation_id
 AND g.campus_id = r.campus_id
 AND g.is_active = true
WHERE p.publication_state = 'published'
  AND u.account_status = 'active'
  AND c.is_active = true
  AND r.review_status IN ('approved', 'not_required')
  AND r.educational_qualifications IS NOT NULL
  AND length(btrim(r.educational_qualifications)) > 0;

REVOKE ALL ON campus_private.public_campus_catalog
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON campus_private.public_taxonomy_departments
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON campus_private.public_taxonomy_designations
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON campus_private.public_taxonomy_subjects
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON campus_private.public_teacher_directory
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON campus_private.public_campus_catalog
  TO campusconnect_directory_reader, campusconnect_runtime;
GRANT SELECT ON campus_private.public_taxonomy_departments
  TO campusconnect_directory_reader, campusconnect_runtime;
GRANT SELECT ON campus_private.public_taxonomy_designations
  TO campusconnect_directory_reader, campusconnect_runtime;
GRANT SELECT ON campus_private.public_taxonomy_subjects
  TO campusconnect_directory_reader, campusconnect_runtime;
GRANT SELECT ON campus_private.public_teacher_directory
  TO campusconnect_directory_reader, campusconnect_runtime;

-- ============================================================================
-- 5. Owner-Controlled Atomic Bootstrap & Campus Admin Operations
--    Callable ONLY by postgres (owner operator), never by runtime roles.
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.owner_bootstrap_campus_admin(
  p_campus_name text,
  p_campus_slug text,
  p_campus_timezone text,
  p_target_user_id uuid,
  p_target_display_name text,
  p_owner_operator_reference text,
  p_reason text,
  p_request_id uuid DEFAULT gen_random_uuid()
)
RETURNS TABLE (campus_id uuid, authorization_event_id uuid, role_assignment_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
DECLARE
  v_campus_id uuid;
  v_auth_event_id uuid;
  v_assignment_id uuid;
BEGIN
  INSERT INTO campus_private.campuses (name, slug, timezone, is_active)
  VALUES (btrim(p_campus_name), lower(btrim(p_campus_slug)), btrim(p_campus_timezone), true)
  ON CONFLICT (slug) DO UPDATE
    SET updated_at = now()
  RETURNING id INTO v_campus_id;

  INSERT INTO campus_private.app_users (id, display_name, account_status)
  VALUES (p_target_user_id, btrim(p_target_display_name), 'active')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO campus_private.admin_role_authorization_events (
    action, target_user_id, campus_id, role_key,
    owner_operator_reference, reason, request_id
  ) VALUES (
    'initial_bootstrap', p_target_user_id, v_campus_id, 'campus_admin',
    p_owner_operator_reference, p_reason, p_request_id
  )
  RETURNING id INTO v_auth_event_id;

  INSERT INTO campus_private.user_role_assignments (
    user_id, role_key, campus_id, assigned_by,
    grant_authorization_event_id, grant_authorization_action, assignment_reason
  ) VALUES (
    p_target_user_id, 'campus_admin', v_campus_id, NULL,
    v_auth_event_id, 'initial_bootstrap', p_reason
  )
  RETURNING id INTO v_assignment_id;

  INSERT INTO campus_private.admin_audit_events (
    actor_user_id, campus_id, action, entity_type, entity_id,
    request_id, after_data, reason
  ) VALUES (
    NULL, v_campus_id, 'campus_admin_bootstrapped', 'user_role_assignment',
    v_assignment_id, p_request_id,
    jsonb_build_object(
      'target_user_id', p_target_user_id,
      'owner_operator_reference', p_owner_operator_reference
    ),
    p_reason
  );

  RETURN QUERY SELECT v_campus_id, v_auth_event_id, v_assignment_id;
END;
$$;

REVOKE ALL ON FUNCTION campus_private.owner_bootstrap_campus_admin(
  text, text, text, uuid, text, text, text, uuid
) FROM PUBLIC, anon, authenticated, service_role, campusconnect_runtime, campusconnect_directory_reader;
