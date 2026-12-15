ALTER TABLE "message_attachments" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
UPDATE public.message_attachments
   SET verified_at = created_at
 WHERE status = 'available'
   AND verified_at IS NULL;
--> statement-breakpoint
DO $$
DECLARE
  v_org_violations integer;
  v_path_violations integer;
  v_author_violations integer;
BEGIN
  SELECT count(*) INTO v_org_violations
    FROM public.message_attachments a
   WHERE NOT EXISTS (
     SELECT 1 FROM public.organizations o WHERE o.id = a.organization_id
   );
  SELECT count(*) INTO v_path_violations
    FROM public.message_attachments a
   WHERE a.storage_path IS DISTINCT FROM a.id::text;
  SELECT count(*) INTO v_author_violations
    FROM public.message_attachments a
    LEFT JOIN public.messages m
      ON m.organization_id = a.organization_id
     AND m.id = a.message_id
   WHERE a.status = 'available'
     AND (
       m.id IS NULL
       OR m.organization_id IS DISTINCT FROM a.organization_id
       OR m.author_user_id IS DISTINCT FROM a.uploaded_by
     );
  IF v_org_violations > 0 OR v_path_violations > 0 OR v_author_violations > 0 THEN
    RAISE EXCEPTION
      'attachment lifecycle preflight failed: % missing organization reference(s), % storage path mismatch(es), % message-author mismatch(es)',
      v_org_violations, v_path_violations, v_author_violations
      USING ERRCODE = '23514';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_original_filename_check" CHECK (char_length(btrim("original_filename")) between 1 and 255);--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_available_verified_check" CHECK ("status" <> 'available' or "verified_at" is not null);--> statement-breakpoint
-- Storage bucket for attachments: private, 10 MB file limit, exact allowed MIME list.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'attachments',
  'attachments',
  false,
  10485760,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;
--> statement-breakpoint
-- P-6: signed-download/policy visibility helper for available attachments.
CREATE OR REPLACE FUNCTION private.can_access_attachment(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_object_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
        FROM public.message_attachments a
        JOIN public.messages m
          ON m.organization_id = a.organization_id
         AND m.id = a.message_id
       WHERE a.storage_path = p_object_name
         AND a.id::text = p_object_name
         AND a.status = 'available'
         AND (
           (m.visibility = 'public' AND private.can_view_ticket(m.ticket_id))
           OR (
             m.visibility = 'internal'
             AND private.is_active_staff(m.organization_id)
           )
         )
    );
$$;

-- P-18 (TQ-19 Branch B): narrow pending-path upload helper.
CREATE OR REPLACE FUNCTION private.can_upload_attachment(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_object_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
        FROM public.message_attachments a
       WHERE a.storage_path = p_object_name
         AND a.id::text = p_object_name
         AND a.status = 'pending'
         AND a.uploaded_by = private.current_user_id()
         AND a.created_at > now() - interval '24 hours'
         AND (
           private.is_active_staff(a.organization_id)
           OR private.is_active_customer(a.organization_id)
         )
    );
$$;

-- P-9: mark stale pending rows expired and list the oldest currently expired
-- rows for deletion; reclaim releases quota only after the storage delete.
CREATE OR REPLACE FUNCTION private.expire_pending_attachments()
RETURNS TABLE (storage_path text, size_bytes bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.message_attachments a
     SET status = 'expired'
   WHERE a.status = 'pending'
     AND a.created_at < now() - interval '24 hours';

  RETURN QUERY
    SELECT a.storage_path, a.size_bytes
      FROM public.message_attachments a
     WHERE a.status = 'expired'
     ORDER BY a.created_at ASC, a.id ASC
     LIMIT 50;
END;
$$;

CREATE OR REPLACE FUNCTION private.reclaim_expired_attachment(p_attachment_path text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid;
  v_id uuid;
BEGIN
  v_caller := private.current_user_id();

  UPDATE public.message_attachments a
     SET status = 'reclaimed'
   WHERE a.storage_path = p_attachment_path
     AND a.status = 'expired'
     AND (v_caller IS NULL OR a.uploaded_by = v_caller)
  RETURNING a.id INTO v_id;

  RETURN v_id IS NOT NULL;
END;
$$;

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

    SELECT m.id
      INTO v_message_id
      FROM public.messages m
     WHERE m.id = new.message_id
       AND m.organization_id = old.organization_id
       AND m.author_user_id = old.uploaded_by
     LIMIT 1;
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

-- P-17: only P-16 (nested, depth >= 2) or the trusted null-claims path may
-- change organizations.storage_used_bytes.
CREATE OR REPLACE FUNCTION private.protect_organization_storage_used_bytes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF new.storage_used_bytes IS DISTINCT FROM old.storage_used_bytes THEN
    IF private.current_user_id() IS NOT NULL AND pg_trigger_depth() <= 1 THEN
      RAISE EXCEPTION 'organization storage usage is maintained by attachments'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN new;
END;
$$;

CREATE TRIGGER message_attachments_enforce_lifecycle
  BEFORE INSERT OR UPDATE ON public.message_attachments
  FOR EACH ROW EXECUTE FUNCTION private.enforce_attachment_lifecycle();

CREATE TRIGGER organizations_protect_storage_used_bytes
  BEFORE UPDATE OF storage_used_bytes ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.protect_organization_storage_used_bytes();

-- Extend message_attachments_select so uploaders can load their own terminal
-- rows for idempotent remove/verify. Available rows keep ticket visibility.
DROP POLICY IF EXISTS message_attachments_select ON public.message_attachments;
CREATE POLICY message_attachments_select ON public.message_attachments
  FOR SELECT TO tcktr_app
  USING (
    (
      status IN ('pending', 'expired', 'reclaimed')
      AND uploaded_by = (SELECT private.current_user_id())
    )
    OR (
      status = 'available'
      AND EXISTS (
        SELECT 1
          FROM public.messages m
         WHERE m.organization_id = message_attachments.organization_id
           AND m.id = message_attachments.message_id
           AND (
             (
               m.visibility = 'public'
               AND (SELECT private.can_view_ticket(m.ticket_id))
             )
             OR (
               m.visibility = 'internal'
               AND (SELECT private.is_active_staff(m.organization_id))
             )
           )
      )
    )
  );

-- Storage object policies: private bucket with narrow authenticated access.
DROP POLICY IF EXISTS storage_attachments_select ON storage.objects;
CREATE POLICY storage_attachments_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'attachments'
    AND private.can_access_attachment(name)
  );

DROP POLICY IF EXISTS storage_attachments_insert ON storage.objects;
CREATE POLICY storage_attachments_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attachments'
    AND private.can_upload_attachment(name)
  );

-- Grants: schema private USAGE is required by the storage object policies and
-- is guarded by the gate allowlist; only P-6 and P-18 get authenticated EXECUTE.
GRANT USAGE ON SCHEMA private TO authenticated;

REVOKE ALL ON FUNCTION private.can_access_attachment(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_attachment(text)
  TO tcktr_app, authenticated;

REVOKE ALL ON FUNCTION private.can_upload_attachment(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_upload_attachment(text)
  TO tcktr_app, authenticated;

REVOKE ALL ON FUNCTION private.expire_pending_attachments()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.expire_pending_attachments() TO tcktr_app;

REVOKE ALL ON FUNCTION private.reclaim_expired_attachment(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.reclaim_expired_attachment(text) TO tcktr_app;

REVOKE ALL ON FUNCTION private.enforce_attachment_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.enforce_attachment_lifecycle() TO tcktr_app;

REVOKE ALL ON FUNCTION private.protect_organization_storage_used_bytes()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.protect_organization_storage_used_bytes() TO tcktr_app;
