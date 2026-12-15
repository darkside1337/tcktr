-- S-08 audit follow-up (SQL-only):
-- 1. P-16 per-message bind race: lock the message row before the count/size
--    checks so concurrent binds to one message serialize.
-- 2. Reconcile organizations.storage_used_bytes with held attachment rows
--    (pending, available, expired) using the trusted postgres migration path.
-- P-16: attachment lifecycle and quota accounting trigger.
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

  -- Claimed callers may only mutate rows they uploaded; null claims is the
  -- trusted fixture/reaper path (structural and quota checks still run).
  IF v_caller IS NOT NULL AND old.uploaded_by IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'attachment changes must be performed by the uploader'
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

    SELECT count(*)
      INTO v_count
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

    SELECT coalesce(sum(a.size_bytes), 0)
      INTO v_total
      FROM public.message_attachments a
     WHERE a.organization_id = old.organization_id
       AND a.message_id = new.message_id
       AND a.status = 'available'
       AND a.id <> old.id;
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
  END IF;

  RAISE EXCEPTION 'attachment status transition is not allowed'
    USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- Quota reconciliation is idempotent: rows that already hold exactly the sum
-- of their pending/available/expired attachments are left untouched.
UPDATE public.organizations o
   SET storage_used_bytes = COALESCE((
     SELECT sum(a.size_bytes)
       FROM public.message_attachments a
      WHERE a.organization_id = o.id
        AND a.status IN ('pending', 'available', 'expired')
   ), 0)
 WHERE o.storage_used_bytes IS DISTINCT FROM COALESCE((
   SELECT sum(a.size_bytes)
     FROM public.message_attachments a
    WHERE a.organization_id = o.id
      AND a.status IN ('pending', 'available', 'expired')
 ), 0);
