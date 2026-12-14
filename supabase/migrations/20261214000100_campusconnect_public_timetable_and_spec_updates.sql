-- CampusConnect — Public Teacher Timetables, Building/Room Directory Extensions,
-- Sensitive Request Versioning, and Account Closure Privilege Revocation.
-- Additive migration on top of Phase 5.4 + 5.5 + 5.6 + Teacher Invitations.

-- ============================================================================
-- 1. Campus Operating Days & Room Conflict Policy + Room Type
-- ============================================================================

ALTER TABLE campus_private.campuses
  ADD COLUMN IF NOT EXISTS operating_days text[]
    NOT NULL DEFAULT ARRAY['mon','tue','wed','thu','fri','sat']::text[],
  ADD COLUMN IF NOT EXISTS enforce_room_conflict_blocking boolean
    NOT NULL DEFAULT false;

ALTER TABLE campus_private.campuses
  DROP CONSTRAINT IF EXISTS campuses_operating_days_ck;

ALTER TABLE campus_private.campuses
  ADD CONSTRAINT campuses_operating_days_ck CHECK (
    operating_days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']::text[]
    AND cardinality(operating_days) >= 1
  );

ALTER TABLE campus_private.rooms
  ADD COLUMN IF NOT EXISTS room_type text NOT NULL DEFAULT 'classroom';

ALTER TABLE campus_private.rooms
  DROP CONSTRAINT IF EXISTS rooms_room_type_ck;

ALTER TABLE campus_private.rooms
  ADD CONSTRAINT rooms_room_type_ck
  CHECK (room_type IN ('classroom', 'lab', 'office', 'other'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'campus_private.rooms'::regclass
       AND conname = 'rooms_id_building_campus_uq'
  ) THEN
    ALTER TABLE campus_private.rooms
      ADD CONSTRAINT rooms_id_building_campus_uq UNIQUE (id, building_id, campus_id);
  END IF;
END;
$$;

CREATE OR REPLACE VIEW campus_private.public_campus_catalog
WITH (security_barrier = true) AS
SELECT
  c.id,
  c.name,
  c.slug,
  c.timezone,
  c.teacher_invites_only,
  c.operating_days
FROM campus_private.campuses AS c
WHERE c.is_active = true;

REVOKE ALL ON campus_private.public_campus_catalog
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON campus_private.public_campus_catalog
  TO campusconnect_directory_reader, campusconnect_runtime;

-- ============================================================================
-- 2. Sensitive Request Versioning & Timetable Profile Metadata
-- ============================================================================

ALTER TABLE campus_private.teacher_profile_revisions
  ADD COLUMN IF NOT EXISTS request_version integer NOT NULL DEFAULT 1
    CHECK (request_version >= 1);

ALTER TABLE campus_private.teacher_profiles
  ADD COLUMN IF NOT EXISTS timetable_version integer NOT NULL DEFAULT 0
    CHECK (timetable_version >= 0),
  ADD COLUMN IF NOT EXISTS timetable_updated_at timestamptz;

-- Ensure teacher profile revisions keep version monotonicity on edits
CREATE OR REPLACE FUNCTION campus_private.guard_teacher_profile_revision_mutation()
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
       OR NEW.review_status NOT IN ('draft', 'pending_review', 'cancelled') THEN
      RAISE EXCEPTION 'a draft can only remain a draft, be submitted, or be cancelled'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.review_status = 'pending_review' THEN
    IF NEW.review_status IN ('approved', 'rejected', 'changes_requested')
       AND (to_jsonb(NEW) - 'review_status') IS NOT DISTINCT FROM
           (to_jsonb(OLD) - 'review_status') THEN
      RETURN NEW;
    END IF;
    IF NEW.review_status = 'cancelled'
       AND (to_jsonb(NEW) - 'review_status') IS NOT DISTINCT FROM
           (to_jsonb(OLD) - 'review_status') THEN
      RETURN NEW;
    END IF;
    IF NEW.review_status = 'pending_review'
       AND NEW.request_version >= OLD.request_version THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'submitted revision content and reviewed history are immutable'
    USING ERRCODE = '55000';
END;
$$;

-- ============================================================================
-- 3. Teacher Timetable Entries, Exceptions & Append-Only Audit
-- ============================================================================

CREATE TABLE IF NOT EXISTS campus_private.teacher_timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  day_of_week text NOT NULL
    CHECK (day_of_week IN ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')),
  start_time time NOT NULL,
  end_time time NOT NULL,
  entry_type text NOT NULL DEFAULT 'lecture'
    CHECK (entry_type IN (
      'lecture', 'lab', 'tutorial', 'office_hour', 'free_period', 'break', 'other'
    )),
  subject_id uuid,
  subject_label text CHECK (subject_label IS NULL OR length(btrim(subject_label)) BETWEEN 1 AND 200),
  class_course text CHECK (class_course IS NULL OR length(btrim(class_course)) BETWEEN 1 AND 200),
  class_section text CHECK (class_section IS NULL OR length(btrim(class_section)) BETWEEN 1 AND 100),
  building_id uuid,
  room_id uuid,
  effective_from date,
  effective_until date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  needs_location_review boolean NOT NULL DEFAULT false,
  internal_notes text CHECK (internal_notes IS NULL OR length(btrim(internal_notes)) <= 2000),
  entry_version integer NOT NULL DEFAULT 1 CHECK (entry_version >= 1),
  created_by uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_timetable_id_profile_campus_uq UNIQUE (id, profile_id, campus_id),
  CONSTRAINT teacher_timetable_time_order_ck CHECK (end_time > start_time),
  CONSTRAINT teacher_timetable_effective_range_ck CHECK (
    effective_from IS NULL OR effective_until IS NULL OR effective_until >= effective_from
  ),
  CONSTRAINT teacher_timetable_location_pair_ck CHECK (
    (building_id IS NULL) = (room_id IS NULL)
  ),
  CONSTRAINT teacher_timetable_scheduled_fields_ck CHECK (
    entry_type IN ('free_period', 'break')
    OR (
      building_id IS NOT NULL
      AND room_id IS NOT NULL
      AND (subject_id IS NOT NULL OR (subject_label IS NOT NULL AND length(btrim(subject_label)) > 0))
      AND class_course IS NOT NULL AND length(btrim(class_course)) > 0
    )
  ),
  CONSTRAINT teacher_timetable_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_timetable_subject_campus_fk
    FOREIGN KEY (subject_id, campus_id)
    REFERENCES campus_private.subjects (id, campus_id) ON DELETE RESTRICT,
  CONSTRAINT teacher_timetable_room_building_campus_fk
    FOREIGN KEY (room_id, building_id, campus_id)
    REFERENCES campus_private.rooms (id, building_id, campus_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS teacher_timetable_profile_day_idx
  ON campus_private.teacher_timetable_entries (profile_id, day_of_week, start_time);
CREATE INDEX IF NOT EXISTS teacher_timetable_campus_room_day_idx
  ON campus_private.teacher_timetable_entries (campus_id, room_id, day_of_week, start_time)
  WHERE room_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS campus_private.teacher_timetable_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL,
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  exception_date date NOT NULL,
  exception_type text NOT NULL
    CHECK (exception_type IN ('holiday', 'cancelled', 'substitution', 'rescheduled')),
  replacement_building_id uuid,
  replacement_room_id uuid,
  replacement_start_time time,
  replacement_end_time time,
  public_note text CHECK (public_note IS NULL OR length(btrim(public_note)) <= 300),
  created_by uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT timetable_exception_time_pair_ck CHECK (
    (replacement_start_time IS NULL) = (replacement_end_time IS NULL)
    AND (replacement_start_time IS NULL OR replacement_end_time > replacement_start_time)
  ),
  CONSTRAINT timetable_exception_loc_pair_ck CHECK (
    (replacement_building_id IS NULL) = (replacement_room_id IS NULL)
  ),
  CONSTRAINT timetable_exception_entry_fk
    FOREIGN KEY (entry_id, profile_id, campus_id)
    REFERENCES campus_private.teacher_timetable_entries (id, profile_id, campus_id)
    ON DELETE CASCADE,
  CONSTRAINT timetable_exception_replacement_room_fk
    FOREIGN KEY (replacement_room_id, replacement_building_id, campus_id)
    REFERENCES campus_private.rooms (id, building_id, campus_id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS timetable_exception_entry_date_uq
  ON campus_private.teacher_timetable_exceptions (entry_id, exception_date);
CREATE INDEX IF NOT EXISTS timetable_exception_profile_date_idx
  ON campus_private.teacher_timetable_exceptions (profile_id, exception_date);

CREATE TABLE IF NOT EXISTS campus_private.timetable_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  profile_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  timetable_entry_id uuid,
  action text NOT NULL CHECK (action IN (
    'entry_created', 'entry_updated', 'entry_deleted',
    'timetable_published', 'exception_created', 'exception_deleted',
    'location_flagged_inactive'
  )),
  timetable_version integer NOT NULL DEFAULT 0,
  before_data jsonb CHECK (before_data IS NULL OR jsonb_typeof(before_data) = 'object'),
  after_data jsonb CHECK (after_data IS NULL OR jsonb_typeof(after_data) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL,
  CONSTRAINT timetable_audit_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS timetable_audit_profile_time_idx
  ON campus_private.timetable_audit_events (profile_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS timetable_audit_campus_time_idx
  ON campus_private.timetable_audit_events (campus_id, occurred_at DESC);

DROP TRIGGER IF EXISTS timetable_audit_events_append_only
  ON campus_private.timetable_audit_events;
CREATE TRIGGER timetable_audit_events_append_only
  BEFORE UPDATE OR DELETE ON campus_private.timetable_audit_events
  FOR EACH ROW EXECUTE FUNCTION campus_private.reject_append_only_mutation();

-- ============================================================================
-- 4. Active Building/Room & Deactivation Flagging Triggers
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.validate_timetable_entry_location()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_room_active boolean;
  v_bldg_active boolean;
BEGIN
  IF NEW.room_id IS NOT NULL AND (
    TG_OP = 'INSERT'
    OR NEW.room_id IS DISTINCT FROM OLD.room_id
    OR NEW.building_id IS DISTINCT FROM OLD.building_id
  ) THEN
    SELECT r.is_active, b.is_active
      INTO v_room_active, v_bldg_active
      FROM campus_private.rooms AS r
      JOIN campus_private.buildings AS b ON b.id = r.building_id
     WHERE r.id = NEW.room_id
       AND r.building_id = NEW.building_id
       AND r.campus_id = NEW.campus_id;

    IF NOT FOUND OR v_room_active IS DISTINCT FROM true OR v_bldg_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'timetable slots must reference an active room in the selected active building'
        USING ERRCODE = '23514';
    END IF;
    NEW.needs_location_review := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS timetable_entry_active_location_guard
  ON campus_private.teacher_timetable_entries;
CREATE TRIGGER timetable_entry_active_location_guard
  BEFORE INSERT OR UPDATE ON campus_private.teacher_timetable_entries
  FOR EACH ROW EXECUTE FUNCTION campus_private.validate_timetable_entry_location();

-- When a building or room is deactivated, flag affected timetable entries rather than
-- silently altering their public location.
CREATE OR REPLACE FUNCTION campus_private.flag_timetable_entries_on_location_deactivation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'rooms' AND OLD.is_active = true AND NEW.is_active = false THEN
    UPDATE campus_private.teacher_timetable_entries
       SET needs_location_review = true,
           updated_at = now()
     WHERE room_id = NEW.id
       AND needs_location_review = false;
  ELSIF TG_TABLE_NAME = 'buildings' AND OLD.is_active = true AND NEW.is_active = false THEN
    UPDATE campus_private.teacher_timetable_entries
       SET needs_location_review = true,
           updated_at = now()
     WHERE building_id = NEW.id
       AND needs_location_review = false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rooms_deactivation_flags_timetables ON campus_private.rooms;
CREATE TRIGGER rooms_deactivation_flags_timetables
  AFTER UPDATE OF is_active ON campus_private.rooms
  FOR EACH ROW EXECUTE FUNCTION campus_private.flag_timetable_entries_on_location_deactivation();

DROP TRIGGER IF EXISTS buildings_deactivation_flags_timetables ON campus_private.buildings;
CREATE TRIGGER buildings_deactivation_flags_timetables
  AFTER UPDATE OF is_active ON campus_private.buildings
  FOR EACH ROW EXECUTE FUNCTION campus_private.flag_timetable_entries_on_location_deactivation();

-- ============================================================================
-- 5. RLS & Least-Privilege Grants for Timetable Tables
-- ============================================================================

ALTER TABLE campus_private.teacher_timetable_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_timetable_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_timetable_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_timetable_exceptions FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.timetable_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.timetable_audit_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.teacher_timetable_entries,
  campus_private.teacher_timetable_exceptions,
  campus_private.timetable_audit_events
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;

GRANT SELECT, INSERT, UPDATE, DELETE ON campus_private.teacher_timetable_entries
  TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON campus_private.teacher_timetable_exceptions
  TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.timetable_audit_events
  TO campusconnect_runtime;

DROP POLICY IF EXISTS timetable_entries_select_owner_or_admin
  ON campus_private.teacher_timetable_entries;
CREATE POLICY timetable_entries_select_owner_or_admin
  ON campus_private.teacher_timetable_entries
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    OR campus_private.is_active_campus_admin(campus_id)
  );

DROP POLICY IF EXISTS timetable_entries_insert_owner
  ON campus_private.teacher_timetable_entries;
CREATE POLICY timetable_entries_insert_owner
  ON campus_private.teacher_timetable_entries
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    campus_private.owns_teacher_profile(profile_id)
    AND created_by = campus_private.current_actor_id()
  );

DROP POLICY IF EXISTS timetable_entries_update_owner
  ON campus_private.teacher_timetable_entries;
CREATE POLICY timetable_entries_update_owner
  ON campus_private.teacher_timetable_entries
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.owns_teacher_profile(profile_id))
  WITH CHECK (campus_private.owns_teacher_profile(profile_id));

DROP POLICY IF EXISTS timetable_entries_delete_owner
  ON campus_private.teacher_timetable_entries;
CREATE POLICY timetable_entries_delete_owner
  ON campus_private.teacher_timetable_entries
  FOR DELETE
  TO campusconnect_runtime
  USING (campus_private.owns_teacher_profile(profile_id));

DROP POLICY IF EXISTS timetable_exceptions_select_owner_or_admin
  ON campus_private.teacher_timetable_exceptions;
CREATE POLICY timetable_exceptions_select_owner_or_admin
  ON campus_private.teacher_timetable_exceptions
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    OR campus_private.is_active_campus_admin(campus_id)
  );

DROP POLICY IF EXISTS timetable_exceptions_manage_owner
  ON campus_private.teacher_timetable_exceptions;
CREATE POLICY timetable_exceptions_manage_owner
  ON campus_private.teacher_timetable_exceptions
  FOR ALL
  TO campusconnect_runtime
  USING (campus_private.owns_teacher_profile(profile_id))
  WITH CHECK (
    campus_private.owns_teacher_profile(profile_id)
    AND created_by = campus_private.current_actor_id()
  );

DROP POLICY IF EXISTS timetable_audit_select_owner_or_admin
  ON campus_private.timetable_audit_events;
CREATE POLICY timetable_audit_select_owner_or_admin
  ON campus_private.timetable_audit_events
  FOR SELECT
  TO campusconnect_runtime
  USING (
    campus_private.owns_teacher_profile(profile_id)
    OR campus_private.is_active_campus_admin(campus_id)
  );

DROP POLICY IF EXISTS timetable_audit_insert_owner_or_admin
  ON campus_private.timetable_audit_events;
CREATE POLICY timetable_audit_insert_owner_or_admin
  ON campus_private.timetable_audit_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    actor_user_id = campus_private.current_actor_id()
    AND (
      campus_private.owns_teacher_profile(profile_id)
      OR campus_private.is_active_campus_admin(campus_id)
    )
  );

-- ============================================================================
-- 6. Allowlisted Public Timetable Views (Zero Private Contacts or Internal Notes)
-- ============================================================================

CREATE OR REPLACE VIEW campus_private.public_teacher_timetable_entries
WITH (security_barrier = true) AS
SELECT
  te.id AS entry_id,
  p.id AS profile_id,
  p.campus_id,
  c.slug AS campus_slug,
  c.name AS campus_name,
  c.timezone AS campus_timezone,
  c.operating_days,
  r.full_name AS teacher_full_name,
  p.timetable_version,
  p.timetable_updated_at,
  te.day_of_week,
  te.start_time,
  te.end_time,
  te.entry_type,
  COALESCE(s.name, te.subject_label) AS subject_name,
  te.class_course,
  te.class_section,
  b.name AS building_name,
  b.code AS building_code,
  rm.room_code,
  rm.public_label AS room_public_label,
  rm.room_type,
  te.effective_from,
  te.effective_until,
  te.needs_location_review,
  te.updated_at
FROM campus_private.teacher_timetable_entries AS te
JOIN campus_private.teacher_profiles AS p
  ON p.id = te.profile_id
 AND p.campus_id = te.campus_id
JOIN campus_private.campuses AS c
  ON c.id = p.campus_id
JOIN campus_private.app_users AS u
  ON u.id = p.user_id
JOIN campus_private.teacher_profile_revisions AS r
  ON r.profile_id = p.id
 AND r.id = p.published_revision_id
LEFT JOIN campus_private.subjects AS s
  ON s.id = te.subject_id
 AND s.campus_id = te.campus_id
LEFT JOIN campus_private.buildings AS b
  ON b.id = te.building_id
 AND b.campus_id = te.campus_id
LEFT JOIN campus_private.rooms AS rm
  ON rm.id = te.room_id
 AND rm.building_id = te.building_id
 AND rm.campus_id = te.campus_id
WHERE te.status = 'published'
  AND p.publication_state = 'published'
  AND u.account_status = 'active'
  AND c.is_active = true
  AND r.review_status IN ('approved', 'not_required');

CREATE OR REPLACE VIEW campus_private.public_teacher_timetable_exceptions
WITH (security_barrier = true) AS
SELECT
  ex.id AS exception_id,
  ex.entry_id,
  ex.profile_id,
  ex.exception_date,
  ex.exception_type,
  rb.name AS replacement_building_name,
  rb.code AS replacement_building_code,
  rrm.room_code AS replacement_room_code,
  rrm.public_label AS replacement_room_public_label,
  ex.replacement_start_time,
  ex.replacement_end_time,
  ex.public_note
FROM campus_private.teacher_timetable_exceptions AS ex
JOIN campus_private.teacher_timetable_entries AS te
  ON te.id = ex.entry_id
JOIN campus_private.teacher_profiles AS p
  ON p.id = ex.profile_id
 AND p.campus_id = ex.campus_id
JOIN campus_private.campuses AS c
  ON c.id = p.campus_id
JOIN campus_private.app_users AS u
  ON u.id = p.user_id
LEFT JOIN campus_private.buildings AS rb
  ON rb.id = ex.replacement_building_id
 AND rb.campus_id = ex.campus_id
LEFT JOIN campus_private.rooms AS rrm
  ON rrm.id = ex.replacement_room_id
 AND rrm.building_id = ex.replacement_building_id
 AND rrm.campus_id = ex.campus_id
WHERE te.status = 'published'
  AND p.publication_state = 'published'
  AND u.account_status = 'active'
  AND c.is_active = true;

REVOKE ALL ON campus_private.public_teacher_timetable_entries
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON campus_private.public_teacher_timetable_exceptions
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON campus_private.public_teacher_timetable_entries
  TO campusconnect_directory_reader, campusconnect_runtime;
GRANT SELECT ON campus_private.public_teacher_timetable_exceptions
  TO campusconnect_directory_reader, campusconnect_runtime;

-- ============================================================================
-- 7. Account Closure: Revoke Campus Admin Privilege Atomically (Spec Sec. 7)
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.revoke_campus_admin_on_closure(
  p_target_user_id uuid,
  p_actor_user_id uuid,
  p_campus_id uuid,
  p_reason text,
  p_request_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
DECLARE
  v_ra_id uuid;
  v_auth_event_id uuid;
BEGIN
  IF p_target_user_id = p_actor_user_id THEN
    RAISE EXCEPTION 'administrators cannot approve their own closure'
      USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_ra_id
    FROM campus_private.user_role_assignments
   WHERE user_id = p_target_user_id
     AND campus_id = p_campus_id
     AND role_key = 'campus_admin'
     AND revoked_at IS NULL
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO campus_private.admin_role_authorization_events (
    action, target_user_id, campus_id, role_key,
    owner_operator_reference, reason, request_id
  ) VALUES (
    'revoke_campus_admin', p_target_user_id, p_campus_id, 'campus_admin',
    'closure-approval:' || p_actor_user_id::text, p_reason, p_request_id
  )
  RETURNING id INTO v_auth_event_id;

  UPDATE campus_private.user_role_assignments
     SET revoked_at = now(),
         revocation_authorization_event_id = v_auth_event_id,
         revocation_authorization_action = 'revoke_campus_admin'
   WHERE id = v_ra_id;

  INSERT INTO campus_private.admin_audit_events (
    actor_user_id, campus_id, action, entity_type, entity_id,
    request_id, after_data, reason
  ) VALUES (
    p_actor_user_id, p_campus_id, 'role_revoked', 'user_role_assignment',
    v_ra_id, p_request_id,
    jsonb_build_object('role_key', 'campus_admin', 'via', 'account_closure'),
    p_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION campus_private.revoke_campus_admin_on_closure(uuid, uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT EXECUTE ON FUNCTION campus_private.revoke_campus_admin_on_closure(uuid, uuid, uuid, text, uuid)
  TO campusconnect_runtime;
