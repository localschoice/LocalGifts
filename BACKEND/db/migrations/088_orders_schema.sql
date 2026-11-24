-- ============================================================
-- Migration: 088_orders_schema
-- Orders (LC Order) — created at POST .../cart/checkout, snapshotting
-- the cart's items/totals/fulfilment/contact before charging, mirroring
-- how `payments` snapshots pass details before its own Mollie charge
-- (001_initial_schema.sql). Status only ever moves via the Mollie
-- webhook (webhook.service.js) — never inline in the checkout endpoint.
--
-- customer_id has no FK constraint, matching carts (083_cart_schema.sql).
-- ============================================================

CREATE TABLE IF NOT EXISTS orders (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mollie_payment_id text        NOT NULL UNIQUE,
  cart_id           uuid        REFERENCES carts(id) ON DELETE SET NULL,
  customer_id       uuid        NOT NULL,
  location_id       uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  status            text        NOT NULL DEFAULT 'awaiting_payment'
                      CHECK (status IN ('awaiting_payment', 'placed', 'payment_failed')),

  -- Snapshots taken at checkout time — the order must not silently change
  -- if the cart/offers/deals it came from are edited afterwards.
  items             jsonb       NOT NULL,
  totals            jsonb       NOT NULL,
  fulfilment        jsonb       NOT NULL,
  contact           jsonb       NOT NULL,
  note              text,

  amount_cents      int         NOT NULL,
  paid_at           timestamptz,
  processed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_location_id ON orders (location_id);
CREATE INDEX IF NOT EXISTS idx_orders_cart_id     ON orders (cart_id);

DROP TRIGGER IF EXISTS orders_updated_at ON orders;
CREATE TRIGGER orders_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- RLS ----------
-- Order data is private; the backend only ever talks to Supabase via the
-- service-role key (supabaseAdmin), which bypasses RLS. Safety net only,
-- matching carts/payments/webhook_events.
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to orders"
  ON orders FOR ALL
  USING (auth.role() = 'service_role');
