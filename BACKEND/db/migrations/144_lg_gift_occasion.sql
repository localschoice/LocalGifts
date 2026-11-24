-- ============================================================
-- Migration: 144_lg_gift_occasion
-- Adds the `occasion` column to checkout intents and gift instances.
-- ============================================================

ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS occasion text;

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS occasion text;
