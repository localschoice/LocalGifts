-- ============================================================
-- Migration: 165_lg_card
-- Review-doc item 6 ("LG Card — €10 / €25 / €50 / €100") — a platform-wide
-- stored-value gift card, NOT tied to one business. Deliberately NOT built
-- by relaxing gift_instances.location_id (NOT NULL, hard FK) — the client's
-- own spec says "its own ledger," and gift_instances/gift_redemptions are
-- already load-bearing for the existing single-location Value/Offer flow
-- (checkout, redemption, payout, admin financials). A parallel table set
-- avoids risking that working flow while reusing the same SHAPE and the
-- same lg_checkout_intents/payments pipeline (per "reusing the existing
-- checkout... flow").
--
-- Tables:
--   lg_card_denominations — admin-managed sellable denominations + price
--                            (direct user decision: LocalGifts, not a
--                            merchant, issues this card, and the sale price
--                            can differ from face value — e.g. a promo)
--   lg_cards               — one row per purchased card (mirrors
--                            gift_instances' shape, minus location_id)
--   lg_card_redemptions    — append-only ledger (mirrors gift_redemptions),
--                            location_id here is the REDEEMING business —
--                            this is what payout attribution keys off,
--                            exactly like gift_redemptions.location_id does
--                            today for normal gifts (confirmed: payout
--                            already reads the redemption's own location,
--                            not the instance's — least rework needed there)
-- ============================================================

-- ─── lg_card_denominations ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS lg_card_denominations (
  value_cents   int         PRIMARY KEY CHECK (value_cents IN (1000, 2500, 5000, 10000)),
  price_cents   int         NOT NULL CHECK (price_cents > 0), -- admin-editable; defaults to value_cents but can differ (direct user decision)
  active        boolean     NOT NULL DEFAULT true, -- admin can retire a denomination from sale without deleting purchase history
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid        REFERENCES admin_users(id) ON DELETE SET NULL
);

INSERT INTO lg_card_denominations (value_cents, price_cents) VALUES
  (1000, 1000), (2500, 2500), (5000, 5000), (10000, 10000)
ON CONFLICT (value_cents) DO NOTHING;

DROP TRIGGER IF EXISTS trg_lg_card_denominations_updated_at ON lg_card_denominations;
CREATE TRIGGER trg_lg_card_denominations_updated_at
  BEFORE UPDATE ON lg_card_denominations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── lg_cards ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS lg_cards (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id_public         text        NOT NULL UNIQUE, -- short nanoid(12), used in redeem QR/code — same pattern as gift_instances
  secure_token           text        NOT NULL UNIQUE, -- 64-hex, private recipient reveal link
  checkout_intent_id     uuid        REFERENCES lg_checkout_intents(id) ON DELETE SET NULL,
  payment_id             uuid        REFERENCES payments(id) ON DELETE SET NULL,
  buyer_email            text        NOT NULL,
  buyer_name             text,
  buyer_profile_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  is_gift                boolean     NOT NULL DEFAULT false,
  recipient_name         text,
  recipient_email        text,
  personal_message       text,
  delivery_mode          text        NOT NULL DEFAULT 'now' CHECK (delivery_mode IN ('now', 'scheduled')),
  scheduled_at           timestamptz,
  delivered_at           timestamptz,
  delivery_attempts      int         NOT NULL DEFAULT 0,
  delivery_last_error    text,
  value_cents            int         NOT NULL CHECK (value_cents IN (1000, 2500, 5000, 10000)), -- copied from lg_card_denominations at purchase
  balance_cents          int         NOT NULL, -- starts = value_cents, decremented on redemption
  price_paid_cents       int         NOT NULL, -- copied from lg_card_denominations.price_cents at purchase (may differ from value_cents — a promo)
  status                 text        NOT NULL DEFAULT 'active' CHECK (status IN (
                             'active', 'scheduled', 'delivered', 'delivery_failed',
                             'partially_redeemed', 'redeemed', 'expired', 'refunded', 'cancelled'
                           )),
  expires_at             timestamptz,
  refunded_amount_cents  int,
  refunded_at            timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lg_cards_gift_recipient_when_gift CHECK (is_gift = false OR recipient_email IS NOT NULL),
  CONSTRAINT lg_cards_scheduled_needs_time CHECK (delivery_mode != 'scheduled' OR scheduled_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_lg_cards_status_scheduled ON lg_cards(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_lg_cards_buyer_profile     ON lg_cards(buyer_profile_id);
CREATE INDEX IF NOT EXISTS idx_lg_cards_payment           ON lg_cards(payment_id);

DROP TRIGGER IF EXISTS trg_lg_cards_updated_at ON lg_cards;
CREATE TRIGGER trg_lg_cards_updated_at
  BEFORE UPDATE ON lg_cards
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── lg_card_redemptions ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS lg_card_redemptions (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  lg_card_id               uuid        NOT NULL REFERENCES lg_cards(id) ON DELETE CASCADE,
  location_id              uuid        NOT NULL REFERENCES locations(id) ON DELETE RESTRICT, -- the REDEEMING business — payout attribution keys off this
  staff_partner_member_id  uuid        REFERENCES partner_members(id) ON DELETE SET NULL,
  amount_cents             int         NOT NULL,
  balance_before_cents     int,
  balance_after_cents      int,
  result                   text        NOT NULL CHECK (result IN ('success', 'rejected')),
  reject_reason            text        CHECK (reject_reason IS NULL OR reject_reason IN (
                               'expired', 'already_redeemed', 'over_balance', 'invalid_status',
                               'not_accepted', 'location_not_live'
                             )),
  device                   text,
  redeemed_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lg_card_redemptions_card     ON lg_card_redemptions(lg_card_id);
CREATE INDEX IF NOT EXISTS idx_lg_card_redemptions_location ON lg_card_redemptions(location_id, redeemed_at DESC);

-- ─── lg_checkout_intents extension ──────────────────────────────────────────
-- Reuses the SAME intent table (not a parallel one) — the personalise/
-- gift/self/schedule screens are identical in shape for a card purchase,
-- only the price source differs (a fixed denomination, not a gift's own
-- price_cents). gift_template_id becomes nullable; exactly one of
-- gift_template_id / lg_card_value_cents must be set.

ALTER TABLE lg_checkout_intents ALTER COLUMN gift_template_id DROP NOT NULL;
ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS lg_card_value_cents int REFERENCES lg_card_denominations(value_cents) ON DELETE RESTRICT;

ALTER TABLE lg_checkout_intents
  DROP CONSTRAINT IF EXISTS lg_checkout_intents_exactly_one_product;
ALTER TABLE lg_checkout_intents
  ADD CONSTRAINT lg_checkout_intents_exactly_one_product CHECK (
    (gift_template_id IS NOT NULL AND lg_card_value_cents IS NULL) OR
    (gift_template_id IS NULL AND lg_card_value_cents IS NOT NULL)
  );

-- ─── payments extension ──────────────────────────────────────────────────────
-- payments.product is a free-text column (no CHECK enum) — 'lg_card' is a
-- new value, no ALTER needed there. Links a payment attempt to the card it
-- produced, same pattern as payments.gift_instance_id.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS lg_card_id uuid REFERENCES lg_cards(id) ON DELETE SET NULL;

-- ─── locations: Accept LG Card opt-in ───────────────────────────────────────
-- Direct user decision: per-location (matches how redemption/payout are
-- already resolved — by location, via scan_token — not per-business).
-- Direct user decision: default true — "all eligible LIVE businesses
-- participate by default."

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS accepts_lg_card boolean NOT NULL DEFAULT true;

-- ─── Row Level Security ──────────────────────────────────────────────────────
-- Service role (supabaseAdmin) bypasses RLS entirely — these policies only
-- govern anon/authenticated client access, matching 117_localgifts_core.sql.

ALTER TABLE lg_card_denominations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_cards              ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_card_redemptions   ENABLE ROW LEVEL SECURITY;

-- lg_card_denominations: anyone can read active denominations (the buy-a-card
-- screen needs the real price list) — same posture as `gifts: anon read published`.
CREATE POLICY "lg_card_denominations: anon read active"
  ON lg_card_denominations FOR SELECT TO anon, authenticated
  USING (active = true);

-- lg_cards: no anon/authenticated policies — reveal/redeem/checkout all go
-- through supabaseAdmin (secure_token / gift_id_public unguessability is the
-- access control), matching gift_instances' own posture.

-- lg_card_redemptions: service_role only, no client policies — matches
-- gift_redemptions.
