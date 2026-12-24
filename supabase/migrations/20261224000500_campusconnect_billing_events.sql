-- CampusConnect — Idempotent Razorpay billing webhook ledger & status engine.
-- Keeps FORCE RLS intact. Only the HMAC-verified webhook handler may set
-- transaction-local `app.billing_webhook_authorized = 'true'` to record events
-- and transition tenant subscription_status without ever deleting college data.

CREATE TABLE IF NOT EXISTS campus_private.billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_event_id text NOT NULL UNIQUE CHECK (length(btrim(razorpay_event_id)) BETWEEN 1 AND 200),
  campus_id uuid REFERENCES campus_private.campuses(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 120),
  amount_paise integer CHECK (amount_paise IS NULL OR amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (length(btrim(currency)) BETWEEN 3 AND 10),
  applied_status text CHECK (applied_status IS NULL OR applied_status IN (
    'trialing', 'active', 'past_due', 'grace_readonly', 'suspended'
  )),
  payload_summary jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payload_summary) = 'object'),
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_events_campus_time_idx
  ON campus_private.billing_events (campus_id, received_at DESC);

ALTER TABLE campus_private.billing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_private.billing_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON campus_private.billing_events
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
GRANT SELECT ON campus_private.billing_events TO campusconnect_runtime;

DROP POLICY IF EXISTS billing_events_select_owner ON campus_private.billing_events;
CREATE POLICY billing_events_select_owner
  ON campus_private.billing_events
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner());

CREATE OR REPLACE FUNCTION campus_private.apply_razorpay_billing_event(
  p_event_id text,
  p_event_type text,
  p_campus_slug text DEFAULT NULL,
  p_campus_id uuid DEFAULT NULL,
  p_amount_paise integer DEFAULT NULL,
  p_currency text DEFAULT 'INR',
  p_target_status text DEFAULT NULL,
  p_summary jsonb DEFAULT '{}'::jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_resolved_campus_id uuid;
  v_inserted_id uuid;
BEGIN
  IF NULLIF(current_setting('app.billing_webhook_authorized', true), '') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'billing webhook authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_campus_id IS NOT NULL THEN
    SELECT id INTO v_resolved_campus_id
      FROM campus_private.campuses
     WHERE id = p_campus_id
     LIMIT 1;
  ELSIF p_campus_slug IS NOT NULL AND length(btrim(p_campus_slug)) > 0 THEN
    SELECT id INTO v_resolved_campus_id
      FROM campus_private.campuses
     WHERE slug = lower(btrim(p_campus_slug))
     LIMIT 1;
  END IF;

  -- Idempotent insert: duplicate deliveries return 'duplicate' without mutating state.
  INSERT INTO campus_private.billing_events (
    razorpay_event_id, campus_id, event_type, amount_paise, currency,
    applied_status, payload_summary
  ) VALUES (
    left(btrim(p_event_id), 200),
    v_resolved_campus_id,
    left(btrim(p_event_type), 120),
    p_amount_paise,
    upper(COALESCE(NULLIF(btrim(p_currency), ''), 'INR')),
    p_target_status,
    COALESCE(p_summary, '{}'::jsonb)
  )
  ON CONFLICT (razorpay_event_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN 'duplicate';
  END IF;

  IF v_resolved_campus_id IS NOT NULL AND p_target_status IS NOT NULL THEN
    UPDATE campus_private.campuses
       SET subscription_status = p_target_status,
           is_active = CASE WHEN p_target_status = 'active' THEN true ELSE is_active END,
           updated_at = now()
     WHERE id = v_resolved_campus_id;

    INSERT INTO campus_private.admin_audit_events (
      actor_user_id, campus_id, action, entity_type, entity_id,
      request_id, after_data, reason
    ) VALUES (
      NULL,
      v_resolved_campus_id,
      'taxonomy_changed',
      'campus',
      v_resolved_campus_id,
      gen_random_uuid(),
      jsonb_build_object(
        'event', 'billing_webhook_applied',
        'razorpay_event_id', left(btrim(p_event_id), 200),
        'event_type', left(btrim(p_event_type), 120),
        'subscription_status', p_target_status,
        'amount_paise', p_amount_paise
      ),
      'Automated Razorpay subscription status update'
    );
  END IF;

  RETURN 'processed';
END;
$$;

REVOKE ALL ON FUNCTION campus_private.apply_razorpay_billing_event(
  text, text, text, uuid, integer, text, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;

GRANT EXECUTE ON FUNCTION campus_private.apply_razorpay_billing_event(
  text, text, text, uuid, integer, text, text, jsonb
) TO campusconnect_runtime;
