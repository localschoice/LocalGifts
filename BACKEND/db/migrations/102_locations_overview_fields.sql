-- ============================================================
-- Migration: 102_locations_overview_fields
-- Backs the Business OS Overview page's toolbar:
--   accepting_orders — independent master "Orders open" switch. Previously
--     "open" was only ever derived from pickup_available || delivery_available
--     AND opening hours (see fulfilment.service.js#isLocationOpenNow) — this
--     adds a real override a partner can flip without touching either channel.
--   busy_mode_until  — set to now()+N minutes when "Busy mode" is toggled on
--     (see constants/fulfilment.js#BUSY_MODE_DURATION_MINUTES), cleared on
--     toggle off. Read as "active" whenever it's in the future — no cron
--     needed, it just naturally stops applying once the timestamp passes.
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS accepting_orders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS busy_mode_until  timestamptz;
