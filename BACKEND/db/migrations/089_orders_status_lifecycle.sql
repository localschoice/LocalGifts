-- ============================================================
-- Migration: 089_orders_status_lifecycle
-- Extends orders.status beyond the payment-only lifecycle
-- (088_orders_schema.sql) to cover the Location-acceptance workflow the
-- Checkout disclaimer already promises: the Location accepts or declines
-- a placed order, then moves it through prep/fulfilment to completion.
--
--   placed            — paid, awaiting the Location's decision (unchanged meaning)
--   accepted          — Location has accepted the order
--   preparing         — Location is preparing the order
--   ready_for_pickup  — pickup orders only (fulfilment.method = 'pickup')
--   out_for_delivery  — delivery orders only (fulfilment.method = 'delivery')
--   completed         — terminal, fulfilled
--   declined          — terminal, rejected — triggers a full Mollie refund
--                        (see order.service.js transitionOrderStatus)
--
-- Also enables Supabase Realtime on `orders` so the order-tracking page can
-- subscribe to postgres_changes UPDATE events, same mechanism `activities`
-- already uses for the unread-count badge (056_activities_public_read_policy.sql).
-- The frontend's customer_token session cookie is httpOnly (unreadable by
-- client JS), so — exactly like activities — Realtime must authenticate as
-- anon and rely on a public SELECT policy; visibility is scoped client-side
-- via the subscription's `id=eq.<orderId>` filter, not by RLS.
-- ============================================================

ALTER TABLE orders DROP CONSTRAINT orders_status_check;

ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (
  status = ANY (ARRAY[
    'awaiting_payment', 'placed', 'payment_failed',
    'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'completed', 'declined'
  ]::text[])
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE orders;
  END IF;
END $$;

CREATE POLICY "Public read on orders"
  ON orders FOR SELECT
  USING (true);
