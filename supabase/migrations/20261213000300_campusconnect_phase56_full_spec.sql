-- CampusConnect Phase 5.6 — Complete Project Flow & Functionality Extensions:
--   1. Per-field separate sensitive requests + cancellation + stale-field check
--   2. Controlled account closure workflow (request -> cancel/review -> approve)
--   3. Three-owner governance (project_owners, proposals, 2/3 & unanimous voting)
--   4. Notification outbox & delivery tracking table
-- Additive migration on top of Phase 5.4 + Phase 5.5.

-- ============================================================================
-- 1. Separate Per-Field Sensitive Requests & Cancellation Support
-- ============================================================================

ALTER TABLE campus_private.teacher_profile_revisions
  DROP CONSTRAINT IF EXISTS teacher_profile_revisions_kind_status_ck;

ALTER TABLE campus_private.teacher_profile_revisions
  DROP CONSTRAINT IF EXISTS teacher_profile_revisions_review_status_check;

ALTER TABLE campus_private.teacher_profile_revisions
  ADD CONSTRAINT teacher_profile_revisions_review_status_ck
  CHECK (
    review_status IN (
      'draft', 'pending_review', 'changes_requested', 'rejected',
      'approved', 'not_required', 'cancelled'
    )
  );

ALTER TABLE campus_private.teacher_profile_revisions
  ADD CONSTRAINT teacher_profile_revisions_kind_status_ck CHECK (
    (revision_kind = 'registration_initial' AND review_status = 'approved')
    OR (revision_kind = 'direct_publication' AND review_status = 'not_required')
    OR (revision_kind = 'sensitive_merge_publication' AND review_status = 'approved')
    OR (revision_kind = 'sensitive_change_request'
      AND review_status IN (
        'draft', 'pending_review', 'changes_requested', 'rejected', 'approved', 'cancelled'
      ))
  );

-- Allow one active sensitive request per teacher per sensitive field signature
DROP INDEX IF EXISTS campus_private.teacher_profile_one_active_revision_uq;

CREATE UNIQUE INDEX IF NOT EXISTS teacher_profile_one_active_per_field_uq
  ON campus_private.teacher_profile_revisions (profile_id, changed_sensitive_fields)
  WHERE revision_kind = 'sensitive_change_request'
    AND review_status IN ('draft', 'pending_review');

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
    IF NEW.review_status = 'pending_review' THEN
      -- Teacher editing a pending request creates an updated submission timestamp
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'submitted revision content and reviewed history are immutable'
    USING ERRCODE = '55000';
END;
$$;

-- Update RLS policy on teacher_profile_revisions so teachers can edit/cancel pending requests
DROP POLICY IF EXISTS profile_revisions_update_owner_or_admin
  ON campus_private.teacher_profile_revisions;

CREATE POLICY profile_revisions_update_owner_or_admin
  ON campus_private.teacher_profile_revisions
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    (campus_private.owns_teacher_profile(profile_id)
     AND revision_kind = 'sensitive_change_request'
     AND review_status IN ('draft', 'pending_review'))
    OR (campus_private.is_active_campus_admin(campus_id)
        AND NOT campus_private.owns_teacher_profile(profile_id)
        AND revision_kind = 'sensitive_change_request'
        AND review_status = 'pending_review')
  )
  WITH CHECK (
    (campus_private.owns_teacher_profile(profile_id)
     AND revision_kind = 'sensitive_change_request'
     AND review_status IN ('draft', 'pending_review', 'cancelled'))
    OR (campus_private.is_active_campus_admin(campus_id)
        AND NOT campus_private.owns_teacher_profile(profile_id)
        AND revision_kind = 'sensitive_change_request'
        AND review_status IN ('approved', 'rejected', 'changes_requested'))
  );

-- ============================================================================
-- 2. Controlled Account Closure Request & Review Lifecycle
-- ============================================================================

CREATE TABLE IF NOT EXISTS campus_private.account_closure_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  profile_id uuid REFERENCES campus_private.teacher_profiles(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('pending_review', 'cancelled', 'approved', 'rejected')),
  email_confirmed_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
  requested_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  reviewed_by uuid REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  reviewer_message text CHECK (reviewer_message IS NULL OR length(btrim(reviewer_message)) BETWEEN 1 AND 2000),
  request_id uuid NOT NULL UNIQUE,
  CONSTRAINT account_closure_no_self_approval_ck CHECK (reviewed_by IS NULL OR reviewed_by <> user_id),
  CONSTRAINT account_closure_state_consistency_ck CHECK (
    (status = 'pending_review' AND cancelled_at IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND reviewed_by IS NULL)
    OR (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS account_closure_one_pending_uq
  ON campus_private.account_closure_requests (user_id)
  WHERE status = 'pending_review';
CREATE INDEX IF NOT EXISTS account_closure_campus_pending_idx
  ON campus_private.account_closure_requests (campus_id, status, requested_at ASC);

ALTER TABLE campus_private.account_closure_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.account_closure_requests FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.account_closure_requests
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT SELECT, INSERT, UPDATE ON campus_private.account_closure_requests
  TO campusconnect_runtime;

CREATE POLICY account_closure_select_owner_or_admin
  ON campus_private.account_closure_requests
  FOR SELECT
  TO campusconnect_runtime
  USING (
    user_id = campus_private.current_actor_id()
    OR campus_private.is_active_campus_admin(campus_id)
  );

CREATE POLICY account_closure_insert_owner
  ON campus_private.account_closure_requests
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (
    user_id = campus_private.current_actor_id()
    AND campus_private.is_active_app_user(user_id)
    AND status = 'pending_review'
  );

CREATE POLICY account_closure_update_owner_or_admin
  ON campus_private.account_closure_requests
  FOR UPDATE
  TO campusconnect_runtime
  USING (
    status = 'pending_review'
    AND (
      user_id = campus_private.current_actor_id()
      OR (user_id <> campus_private.current_actor_id()
          AND campus_private.is_active_campus_admin(campus_id))
    )
  )
  WITH CHECK (
    (user_id = campus_private.current_actor_id() AND status = 'cancelled')
    OR (user_id <> campus_private.current_actor_id()
        AND campus_private.is_active_campus_admin(campus_id)
        AND reviewed_by = campus_private.current_actor_id()
        AND status IN ('approved', 'rejected'))
  );

-- ============================================================================
-- 3. Three-Owner Governance, Proposals, and Voting (2/3 & Unanimous)
-- ============================================================================

CREATE TABLE IF NOT EXISTS campus_private.project_owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 200),
  mfa_verified_at timestamptz,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended_recovery', 'departed', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campus_private.owner_governance_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_type text NOT NULL CHECK (proposal_type IN (
    'appoint_campus_admin', 'revoke_campus_admin',
    'add_owner', 'remove_owner', 'recover_owner', 'depart_owner'
  )),
  target_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  campus_id uuid REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  proposed_by_owner_id uuid NOT NULL REFERENCES campus_private.project_owners(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'approved', 'rejected', 'executed', 'frozen')),
  required_threshold text NOT NULL CHECK (required_threshold IN ('two_thirds', 'unanimous')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
  request_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE TABLE IF NOT EXISTS campus_private.owner_governance_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES campus_private.owner_governance_proposals(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES campus_private.project_owners(id) ON DELETE RESTRICT,
  vote text NOT NULL CHECK (vote IN ('approve', 'reject')),
  voted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT owner_governance_one_vote_uq UNIQUE (proposal_id, owner_id)
);

CREATE OR REPLACE FUNCTION campus_private.is_active_project_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = campus_private, pg_temp
AS $$
  SELECT campus_private.current_actor_id() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM campus_private.project_owners AS po
         JOIN campus_private.app_users AS u ON u.id = po.user_id
        WHERE po.user_id = campus_private.current_actor_id()
          AND po.status = 'active'
          AND u.account_status = 'active'
     );
$$;

REVOKE ALL ON FUNCTION campus_private.is_active_project_owner()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION campus_private.is_active_project_owner()
  TO campusconnect_runtime;

ALTER TABLE campus_private.project_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.project_owners FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.owner_governance_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.owner_governance_proposals FORCE ROW LEVEL SECURITY;
ALTER TABLE campus_private.owner_governance_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.owner_governance_votes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.project_owners,
  campus_private.owner_governance_proposals,
  campus_private.owner_governance_votes
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;

GRANT SELECT, INSERT, UPDATE ON campus_private.project_owners TO campusconnect_runtime;
GRANT SELECT, INSERT, UPDATE ON campus_private.owner_governance_proposals TO campusconnect_runtime;
GRANT SELECT, INSERT ON campus_private.owner_governance_votes TO campusconnect_runtime;

CREATE POLICY project_owners_select_owner
  ON campus_private.project_owners
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner());

CREATE POLICY project_owners_manage_owner
  ON campus_private.project_owners
  FOR ALL
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner())
  WITH CHECK (campus_private.is_active_project_owner());

CREATE POLICY owner_proposals_owner
  ON campus_private.owner_governance_proposals
  FOR ALL
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner())
  WITH CHECK (campus_private.is_active_project_owner());

CREATE POLICY owner_votes_owner
  ON campus_private.owner_governance_votes
  FOR ALL
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner())
  WITH CHECK (campus_private.is_active_project_owner());

-- ============================================================================
-- 4. Notification Events & Delivery History
-- ============================================================================

CREATE TABLE IF NOT EXISTS campus_private.notification_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES campus_private.app_users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'email_verification', 'registration_decision',
    'sensitive_request_submitted', 'sensitive_request_decided', 'sensitive_request_cancelled',
    'closure_submitted', 'closure_cancelled', 'closure_decided', 'governance_event'
  )),
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'in_app')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 300),
  body_preview text NOT NULL CHECK (length(btrim(body_preview)) BETWEEN 1 AND 2000),
  idempotency_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_events_recipient_idx
  ON campus_private.notification_events (recipient_user_id, created_at DESC);

ALTER TABLE campus_private.notification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.notification_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.notification_events
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT SELECT, INSERT ON campus_private.notification_events TO campusconnect_runtime;

CREATE POLICY notification_events_select_recipient
  ON campus_private.notification_events
  FOR SELECT
  TO campusconnect_runtime
  USING (recipient_user_id = campus_private.current_actor_id());

CREATE POLICY notification_events_insert_runtime
  ON campus_private.notification_events
  FOR INSERT
  TO campusconnect_runtime
  WITH CHECK (campus_private.current_actor_id() IS NOT NULL);
