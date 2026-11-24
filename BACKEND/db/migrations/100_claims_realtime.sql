-- Migration: 100_claims_realtime.sql
--
-- Enables Supabase Realtime on `claims` so the Business OS Claims board
-- (useClaimsBoardRealtime) can subscribe to postgres_changes and pick up a
-- customer's new QR claim (or an accept/reject/expiry) live, the same way
-- 089_orders_status_lifecycle.sql did for `orders`.
--
-- 044_claims_public_read_policy.sql already opened SELECT to anon (needed
-- because Realtime authenticates as anon, not as the partner's session) —
-- that policy alone does not turn on replication. A table only streams
-- postgres_changes once it's added to the supabase_realtime publication,
-- which this migration was missing.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'claims'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE claims;
  END IF;
END $$;
