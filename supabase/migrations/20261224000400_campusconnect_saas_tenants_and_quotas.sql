-- CampusConnect — Multi-Tenant SaaS Campus Metadata, Plan Quotas & Owner RLS.
-- Allows Project Owners to onboard new colleges, assign plan tiers/quotas,
-- configure brand colors, and place unpaid tenants into grace_readonly mode
-- without deleting institutional data.

ALTER TABLE campus_private.campuses
  ADD COLUMN IF NOT EXISTS plan_tier text NOT NULL DEFAULT 'free'
    CHECK (plan_tier IN ('free', 'starter', 'growth', 'enterprise')),
  ADD COLUMN IF NOT EXISTS subscription_status text NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('trialing', 'active', 'past_due', 'grace_readonly', 'suspended')),
  ADD COLUMN IF NOT EXISTS max_teachers integer NOT NULL DEFAULT 50
    CHECK (max_teachers BETWEEN 1 AND 10000),
  ADD COLUMN IF NOT EXISTS max_admins integer NOT NULL DEFAULT 3
    CHECK (max_admins BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS brand_color text NOT NULL DEFAULT '#173f32'
    CHECK (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  ADD COLUMN IF NOT EXISTS billing_contact_email text;

-- Allow active Project Owners to manage tenants directly under FORCE RLS.
GRANT INSERT, UPDATE ON campus_private.campuses TO campusconnect_runtime;

DROP POLICY IF EXISTS campuses_select_runtime ON campus_private.campuses;
CREATE POLICY campuses_select_runtime
  ON campus_private.campuses
  FOR SELECT
  TO campusconnect_runtime
  USING (
    is_active
    OR campus_private.is_active_project_owner()
    OR campus_private.is_active_campus_admin(id)
  );

DROP POLICY IF EXISTS campuses_insert_owner ON campus_private.campuses;
CREATE POLICY campuses_insert_owner
  ON campus_private.campuses
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.is_active_project_owner());

DROP POLICY IF EXISTS campuses_update_owner ON campus_private.campuses;
CREATE POLICY campuses_update_owner
  ON campus_private.campuses
  FOR UPDATE
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner())
  WITH CHECK (campus_private.is_active_project_owner());

-- Quota helper reusable by billing/invite workflows.
CREATE OR REPLACE FUNCTION campus_private.campus_has_teacher_capacity(p_campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT (
        (SELECT count(*) FROM campus_private.teacher_profiles tp
          WHERE tp.campus_id = c.id AND tp.publication_state <> 'archived')
        < c.max_teachers
      )
      AND c.subscription_status NOT IN ('grace_readonly', 'suspended')
      FROM campus_private.campuses c
      WHERE c.id = p_campus_id
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION campus_private.campus_has_teacher_capacity(uuid)
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT EXECUTE ON FUNCTION campus_private.campus_has_teacher_capacity(uuid)
  TO campusconnect_runtime;
