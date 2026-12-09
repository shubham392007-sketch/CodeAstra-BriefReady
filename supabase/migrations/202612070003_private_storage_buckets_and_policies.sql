-- BriefReady Phase 1 Migration 3:
-- Private Supabase Storage Buckets & Hardened Ownership / Traversal RLS Policies.

-- 1. Ensure private buckets exist with explicit size & MIME allowlists
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'briefready-originals',
  'briefready-originals',
  FALSE,
  26214400, -- 25 MB
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'briefready-generated',
  'briefready-generated',
  FALSE,
  52428800, -- 50 MB
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/markdown',
    'text/plain',
    'application/json'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Replace storage.objects policies with hardened user-scoped + traversal-safe policies
-- Path convention enforced:
--   briefready-originals/{user_id}/{project_id}/{file_id}/{filename}
--   briefready-generated/{user_id}/{project_id}/{document_id}/.../{filename}
-- Therefore array_length(storage.foldername(name), 1) >= 3 and foldername[1] = auth.uid()::text.

DROP POLICY IF EXISTS "storage_originals_owner_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_originals_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_originals_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_originals_owner_delete" ON storage.objects;

DROP POLICY IF EXISTS "briefready_private_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_update" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_delete" ON storage.objects;

CREATE POLICY "briefready_private_storage_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
  );

CREATE POLICY "briefready_private_storage_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
  );

CREATE POLICY "briefready_private_storage_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
  )
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
  );

CREATE POLICY "briefready_private_storage_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
  );

-- ============================================================================
-- ROLLBACK GUIDANCE:
--   DROP POLICY IF EXISTS "briefready_private_storage_select" ON storage.objects;
--   DROP POLICY IF EXISTS "briefready_private_storage_insert" ON storage.objects;
--   DROP POLICY IF EXISTS "briefready_private_storage_update" ON storage.objects;
--   DROP POLICY IF EXISTS "briefready_private_storage_delete" ON storage.objects;
-- ============================================================================
