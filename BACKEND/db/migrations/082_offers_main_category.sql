-- ============================================================
-- Migration: 082_offers_main_category
-- Replaces offers.offer_type (a hardcoded CHECK enum) with
-- main_category_id, a real FK into the admin-managed main_categories
-- table (the same taxonomy locations already use, seeded with
-- "Food & Drink", "Groceries", "Experiences", "Services" and
-- extensible from the admin UI). Exposed to Business OS via the
-- existing public GET /api/categories endpoint — partners authenticate
-- differently from admins, so they read the public route rather than
-- the requireAdmin-gated /api/admin/main-categories one.
--
-- main_category_id is nullable at the DB level (ON DELETE SET NULL,
-- matching offers.category_id); "required on create" is enforced at
-- the application layer, same as name_nl/name_en/price.
-- ============================================================

ALTER TABLE offers DROP COLUMN IF EXISTS offer_type;

ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS main_category_id uuid REFERENCES main_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_offers_main_category ON offers (main_category_id);
