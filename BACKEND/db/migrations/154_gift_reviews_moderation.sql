-- Migration: 154_gift_reviews_moderation
--
-- Pre-launch QA fix (point 42, "Review attribution + moderation"): attribution
-- (a review already correctly ties to its gift_instance -> gift and
-- location_id) was already real, but Admin had NO way to handle obvious
-- abuse/spam in a submitted review — services/admin.lg.service.js:listReviews
-- was, and every other reader of gift_reviews still is, fully read-only.
-- Adds a minimal, real hide/unhide moderation capability rather than a
-- delete (deleting a submitted review would also silently free up its
-- gift_instance_id UNIQUE slot, which review.service.js's own docs rely on
-- to guarantee "at most one review per redeemed gift" — hiding preserves
-- that invariant and leaves a real audit trail of what was hidden and why).

ALTER TABLE gift_reviews
  ADD COLUMN IF NOT EXISTS hidden_at     timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_by     uuid REFERENCES admin_users(id),
  ADD COLUMN IF NOT EXISTS hidden_reason text;

CREATE INDEX IF NOT EXISTS idx_gift_reviews_hidden_at ON gift_reviews(hidden_at) WHERE hidden_at IS NOT NULL;
