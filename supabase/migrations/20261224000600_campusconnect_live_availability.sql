-- CampusConnect — Live Faculty Availability ("Available / In Class / Busy / On Leave").
-- Additive table + allowlisted public view with automatic expiry so stale
-- daily statuses never linger. Keeps zero modifications to existing views.

CREATE TABLE IF NOT EXISTS campus_private.teacher_live_availability (
  profile_id uuid PRIMARY KEY,
  campus_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'unspecified'
    CHECK (status IN ('available', 'in_class', 'busy', 'on_leave', 'unspecified')),
  note text CHECK (note IS NULL OR length(btrim(note)) <= 160),
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_live_availability_profile_campus_fk
    FOREIGN KEY (profile_id, campus_id)
    REFERENCES campus_private.teacher_profiles (id, campus_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS teacher_live_availability_campus_status_idx
  ON campus_private.teacher_live_availability (campus_id, status, expires_at);

ALTER TABLE campus_private.teacher_live_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_live_availability FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.teacher_live_availability
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT SELECT, INSERT, UPDATE ON campus_private.teacher_live_availability
  TO campusconnect_runtime;

DROP POLICY IF EXISTS teacher_live_availability_self_select ON campus_private.teacher_live_availability;
CREATE POLICY teacher_live_availability_self_select
  ON campus_private.teacher_live_availability
  FOR SELECT
  TO campusconnect_runtime
  USING (
    EXISTS (
      SELECT 1 FROM campus_private.teacher_profiles tp
       WHERE tp.id = profile_id
         AND (
           tp.user_id = campus_private.current_actor_id()
           OR campus_private.is_active_campus_admin(tp.campus_id)
         )
    )
  );

DROP POLICY IF EXISTS teacher_live_availability_self_write ON campus_private.teacher_live_availability;
CREATE POLICY teacher_live_availability_self_write
  ON campus_private.teacher_live_availability
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM campus_private.teacher_profiles tp
       WHERE tp.id = profile_id
         AND tp.campus_id = campus_id
         AND tp.user_id = campus_private.current_actor_id()
         AND tp.publication_state NOT IN ('suspended', 'archived')
    )
  );

DROP POLICY IF EXISTS teacher_live_availability_self_update ON campus_private.teacher_live_availability;
CREATE POLICY teacher_live_availability_self_update
  ON campus_private.teacher_live_availability
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    EXISTS (
      SELECT 1 FROM campus_private.teacher_profiles tp
       WHERE tp.id = profile_id
         AND tp.user_id = campus_private.current_actor_id()
         AND tp.publication_state NOT IN ('suspended', 'archived')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM campus_private.teacher_profiles tp
       WHERE tp.id = profile_id
         AND tp.campus_id = campus_id
         AND tp.user_id = campus_private.current_actor_id()
         AND tp.publication_state NOT IN ('suspended', 'archived')
    )
  );

-- Allowlisted public read view (only published profiles; expired statuses reset automatically).
CREATE OR REPLACE VIEW campus_private.public_teacher_availability_v AS
SELECT tp.id AS profile_id,
       CASE
         WHEN la.expires_at IS NOT NULL AND la.expires_at <= now() THEN 'unspecified'
         ELSE COALESCE(la.status, 'unspecified')
       END AS status,
       CASE
         WHEN la.expires_at IS NOT NULL AND la.expires_at <= now() THEN NULL
         ELSE la.note
       END AS note,
       CASE
         WHEN la.expires_at IS NOT NULL AND la.expires_at <= now() THEN NULL
         ELSE la.expires_at
       END AS expires_at,
       COALESCE(la.updated_at, tp.updated_at) AS updated_at
  FROM campus_private.teacher_profiles AS tp
  LEFT JOIN campus_private.teacher_live_availability AS la
    ON la.profile_id = tp.id
 WHERE tp.publication_state = 'published';

REVOKE ALL ON campus_private.public_teacher_availability_v
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON campus_private.public_teacher_availability_v
  TO campusconnect_directory_reader, campusconnect_runtime;
