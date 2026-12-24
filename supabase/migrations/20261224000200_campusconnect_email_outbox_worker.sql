-- CampusConnect — Email Outbox Worker columns & least-privilege RPC helpers.
-- Keeps FORCE RLS on campus_private.notification_events while allowing the
-- secret-protected backend worker to claim due email rows safely with
-- FOR UPDATE SKIP LOCKED and record sent/retry/failed status with backoff.

ALTER TABLE campus_private.notification_events
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS last_error text;

CREATE INDEX IF NOT EXISTS notification_events_queued_due_idx
  ON campus_private.notification_events (next_attempt_at, created_at)
  WHERE channel = 'email' AND status = 'queued';

-- Claim a bounded batch of due queued email notifications.
-- Only callable when the transaction explicitly sets app.worker_authorized='true'
-- (done exclusively by POST /api/v1/internal/notifications/dispatch after
-- verifying INTERNAL_WORKER_SECRET with constant-time comparison).
CREATE OR REPLACE FUNCTION campus_private.claim_email_notifications(
  p_batch_size integer DEFAULT 20,
  p_lease_seconds integer DEFAULT 120
)
RETURNS TABLE (
  id uuid,
  recipient_email text,
  subject text,
  body_preview text,
  idempotency_key uuid,
  attempt_count integer,
  max_attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_batch_size, 20), 100));
  v_lease integer := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
BEGIN
  IF NULLIF(current_setting('app.worker_authorized', true), '') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'notification worker authorization required'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH due AS (
    SELECT ne.id
      FROM campus_private.notification_events AS ne
     WHERE ne.channel = 'email'
       AND ne.status = 'queued'
       AND ne.next_attempt_at <= now()
       AND (ne.locked_until IS NULL OR ne.locked_until < now())
     ORDER BY ne.next_attempt_at ASC, ne.created_at ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE campus_private.notification_events AS ne
       SET locked_until = now() + make_interval(secs => v_lease),
           attempt_count = ne.attempt_count + 1
      FROM due
     WHERE ne.id = due.id
    RETURNING ne.id, ne.recipient_user_id, ne.subject, ne.body_preview,
              ne.idempotency_key, ne.attempt_count, ne.max_attempts
  )
  SELECT c.id,
         au.email::text AS recipient_email,
         c.subject,
         c.body_preview,
         c.idempotency_key,
         c.attempt_count,
         c.max_attempts
    FROM claimed AS c
    LEFT JOIN auth.users AS au ON au.id = c.recipient_user_id;
END;
$$;

-- Record delivery outcome with exponential backoff on transient failures.
CREATE OR REPLACE FUNCTION campus_private.complete_email_notification(
  p_id uuid,
  p_success boolean,
  p_provider_message_id text DEFAULT NULL,
  p_error text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_status text;
BEGIN
  IF NULLIF(current_setting('app.worker_authorized', true), '') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'notification worker authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_success THEN
    UPDATE campus_private.notification_events
       SET status = 'sent',
           sent_at = now(),
           locked_until = NULL,
           provider_message_id = NULLIF(left(btrim(COALESCE(p_provider_message_id, '')), 200), ''),
           last_error = NULL
     WHERE id = p_id
    RETURNING status INTO v_new_status;
  ELSE
    UPDATE campus_private.notification_events
       SET status = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'queued' END,
           locked_until = NULL,
           next_attempt_at = CASE
             WHEN attempt_count >= max_attempts THEN next_attempt_at
             ELSE now() + make_interval(mins => (power(2, LEAST(attempt_count, 6)))::integer)
           END,
           last_error = NULLIF(left(btrim(COALESCE(p_error, 'delivery_failed')), 500), '')
     WHERE id = p_id
    RETURNING status INTO v_new_status;
  END IF;

  RETURN COALESCE(v_new_status, 'missing');
END;
$$;

REVOKE ALL ON FUNCTION campus_private.claim_email_notifications(integer, integer)
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;
REVOKE ALL ON FUNCTION campus_private.complete_email_notification(uuid, boolean, text, text)
  FROM PUBLIC, anon, authenticated, service_role, campusconnect_directory_reader;

GRANT EXECUTE ON FUNCTION campus_private.claim_email_notifications(integer, integer)
  TO campusconnect_runtime;
GRANT EXECUTE ON FUNCTION campus_private.complete_email_notification(uuid, boolean, text, text)
  TO campusconnect_runtime;
