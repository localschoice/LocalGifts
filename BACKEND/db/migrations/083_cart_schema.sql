-- ============================================================
-- Migration: 083_cart_schema
-- Cart CRUD + benefit selection (LC Order). One active cart per
-- (customer, location) — a customer can hold carts open at several
-- locations at once, but never two active carts at the same venue.
--
-- Benefit selection reuses the existing `deals` row as a compute-only
-- price adjustment (benefit_type/benefit_value/spend_threshold/
-- checkpoints) — it does NOT create a `claims` row. Redemption still
-- happens via the existing QR-scan claim flow at fulfilment; the cart
-- discount is a preview only. Delivery method, checkout/payment, and
-- order tracking are separate, later work — this migration only
-- covers the cart itself.
--
-- customer_id has no FK constraint, matching claims (043_claims.sql)
-- and likes (054_likes.sql) — referential integrity to the Supabase
-- auth user is enforced at the application layer.
-- ============================================================

-- Flat, per-location, per-order packaging fee. No fee-related column
-- existed anywhere before this; defaults to 0 (no fee) until a
-- partner configures one via Business OS.
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS packaging_fee numeric(10,2) NOT NULL DEFAULT 0;

-- ---------- carts ----------
CREATE TABLE IF NOT EXISTS carts (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid        NOT NULL,
  location_id       uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  status            text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'abandoned')),
  selected_deal_id  uuid        REFERENCES deals(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Enforces "never two active carts at the same location" without
-- blocking a customer from having converted/abandoned history there.
CREATE UNIQUE INDEX IF NOT EXISTS idx_carts_one_active_per_location
  ON carts (customer_id, location_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_carts_customer_id ON carts (customer_id);
CREATE INDEX IF NOT EXISTS idx_carts_location_id ON carts (location_id);

DROP TRIGGER IF EXISTS carts_updated_at ON carts;
CREATE TRIGGER carts_updated_at
BEFORE UPDATE ON carts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- cart_items ----------
CREATE TABLE IF NOT EXISTS cart_items (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id               uuid        NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  offer_id              uuid        NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  quantity              smallint    NOT NULL DEFAULT 1 CHECK (quantity > 0),

  -- [{ option_group_id, option_ids: [...] }]
  selected_options      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  note                  text,

  -- Price + option deltas at add-time. Cart totals are computed from
  -- this, not live offer/option prices, so the cart doesn't silently
  -- change under the customer; the next step (delivery/checkout)
  -- re-validates against live price/availability.
  unit_price_snapshot   numeric(10,2) NOT NULL,

  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id  ON cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_offer_id ON cart_items (offer_id);

DROP TRIGGER IF EXISTS cart_items_updated_at ON cart_items;
CREATE TRIGGER cart_items_updated_at
BEFORE UPDATE ON cart_items
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- RLS ----------
-- Cart data is private to the owning customer; the backend only ever
-- talks to Supabase via the service-role key (supabaseAdmin), which
-- bypasses RLS. These policies are a safety net, matching claims/likes.
ALTER TABLE carts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to carts"
  ON carts FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Service role full access to cart_items"
  ON cart_items FOR ALL
  USING (auth.role() = 'service_role');
