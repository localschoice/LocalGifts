-- 232: A5 Gift translations during Admin review. Businesses write a Gift in their own language only; Admin adds / corrects the NL and
-- EN Gift text during the existing review and confirms it. A Gift is approved (and so can go LIVE) only with that confirmation.
-- A business edit of the Gift text clears it again. Idempotent.
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS translation_checked_at timestamptz;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS translation_checked_by uuid;
-- Gifts that are already LIVE were reviewed under the old rules: keep them live, mark them checked once.
UPDATE gifts SET translation_checked_at = COALESCE(updated_at, now()) WHERE translation_checked_at IS NULL AND status IN ('published', 'paused');
COMMENT ON COLUMN gifts.translation_checked_at IS 'A5: Admin confirmed the NL + EN Gift text during review. Cleared when the business edits Gift text.';
