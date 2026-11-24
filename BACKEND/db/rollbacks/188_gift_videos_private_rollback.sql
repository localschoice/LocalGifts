-- Rollback of 188_gift_videos_private: makes the gift-videos bucket PUBLIC again and restores the public read policy from migration 170.
-- Use it if 188 was applied before the release that signs the video links is live (old links stop playing while the bucket is private).
UPDATE storage.buckets SET public = true WHERE id = 'gift-videos';
DROP POLICY IF EXISTS "gift_videos_public_read" ON storage.objects;
CREATE POLICY "gift_videos_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'gift-videos');
