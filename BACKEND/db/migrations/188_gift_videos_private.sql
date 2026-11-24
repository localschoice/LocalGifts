-- ============================================================
-- Migration: 188_gift_videos_private
-- #52 client answer 10 (19 Oct 2026): "Use secure private storage, appropriate privacy controls." Videos are a personal memory and are NEVER
-- deleted automatically (not after redemption, not after the Gift expires).
--
-- The gift-videos bucket becomes PRIVATE and the public read policy (migration 170) is removed. From now on a video only plays through a
-- time-limited signed link that the server makes when the story is served (buyer preview: GET /api/lg/checkout/intent/:id/video-playback or
-- the upload response; recipient: the reveal response). The stored URLs (gift_video_assets.url, story snapshots) stay as the video's identity.
--
-- !! APPLY THIS ONLY TOGETHER WITH the backend + frontend release that signs the links. The database is shared: until that release is live,
-- the running app still plays the old public links, and they stop working the moment this migration is applied. !!
-- Safe to re-run.
-- ============================================================

UPDATE storage.buckets SET public = false WHERE id = 'gift-videos';
DROP POLICY IF EXISTS "gift_videos_public_read" ON storage.objects;
