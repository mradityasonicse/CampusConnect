-- CampusConnect — Admin-Issued Teacher Invitations & Invite-Only Registration
-- Additive migration on top of Phase 5.4 + 5.5 + 5.6.

-- ============================================================================
-- 1. Campus Invite-Only Enforcement Setting + Public Catalog Exposure
-- ============================================================================

ALTER TABLE campus_private.campuses
  ADD COLUMN IF NOT EXISTS teacher_invites_only boolean NOT NULL DEFAULT true;

CREATE OR REPLACE VIEW campus_private.public_campus_catalog
WITH (security_barrier = true) AS
SELECT
  c.id,
  c.name,
  c.slug,
  c.timezone,
  c.teacher_invites_only
FROM campus_private.campuses AS c
WHERE c.is_active = true;

REVOKE ALL ON campus_private.public_campus_catalog
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON campus_private.public_campus_catalog
  TO campusconnect_directory_reader, campusconnect_runtime;

-- ============================================================================
-- 2. Extend Audit & Notification Action Check Constraints Safely
-- ============================================================================

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'campus_private.admin_audit_events'::regclass
       AND contype = 'c'
       AND (
         pg_get_constraintdef(oid) LIKE '%action IN%'
         OR pg_get_constraintdef(oid) LIKE '%entity_type IN%'
       )
  LOOP
    EXECUTE format(
      'ALTER TABLE campus_private.admin_audit_events DROP CONSTRAINT %I',
      v_con.conname
    );
  END LOOP;
END;
$$;

ALTER TABLE campus_private.admin_audit_events
  ADD CONSTRAINT admin_audit_events_action_ck CHECK (
    action IN (
      'campus_admin_bootstrapped', 'role_assigned', 'role_revoked',
      'teacher_registration_approved', 'teacher_registration_rejected',
      'teacher_invitation_created', 'teacher_invitation_revoked',
      'teacher_invitation_accepted',
      'profile_review_approved', 'profile_review_rejected',
      'profile_review_changes_requested',
      'profile_suspended', 'profile_reinstated', 'profile_archived',
      'account_deactivated', 'taxonomy_changed'
    )
  );

ALTER TABLE campus_private.admin_audit_events
  ADD CONSTRAINT admin_audit_events_entity_type_ck CHECK (
    entity_type IN (
      'campus', 'user_role_assignment', 'teacher_registration_application',
      'teacher_invitation',
      'teacher_profile', 'teacher_profile_revision', 'account', 'taxonomy'
    )
  );

-- ============================================================================
-- 3. Admin-Issued Teacher Invitations Table (Token Hash Only, Strict RLS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS campus_private.teacher_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  invited_email text NOT NULL CHECK (length(btrim(invited_email)) BETWEEN 3 AND 320),
  invited_full_name text CHECK (
    invited_full_name IS NULL OR length(btrim(invited_full_name)) BETWEEN 1 AND 200
  ),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  notes text CHECK (notes IS NULL OR length(btrim(notes)) <= 1000),
  invited_by uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  accepted_user_id uuid REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  accepted_application_id uuid REFERENCES campus_private.teacher_registration_applications(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS teacher_invitations_one_pending_per_email_uq
  ON campus_private.teacher_invitations (campus_id, lower(btrim(invited_email)))
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS teacher_invitations_campus_created_idx
  ON campus_private.teacher_invitations (campus_id, created_at DESC);

ALTER TABLE campus_private.teacher_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.teacher_invitations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE campus_private.teacher_invitations
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT SELECT, INSERT, UPDATE ON TABLE campus_private.teacher_invitations
  TO campusconnect_runtime;

DROP POLICY IF EXISTS teacher_invitations_admin_select
  ON campus_private.teacher_invitations;
CREATE POLICY teacher_invitations_admin_select
  ON campus_private.teacher_invitations
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id));

DROP POLICY IF EXISTS teacher_invitations_admin_insert
  ON campus_private.teacher_invitations;
CREATE POLICY teacher_invitations_admin_insert
  ON campus_private.teacher_invitations
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

DROP POLICY IF EXISTS teacher_invitations_admin_update
  ON campus_private.teacher_invitations;
CREATE POLICY teacher_invitations_admin_update
  ON campus_private.teacher_invitations
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_campus_admin(campus_id))
  WITH CHECK (campus_private.is_active_campus_admin(campus_id));

-- ============================================================================
-- 4. Cryptographic Invite Lookup & Atomic Consumption RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION campus_private.verify_teacher_invitation(p_token_hash text)
RETURNS TABLE (
  id uuid,
  campus_id uuid,
  campus_name text,
  campus_slug text,
  invited_email text,
  invited_full_name text,
  status text,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT
    i.id,
    i.campus_id,
    c.name AS campus_name,
    c.slug AS campus_slug,
    i.invited_email,
    i.invited_full_name,
    CASE
      WHEN i.status = 'pending' AND i.expires_at <= now() THEN 'expired'
      ELSE i.status
    END AS status,
    i.expires_at
  FROM campus_private.teacher_invitations AS i
  JOIN campus_private.campuses AS c ON c.id = i.campus_id
  WHERE i.token_hash = p_token_hash
    AND c.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION campus_private.verify_teacher_invitation(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION campus_private.verify_teacher_invitation(text)
  TO campusconnect_directory_reader, campusconnect_runtime;

CREATE OR REPLACE FUNCTION campus_private.consume_teacher_invitation(
  p_token_hash text,
  p_campus_id uuid,
  p_actor_id uuid,
  p_actor_email text,
  p_application_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
DECLARE
  v_inv campus_private.teacher_invitations%ROWTYPE;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid teacher invitation token.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv
    FROM campus_private.teacher_invitations AS i
   WHERE i.token_hash = p_token_hash
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher invitation not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.campus_id <> p_campus_id THEN
    RAISE EXCEPTION 'This invitation was issued for a different campus.'
      USING ERRCODE = '42501';
  END IF;

  IF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION 'This teacher invitation has been revoked by an administrator.'
      USING ERRCODE = '42501';
  END IF;

  IF v_inv.status = 'accepted' THEN
    RAISE EXCEPTION 'This teacher invitation has already been used.'
      USING ERRCODE = '23505';
  END IF;

  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'This teacher invitation has expired. Ask your campus administrator for a new invite.'
      USING ERRCODE = '42501';
  END IF;

  IF p_actor_email IS NULL OR length(btrim(p_actor_email)) = 0
     OR lower(btrim(p_actor_email)) <> lower(btrim(v_inv.invited_email)) THEN
    RAISE EXCEPTION 'Sign in with the invited email address (%) to claim this invitation.', v_inv.invited_email
      USING ERRCODE = '42501';
  END IF;

  UPDATE campus_private.teacher_invitations
     SET status = 'accepted',
         accepted_user_id = p_actor_id,
         accepted_application_id = p_application_id,
         accepted_at = now(),
         updated_at = now()
   WHERE id = v_inv.id;

  RETURN v_inv.id;
END;
$$;

REVOKE ALL ON FUNCTION campus_private.consume_teacher_invitation(text, uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT EXECUTE ON FUNCTION campus_private.consume_teacher_invitation(text, uuid, uuid, text, uuid)
  TO campusconnect_runtime;
