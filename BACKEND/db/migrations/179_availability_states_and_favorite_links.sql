-- ============================================================
-- Migration: 179_availability_states_and_favorite_links
-- Review #10 (Favorites + unavailability).
--
-- 1. Consumer-facing availability states, set by Admin on a Gift or on a
--    business (location):
--      live              sold and redeemable
--      stopped_for_sale  no new sales, vouchers already bought stay redeemable
--      not_redeemable    no sales AND no redemption (support route)
--    The effective state a customer sees is derived from these plus the
--    existing internal states (draft/paused/archived, inactive business,
--    expired, sold out) - those may stay internal. Reason, effect on existing
--    purchases and resolution notes are kept for Admin; every change is also
--    written to audit_events by the API.
-- 2. Favorites can be linked to a person and/or an occasion (person-first,
--    occasion-first, both or neither), plus a small per-customer signal table
--    (category / type / price band / occasion) that is weakened, never
--    deleted, when a favorite is removed.
--
-- Safe to re-run.
-- ============================================================

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS availability_state       text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS availability_reason      text,
  ADD COLUMN IF NOT EXISTS availability_effect      text,
  ADD COLUMN IF NOT EXISTS availability_resolution  text,
  ADD COLUMN IF NOT EXISTS availability_changed_at  timestamptz,
  ADD COLUMN IF NOT EXISTS availability_changed_by  uuid;

ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_availability_state_check;
ALTER TABLE gifts ADD CONSTRAINT gifts_availability_state_check
  CHECK (availability_state IN ('live', 'stopped_for_sale', 'not_redeemable'));

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS availability_state       text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS availability_reason      text,
  ADD COLUMN IF NOT EXISTS availability_effect      text,
  ADD COLUMN IF NOT EXISTS availability_resolution  text,
  ADD COLUMN IF NOT EXISTS availability_changed_at  timestamptz,
  ADD COLUMN IF NOT EXISTS availability_changed_by  uuid;

ALTER TABLE locations DROP CONSTRAINT IF EXISTS locations_availability_state_check;
ALTER TABLE locations ADD CONSTRAINT locations_availability_state_check
  CHECK (availability_state IN ('live', 'stopped_for_sale', 'not_redeemable'));

-- ─── favorites: optional person / occasion link ─────────────────────────────

ALTER TABLE likes
  ADD COLUMN IF NOT EXISTS person_name  text,
  ADD COLUMN IF NOT EXISTS occasion_key text;

CREATE INDEX IF NOT EXISTS idx_likes_customer_person   ON likes (customer_id, person_name)  WHERE person_name  IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_likes_customer_occasion ON likes (customer_id, occasion_key) WHERE occasion_key IS NOT NULL;

-- ─── minimal preference signals, weakened (not deleted) by unsave ───────────

CREATE TABLE IF NOT EXISTS lg_customer_favorite_signals (
  customer_id uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  dimension   text        NOT NULL CHECK (dimension IN ('category', 'type', 'price_band', 'occasion')),
  value       text        NOT NULL,
  weight      int         NOT NULL DEFAULT 0 CHECK (weight >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, dimension, value)
);

ALTER TABLE lg_customer_favorite_signals ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: written/read only through the service role.

-- ─── redemption attempts: a NOT_REDEEMABLE Gift is rejected, and logged ─────

ALTER TABLE gift_redemptions DROP CONSTRAINT IF EXISTS gift_redemptions_reject_reason_check;
ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
  CHECK (reject_reason IS NULL OR reject_reason IN (
    'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable'
  ));
