-- Add menu column to locations table
ALTER TABLE locations
ADD COLUMN IF NOT EXISTS menu jsonb NOT NULL DEFAULT '{"images":[],"pdf_url":null,"external_link":null}'::jsonb;

-- Create the 'location-menus' bucket (images + PDFs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'location-menus',
    'location-menus',
    true,
    10485760, -- 10MB in bytes
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
);

-- Allow public read access to files in the bucket
CREATE POLICY "Public Read Access"
ON storage.objects FOR SELECT
USING ( bucket_id = 'location-menus' );

-- Note: The service role bypasses RLS, so no policies are needed for INSERT/UPDATE/DELETE.
