-- Owner-approved post-plan amendment: direct authenticated browser-to-Storage
-- uploads with the user's session JWT instead of stateless signed-upload URLs.
-- The INSERT policy re-checks the pending reservation, exact path, owner, TTL,
-- and (when Storage supplies metadata) actual size/MIME at upload check time.

DROP POLICY IF EXISTS storage_attachments_insert ON storage.objects;

DROP FUNCTION IF EXISTS private.can_upload_attachment(text);

CREATE OR REPLACE FUNCTION private.can_upload_attachment(
  p_object_name text,
  p_size bigint,
  p_mimetype text
)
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
         AND (p_size IS NULL OR p_size <= a.size_bytes)
         AND (
           p_mimetype IS NULL
           OR split_part(lower(p_mimetype), ';', 1) = lower(a.content_type)
         )
    );
$$;

REVOKE ALL ON FUNCTION private.can_upload_attachment(text, bigint, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_upload_attachment(text, bigint, text)
  TO tcktr_app, authenticated;

CREATE POLICY storage_attachments_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attachments'
    AND private.can_upload_attachment(
      name,
      CASE
        WHEN (metadata ->> 'size') ~ '^[0-9]+$' THEN (metadata ->> 'size')::bigint
        ELSE NULL
      END,
      metadata ->> 'mimetype'
    )
  );

-- Cleanup helper: return the subset of supplied object names that have no live
-- attachment row (pending/available/expired). Reclaimed rows are released rows,
-- so any object still at their path is also an orphan. Trusted maintenance path
-- only (tcktr_app execute), no caller identity needed.
CREATE OR REPLACE FUNCTION private.attachment_orphan_paths(p_paths text[])
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(p.path ORDER BY p.path), '{}'::text[])
    FROM unnest(p_paths) AS p(path)
   WHERE p.path IS NOT NULL
     AND p.path <> ''
     AND NOT EXISTS (
       SELECT 1
         FROM public.message_attachments a
        WHERE a.storage_path = p.path
          AND a.status IN ('pending', 'available', 'expired')
     );
$$;

REVOKE ALL ON FUNCTION private.attachment_orphan_paths(text[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.attachment_orphan_paths(text[])
  TO tcktr_app;
