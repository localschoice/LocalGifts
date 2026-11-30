-- 247_refund_fees_review_invites.sql
-- Client confirmed answers, 30 Nov 2026 (LocalGifts_Confirmed_Answers.pdf).
--
-- 1. Answer 8 (refund amounts): a standard refund now also returns the paid video fee (unless the video was delivered with the Gift Reveal)
--    and the extra payment costs (no payment or cancellation fee may be charged). gift_refund_attempts records each part, next to the
--    Gift service columns of migration 246, so the business payout is never charged for LocalGifts' fees
--    (gift_instances.refunded_amount_cents keeps counting the Gift value only).
-- 2. Answer 5 (review invitations): an invitation after the 1st successful redemption, and again after the 3rd, 5th, ... of a Gift used in
--    parts. gift_reviews keeps one row per Gift; invite_due_at is the moment the current invitation became due (the email follows after the
--    usual delay) and is reset on each new invitation redemption.
-- 3. Answer 12 (scheduled delivery): the status reads "Gepland" in Dutch. Four LG CMS rows still said "Ingepland"; the CMS overrides the app.
--
-- Safe to re-run. The backend works without these columns until they exist (fees are then folded into service_fee_cents; only the first
-- review invitation is sent, its delay counted from created_at).

ALTER TABLE gift_refund_attempts
  ADD COLUMN IF NOT EXISTS video_fee_cents int NOT NULL DEFAULT 0 CHECK (video_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS retained_video_fee_cents int CHECK (retained_video_fee_cents IS NULL OR retained_video_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS payment_fee_cents int NOT NULL DEFAULT 0 CHECK (payment_fee_cents >= 0);

COMMENT ON COLUMN gift_refund_attempts.video_fee_cents IS 'Part of amount_cents that is the video fee (returned because the video was not delivered with the Gift Reveal).';
COMMENT ON COLUMN gift_refund_attempts.retained_video_fee_cents IS 'Video fee LocalGifts kept on this refund (video delivered). NULL for refunds from before migration 247.';
COMMENT ON COLUMN gift_refund_attempts.payment_fee_cents IS 'Part of amount_cents that is the extra payment costs paid at checkout (always returned, client answer 8).';

ALTER TABLE gift_reviews ADD COLUMN IF NOT EXISTS invite_due_at timestamptz;

-- Rows from before this migration keep created_at as their delay basis (as the backend used until now). Every such row belongs to a Gift
-- that was already used, so an unsent invitation on it is still an invitation after a redemption.
UPDATE gift_reviews SET invite_due_at = created_at WHERE invite_due_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_gift_reviews_invite_due ON gift_reviews(invite_due_at) WHERE invite_sent_at IS NULL AND submitted_at IS NULL;

COMMENT ON COLUMN gift_reviews.invite_due_at IS 'When the current review invitation became due (1st, 3rd, 5th, ... successful redemption; client answer 5, 30 Nov 2026).';

UPDATE lg_cms_content SET value = 'Gepland', updated_by = 'migration 247'
  WHERE locale = 'nl' AND key IN ('journey.scheduled', 'checkout.thankyou.status_scheduled', 'given.tabs.scheduled') AND value = 'Ingepland';
UPDATE lg_cms_content SET value = 'gepland', updated_by = 'migration 247'
  WHERE locale = 'nl' AND key = 'given.scheduled' AND value = 'ingepland';
