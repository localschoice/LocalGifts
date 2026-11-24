-- ============================================================
-- Migration: 170_video_messages
-- Feature 11: Video Message
-- Allows buyers to optionally upload a video message (max 30 seconds)
-- when sending a Gift or LG Card to someone else.
-- ============================================================

-- ─── 1. Storage bucket for video messages ───────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gift-videos',
  'gift-videos',
  true,
  52428800, -- 50MB
  ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v', 'video/ogg']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- Public read access policy for gift-videos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'storage' 
      AND tablename = 'objects' 
      AND policyname = 'gift_videos_public_read'
  ) THEN
    CREATE POLICY "gift_videos_public_read"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'gift-videos');
  END IF;
END $$;

-- ─── 2. Add video_message_url column ─────────────────────────
ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS video_message_url text;

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS video_message_url text;

ALTER TABLE lg_cards
  ADD COLUMN IF NOT EXISTS video_message_url text;
