-- Migration: 6-hour Admin decision redo tracking, teacher free-time location note,
-- and institution-wide Owner governance settings.

ALTER TABLE campus_private.teacher_profiles
  ADD COLUMN IF NOT EXISTS free_time_hours_note text,
  ADD COLUMN IF NOT EXISTS last_state_action text,
  ADD COLUMN IF NOT EXISTS previous_publication_state text,
  ADD COLUMN IF NOT EXISTS last_state_changed_at timestamptz;

CREATE TABLE IF NOT EXISTS campus_private.institution_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  institution_name text NOT NULL DEFAULT 'Rungta International Skills University',
  campus_code text NOT NULL DEFAULT 'RISU-BHILAI',
  support_email text,
  student_portal_open_access boolean NOT NULL DEFAULT true,
  faculty_invite_only boolean NOT NULL DEFAULT true,
  admin_redo_window_hours integer NOT NULL DEFAULT 6 CHECK (admin_redo_window_hours >= 6 AND admin_redo_window_hours <= 72),
  require_mfa_owner boolean NOT NULL DEFAULT true,
  require_mfa_admin boolean NOT NULL DEFAULT true,
  require_mfa_teacher boolean NOT NULL DEFAULT false,
  session_timeout_minutes integer NOT NULL DEFAULT 60 CHECK (session_timeout_minutes >= 15 AND session_timeout_minutes <= 480),
  maintenance_mode boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

INSERT INTO campus_private.institution_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE campus_private.institution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.institution_settings FORCE ROW LEVEL SECURITY;

COMMENT ON COLUMN campus_private.teacher_profiles.last_state_changed_at IS
  'Timestamp of the last admin suspend/reinstate/archive action used to enforce the 6-hour undo/redo window.';
