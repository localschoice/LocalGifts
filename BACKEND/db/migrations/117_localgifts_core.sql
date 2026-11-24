-- ============================================================
-- Migration: 117_localgifts_core
-- Localgifts (LG) — core schema for the standalone gift product.
-- See BACKEND/LOCALGIFTS_PLAN.md for the full design writeup.
--
-- Tables:
--   gifts            — merchant-created purchasable gift listing (mirrors `deals`)
--   gift_instances    — one row per purchased gift (mirrors `passes`)
--   gift_redemptions  — append-only redemption ledger (mirrors `deal_usages`/`scan_logs`)
--   gift_reviews      — post-redemption review, one per gift_instance
--
-- Also extends `payments` with a product discriminator so the existing
-- Mollie webhook idempotency (`webhook_events`) is reused unchanged.
-- ============================================================

-- ─── gifts ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gifts (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id           uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  type                  text        NOT NULL CHECK (type IN ('value', 'offer')),
  title_nl              text        NOT NULL,
  title_en              text        NOT NULL,
  description_nl        text,
  description_en        text,
  category              text        NOT NULL CHECK (category IN ('groceries', 'eat_drink', 'experiences', 'services')),
  price_cents           int         NOT NULL CHECK (price_cents > 0),
  value_cents           int         CHECK (value_cents IS NULL OR value_cents > 0), -- Value type only
  offer_conditions_nl   text,                                                        -- Offer type only
  offer_conditions_en   text,
  validity_days         int         CHECK (validity_days IS NULL OR validity_days > 0),
  end_date              timestamptz,
  quantity_limit        int         CHECK (quantity_limit IS NULL OR quantity_limit > 0),
  quantity_sold         int         NOT NULL DEFAULT 0,
  status                text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'paused')),
  image_url             text,
  sort_order            int         NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gifts_value_type_has_value CHECK (type != 'value' OR value_cents IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_gifts_location_status ON gifts(location_id, status);
CREATE INDEX IF NOT EXISTS idx_gifts_category_status ON gifts(category, status);

-- ─── gift_instances ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_instances (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id_public         text        NOT NULL UNIQUE, -- short nanoid(12), used in reveal/redeem URLs
  secure_token           text        NOT NULL UNIQUE, -- 64-hex, private recipient reveal link
  gift_template_id       uuid        NOT NULL REFERENCES gifts(id) ON DELETE RESTRICT,
  location_id            uuid        NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  type                   text        NOT NULL CHECK (type IN ('value', 'offer')), -- copied at purchase, immutable
  payment_id             uuid        REFERENCES payments(id) ON DELETE SET NULL,
  buyer_email            text        NOT NULL,
  buyer_name             text,
  buyer_profile_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  is_gift                boolean     NOT NULL DEFAULT false,
  recipient_name         text,
  recipient_email        text,
  recipient_phone        text,       -- captured, unused in 1.0 (email-only delivery)
  personal_message        text,
  delivery_mode          text        NOT NULL DEFAULT 'now' CHECK (delivery_mode IN ('now', 'scheduled')),
  scheduled_at           timestamptz,
  delivered_at           timestamptz,
  delivery_attempts      int         NOT NULL DEFAULT 0,
  delivery_last_error    text,
  value_cents            int,        -- copied from template at purchase (Value only)
  balance_cents          int,        -- Value only — starts = value_cents, decremented on redemption
  price_paid_cents       int         NOT NULL,
  status                 text        NOT NULL DEFAULT 'active' CHECK (status IN (
                             'active', 'scheduled', 'delivered', 'delivery_failed',
                             'partially_redeemed', 'redeemed', 'expired', 'refunded', 'cancelled'
                           )),
  expires_at             timestamptz,
  refunded_amount_cents  int,
  refunded_at            timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gift_instances_gift_recipient_when_gift CHECK (is_gift = false OR recipient_email IS NOT NULL),
  CONSTRAINT gift_instances_scheduled_needs_time CHECK (delivery_mode != 'scheduled' OR scheduled_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_gift_instances_status_scheduled ON gift_instances(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_gift_instances_location_status  ON gift_instances(location_id, status);
CREATE INDEX IF NOT EXISTS idx_gift_instances_buyer_profile     ON gift_instances(buyer_profile_id);
CREATE INDEX IF NOT EXISTS idx_gift_instances_payment           ON gift_instances(payment_id);

-- ─── gift_redemptions ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_redemptions (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id         uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  location_id              uuid        NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  staff_partner_member_id  uuid        REFERENCES partner_members(id) ON DELETE SET NULL,
  amount_cents             int,        -- required for Value, null for Offer
  balance_before_cents     int,
  balance_after_cents      int,
  result                   text        NOT NULL CHECK (result IN ('success', 'rejected')),
  reject_reason            text        CHECK (reject_reason IS NULL OR reject_reason IN (
                               'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status'
                             )),
  device                   text,
  redeemed_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_redemptions_instance ON gift_redemptions(gift_instance_id);
CREATE INDEX IF NOT EXISTS idx_gift_redemptions_location ON gift_redemptions(location_id, redeemed_at DESC);

-- ─── gift_reviews ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_reviews (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id         uuid        NOT NULL UNIQUE REFERENCES gift_instances(id) ON DELETE CASCADE,
  location_id              uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  price_quality_rating     int         CHECK (price_quality_rating BETWEEN 1 AND 5),
  category_quality_rating  int         CHECK (category_quality_rating BETWEEN 1 AND 5),
  service_rating           int         CHECK (service_rating BETWEEN 1 AND 5),
  overall_rating           int         CHECK (overall_rating BETWEEN 1 AND 5),
  would_recommend          boolean,
  submitted_at             timestamptz, -- null = invite sent, not yet answered
  invite_sent_at           timestamptz,
  review_token             text        NOT NULL UNIQUE,
  created_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_reviews_location ON gift_reviews(location_id);

-- ─── payments extension ─────────────────────────────────────────────────────
-- Reuses the existing payments table + webhook_events idempotency lock rather
-- than forking a parallel payments table for LG.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS product           text NOT NULL DEFAULT 'pass',
  ADD COLUMN IF NOT EXISTS gift_instance_id  uuid REFERENCES gift_instances(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_product ON payments(product);

-- ─── quantity_sold increment ─────────────────────────────────────────────────
-- Atomic increment so concurrent purchases of a limited-quantity gift can't
-- race past quantity_limit via a read-then-write from the webhook service.

CREATE OR REPLACE FUNCTION increment_gift_quantity_sold(p_gift_id uuid)
RETURNS void AS $$
BEGIN
  UPDATE gifts SET quantity_sold = quantity_sold + 1 WHERE id = p_gift_id;
END;
$$ LANGUAGE plpgsql;

-- ─── updated_at triggers ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gifts_updated_at ON gifts;
CREATE TRIGGER trg_gifts_updated_at
  BEFORE UPDATE ON gifts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_gift_instances_updated_at ON gift_instances;
CREATE TRIGGER trg_gift_instances_updated_at
  BEFORE UPDATE ON gift_instances
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── Row Level Security ──────────────────────────────────────────────────────
-- Service role (supabaseAdmin) bypasses RLS entirely — these policies only
-- govern anon/authenticated client access, matching the rest of the schema.

ALTER TABLE gifts             ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_instances    ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_redemptions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_reviews      ENABLE ROW LEVEL SECURITY;

-- gifts: anyone can read published gifts (Discover feed / Gift Detail)
CREATE POLICY "gifts: anon read published"
  ON gifts FOR SELECT TO anon, authenticated
  USING (status = 'published');

-- gift_instances: no anon/authenticated policies — reveal/redeem/checkout all
-- go through supabaseAdmin (secure_token / gift_id_public unguessability is
-- the access control, not RLS), matching how `passes` handles secure_token.

-- gift_redemptions, gift_reviews: service_role only, no client policies.
