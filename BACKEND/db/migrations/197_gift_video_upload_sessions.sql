-- ============================================================
-- Migration: 197_gift_video_upload_sessions
-- LocalGifts 1.0 section 7 (Video): server-side validation and processing, upload progress, authorized access, charge only when the video was
-- successfully processed and retained.
--
-- Videos used to be posted THROUGH the API server. The API runs as a serverless function whose request body is capped at about 4.5 MB, so
-- a real video (up to 100 MB) could not be uploaded in production. A video now goes straight from the browser to private storage through a
-- single-use signed upload link the server hands out (only to a signed-in customer or the owner of a checkout intent), and the server then
-- downloads and validates it before it counts. A row in gift_video_assets is therefore created BEFORE the file exists, with a status:
--   uploading : link issued, file not yet validated   (never charged, never usable on an order)
--   ready     : validated (MP4/MOV, H.264, up to 30 s / 100 MB, decodable) and kept   (the only status that counts for the EUR 0.99 fee)
--   failed    : rejected; the stored file was removed
-- Every existing row was validated by the old flow, so it becomes 'ready'. Safe to re-run.
-- ============================================================

ALTER TABLE gift_video_assets ALTER COLUMN size_bytes DROP NOT NULL;
ALTER TABLE gift_video_assets ALTER COLUMN duration_seconds DROP NOT NULL;
ALTER TABLE gift_video_assets ALTER COLUMN mime_type DROP NOT NULL;
ALTER TABLE gift_video_assets ALTER COLUMN validated_at DROP NOT NULL;
ALTER TABLE gift_video_assets ALTER COLUMN validated_at DROP DEFAULT;

ALTER TABLE gift_video_assets
  ADD COLUMN IF NOT EXISTS status            text NOT NULL DEFAULT 'ready' CHECK (status IN ('uploading', 'ready', 'failed')),
  ADD COLUMN IF NOT EXISTS storage_path      text,
  ADD COLUMN IF NOT EXISTS owner_intent_id   uuid,
  ADD COLUMN IF NOT EXISTS owner_customer_id uuid,
  ADD COLUMN IF NOT EXISTS error_code        text;

CREATE INDEX IF NOT EXISTS idx_gift_video_assets_owner_intent   ON gift_video_assets(owner_intent_id)   WHERE owner_intent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gift_video_assets_owner_customer ON gift_video_assets(owner_customer_id) WHERE owner_customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gift_video_assets_status         ON gift_video_assets(status, created_at);
