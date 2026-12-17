-- Phase 6-2: the daily maintenance reaper must not lose its drain when an
-- inline reaper holds the shared advisory lock. The inline path keeps the lock
-- (p_respect_lock DEFAULT true); cron passes false and relies on the row locks
-- (FOR UPDATE SKIP LOCKED) plus claim leases for duplicate-free claims.

DROP FUNCTION private.expire_pending_attachments(integer);--> statement-breakpoint

CREATE OR REPLACE FUNCTION private.expire_pending_attachments(
  p_limit integer DEFAULT 50,
  p_respect_lock boolean DEFAULT true
)
RETURNS TABLE (storage_path text, size_bytes bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer;
BEGIN
  IF coalesce(p_respect_lock, true)
     AND NOT pg_try_advisory_xact_lock(hashtextextended('tcktr:attachment-reaper', 0)) THEN
    RETURN;
  END IF;

  v_limit := LEAST(GREATEST(coalesce(p_limit, 50), 1), 100);

  WITH stale AS (
    SELECT a.id
      FROM public.message_attachments a
     WHERE a.status = 'pending'
       AND a.created_at < now() - interval '24 hours'
     ORDER BY a.created_at ASC, a.id ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.message_attachments a
     SET status = 'expired'
    FROM stale
   WHERE a.id = stale.id;

  RETURN QUERY
  WITH claimable AS (
    SELECT a.id
      FROM public.message_attachments a
     WHERE a.status = 'expired'
       AND (a.reap_claimed_at IS NULL OR a.reap_claimed_at <= now())
     ORDER BY a.reap_attempts ASC, a.created_at ASC, a.id ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.message_attachments a
     SET reap_attempts = a.reap_attempts + 1,
         reap_claimed_at = now() + interval '5 minutes'
    FROM claimable
   WHERE a.id = claimable.id
  RETURNING a.storage_path, a.size_bytes;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION private.expire_pending_attachments(integer, boolean)
  FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.expire_pending_attachments(integer, boolean)
  TO tcktr_app;--> statement-breakpoint
