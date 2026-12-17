-- Phase 5-3 / Finding 4: bounded, claim-based attachment reaper bookkeeping.
-- Lifecycle states and quota release semantics are unchanged.

ALTER TABLE "message_attachments"
  ADD COLUMN "reap_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "message_attachments"
  ADD COLUMN "reap_claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message_attachments"
  ADD CONSTRAINT "message_attachments_reap_attempts_check"
  CHECK ("reap_attempts" >= 0);--> statement-breakpoint

CREATE INDEX "message_attachments_reap_idx"
  ON "message_attachments" ("reap_attempts", "created_at", "id")
  WHERE "status" = 'expired';--> statement-breakpoint

-- P-16: latest lifecycle trigger body (20261215230000_attachment_lifecycle_simplify)
-- plus reaper bookkeeping guards and the expired->expired bookkeeping branch.
CREATE OR REPLACE FUNCTION private.enforce_attachment_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid;
  v_organization_id uuid;
  v_message_id uuid;
  v_count integer;
  v_total bigint;
  v_delta bigint;
BEGIN
  v_caller := private.current_user_id();

  IF TG_OP = 'INSERT' THEN
    IF new.status IS DISTINCT FROM 'pending'
       OR new.message_id IS NOT NULL
       OR new.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'attachments must start pending without a message or verification'
        USING ERRCODE = '23514';
    END IF;

    IF new.storage_path IS DISTINCT FROM new.id::text THEN
      RAISE EXCEPTION 'attachment storage path must equal its id'
        USING ERRCODE = '23514';
    END IF;

    IF new.reap_attempts IS DISTINCT FROM 0
       OR new.reap_claimed_at IS NOT NULL THEN
      RAISE EXCEPTION 'attachment reaper state must start empty'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- UPDATE: identity, metadata and creation time are immutable.
    IF new.id IS DISTINCT FROM old.id
       OR new.organization_id IS DISTINCT FROM old.organization_id
       OR new.uploaded_by IS DISTINCT FROM old.uploaded_by
       OR new.storage_path IS DISTINCT FROM old.storage_path
       OR new.original_filename IS DISTINCT FROM old.original_filename
       OR new.content_type IS DISTINCT FROM old.content_type
       OR new.created_at IS DISTINCT FROM old.created_at THEN
      RAISE EXCEPTION 'attachment identity, metadata and creation time are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF new.message_id IS DISTINCT FROM old.message_id
       AND NOT (
         old.status = 'pending'
         AND new.status = 'available'
         AND old.message_id IS NULL
         AND new.message_id IS NOT NULL
       ) THEN
      RAISE EXCEPTION 'attachment message binding is immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF new.original_filename IS NULL
     OR char_length(btrim(new.original_filename)) < 1
     OR char_length(btrim(new.original_filename)) > 255 THEN
    RAISE EXCEPTION 'attachment filename must be 1 to 255 characters'
      USING ERRCODE = '23514';
  END IF;

  IF new.content_type IS NULL OR new.content_type NOT IN (
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown'
  ) THEN
    RAISE EXCEPTION 'attachment content type is not allowed'
      USING ERRCODE = '23514';
  END IF;

  IF new.size_bytes IS NULL
     OR new.size_bytes <= 0
     OR new.size_bytes > 10485760 THEN
    RAISE EXCEPTION 'attachment size must be between 1 byte and 10 MB'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_caller IS NOT NULL AND new.uploaded_by IS DISTINCT FROM v_caller THEN
      RAISE EXCEPTION 'attachment uploader must be the caller'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.organizations o
       SET storage_used_bytes = o.storage_used_bytes + new.size_bytes
     WHERE o.id = new.organization_id
       AND o.storage_used_bytes + new.size_bytes <= 524288000
    RETURNING o.id INTO v_organization_id;

    IF v_organization_id IS NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.organizations o WHERE o.id = new.organization_id
      ) THEN
        RAISE EXCEPTION 'attachment organization does not exist'
          USING ERRCODE = '23503';
      END IF;
      RAISE EXCEPTION 'attachment quota exceeded'
        USING ERRCODE = '53000';
    END IF;

    RETURN new;
  END IF;

  -- Claimed callers may only mutate rows they uploaded; null claims is the
  -- trusted fixture/reaper path (structural and quota checks still run).
  IF v_caller IS NOT NULL AND old.uploaded_by IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'attachment changes must be performed by the uploader'
      USING ERRCODE = '23514';
  END IF;

  IF v_caller IS NOT NULL
     AND (new.reap_attempts IS DISTINCT FROM old.reap_attempts
          OR new.reap_claimed_at IS DISTINCT FROM old.reap_claimed_at) THEN
    RAISE EXCEPTION 'attachment reaper state is maintained by the reaper'
      USING ERRCODE = '23514';
  END IF;

  IF old.status = 'pending' AND new.status = 'pending' THEN
    IF new.message_id IS NOT NULL THEN
      RAISE EXCEPTION 'pending attachment cannot have a message'
        USING ERRCODE = '23514';
    END IF;

    IF new.size_bytes > old.size_bytes THEN
      RAISE EXCEPTION 'pending attachment size cannot grow'
        USING ERRCODE = '23514';
    END IF;

    IF old.verified_at IS NOT NULL
       AND new.verified_at IS DISTINCT FROM old.verified_at THEN
      RAISE EXCEPTION 'attachment verified time is immutable once set'
        USING ERRCODE = '23514';
    END IF;

    IF new.size_bytes < old.size_bytes THEN
      v_delta := old.size_bytes - new.size_bytes;
      UPDATE public.organizations o
         SET storage_used_bytes = o.storage_used_bytes - v_delta
       WHERE o.id = old.organization_id
         AND o.storage_used_bytes >= v_delta
      RETURNING o.id INTO v_organization_id;
      IF v_organization_id IS NULL THEN
        RAISE EXCEPTION 'organization storage accounting invariant violated'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    RETURN new;
  ELSIF old.status = 'pending' AND new.status = 'available' THEN
    IF new.message_id IS NULL THEN
      RAISE EXCEPTION 'available attachment requires a message'
        USING ERRCODE = '23514';
    END IF;

    IF old.verified_at IS NULL
       OR new.verified_at IS DISTINCT FROM old.verified_at THEN
      RAISE EXCEPTION 'attachment must be verified before binding'
        USING ERRCODE = '23514';
    END IF;

    IF new.size_bytes IS DISTINCT FROM old.size_bytes THEN
      RAISE EXCEPTION 'attachment size cannot change when binding'
        USING ERRCODE = '23514';
    END IF;

    IF old.created_at <= now() - interval '24 hours' THEN
      RAISE EXCEPTION 'attachment upload has expired'
        USING ERRCODE = '23514';
    END IF;

    -- P-16 follow-up: lock the target message row before counting siblings so
    -- concurrent binds to the same message serialize and cannot both pass.
    SELECT m.id
      INTO v_message_id
      FROM public.messages m
     WHERE m.id = new.message_id
       AND m.organization_id = old.organization_id
       AND m.author_user_id = old.uploaded_by
     LIMIT 1
     FOR UPDATE;
    IF v_message_id IS NULL THEN
      RAISE EXCEPTION 'attachment message must be in the same organization and authored by the uploader'
        USING ERRCODE = '23514';
    END IF;

    SELECT count(*), coalesce(sum(a.size_bytes), 0)
      INTO v_count, v_total
      FROM public.message_attachments a
     WHERE a.organization_id = old.organization_id
       AND a.message_id = new.message_id
       AND a.status = 'available'
       AND a.id <> old.id;
    IF v_count >= 5 THEN
      RAISE EXCEPTION 'attachment count limit exceeded'
        USING ERRCODE = '23514',
              CONSTRAINT = 'message_attachments_count_limit';
    END IF;

    IF v_total + new.size_bytes > 26214400 THEN
      RAISE EXCEPTION 'attachment total size exceeded'
        USING ERRCODE = '23514',
              CONSTRAINT = 'message_attachments_total_size_limit';
    END IF;

    RETURN new;
  ELSIF old.status = 'pending' AND new.status = 'expired' THEN
    IF new.message_id IS NOT NULL
       OR new.size_bytes IS DISTINCT FROM old.size_bytes
       OR new.verified_at IS DISTINCT FROM old.verified_at THEN
      RAISE EXCEPTION 'invalid pending to expired transition'
        USING ERRCODE = '23514';
    END IF;
    RETURN new;
  ELSIF old.status = 'expired' AND new.status = 'reclaimed' THEN
    IF new.message_id IS NOT NULL
       OR new.size_bytes IS DISTINCT FROM old.size_bytes
       OR new.verified_at IS DISTINCT FROM old.verified_at THEN
      RAISE EXCEPTION 'invalid expired to reclaimed transition'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.organizations o
       SET storage_used_bytes = o.storage_used_bytes - old.size_bytes
     WHERE o.id = old.organization_id
       AND o.storage_used_bytes >= old.size_bytes
    RETURNING o.id INTO v_organization_id;
    IF v_organization_id IS NULL THEN
      RAISE EXCEPTION 'organization storage accounting invariant violated'
        USING ERRCODE = '23514';
    END IF;

    RETURN new;
  ELSIF old.status = 'expired' AND new.status = 'expired' THEN
    IF new.reap_attempts IS NOT DISTINCT FROM old.reap_attempts
       AND new.reap_claimed_at IS NOT DISTINCT FROM old.reap_claimed_at THEN
      RAISE EXCEPTION 'attachment status transition is not allowed'
        USING ERRCODE = '23514';
    END IF;

    IF new.message_id IS NOT NULL
       OR new.size_bytes IS DISTINCT FROM old.size_bytes
       OR new.verified_at IS DISTINCT FROM old.verified_at THEN
      RAISE EXCEPTION 'invalid expired attachment update'
        USING ERRCODE = '23514';
    END IF;

    RETURN new;
  END IF;

  RAISE EXCEPTION 'attachment status transition is not allowed'
    USING ERRCODE = '23514';
END;
$$;--> statement-breakpoint

DROP FUNCTION private.expire_pending_attachments();--> statement-breakpoint

CREATE OR REPLACE FUNCTION private.expire_pending_attachments(p_limit integer DEFAULT 50)
RETURNS TABLE (storage_path text, size_bytes bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('tcktr:attachment-reaper', 0)) THEN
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

CREATE OR REPLACE FUNCTION private.release_expired_attachment_claim(p_attachment_path text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated integer;
BEGIN
  IF private.current_user_id() IS NOT NULL THEN
    RAISE EXCEPTION 'only the trusted reaper may release attachment claims'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.message_attachments a
     SET reap_claimed_at = NULL
   WHERE a.storage_path = p_attachment_path
     AND a.status = 'expired'
     AND a.reap_claimed_at IS NOT NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION private.expire_pending_attachments(integer)
  FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.expire_pending_attachments(integer)
  TO tcktr_app;--> statement-breakpoint

REVOKE ALL ON FUNCTION private.release_expired_attachment_claim(text)
  FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.release_expired_attachment_claim(text)
  TO tcktr_app;
