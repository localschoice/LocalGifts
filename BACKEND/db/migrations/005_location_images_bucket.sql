-- Create the 'location-images' bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'location-images',
    'location-images',
    true,
    5242880, -- 5MB in bytes
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
);

-- Allow public read access to files in the bucket
CREATE POLICY "Public Read Access"
ON storage.objects FOR SELECT
USING ( bucket_id = 'location-images' );

-- Note: The service role bypasses RLS, so no policies are needed for INSERT/UPDATE/DELETE.
