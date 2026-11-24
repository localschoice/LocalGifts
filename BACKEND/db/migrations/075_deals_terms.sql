-- ============================================================
-- Migration: 075_deals_terms
-- Adds a free-text terms/conditions field to a deal (benefit), e.g.
-- "Not combinable with other offers". Shown to both customers and
-- vendors on the claim detail view; NULL means no extra terms.
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS terms TEXT;
