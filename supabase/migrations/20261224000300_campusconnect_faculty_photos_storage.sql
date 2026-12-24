-- CampusConnect — Faculty Photos Storage bucket & strict per-user RLS.
-- Zero service_role key required: authenticated teachers upload strictly into
-- their own `{auth.uid()}/{profile_id}/{uuid}.{ext}` prefix, enforced by
-- Supabase Storage RLS and server-side MIME/size limits.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'faculty-photos',
  'faculty-photos',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Clean idempotent policies on storage.objects
DROP POLICY IF EXISTS faculty_photos_public_read ON storage.objects;
DROP POLICY IF EXISTS faculty_photos_owner_insert ON storage.objects;
DROP POLICY IF EXISTS faculty_photos_owner_update ON storage.objects;
DROP POLICY IF EXISTS faculty_photos_owner_delete ON storage.objects;

CREATE POLICY faculty_photos_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'faculty-photos');

CREATE POLICY faculty_photos_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'faculty-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY faculty_photos_owner_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'faculty-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'faculty-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY faculty_photos_owner_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'faculty-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );
