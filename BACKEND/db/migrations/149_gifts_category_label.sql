-- 149_gifts_category_label.sql
--
-- "Can be used for" on the business Gift creation wizard (Rules step) used
-- to ask the merchant to pick a MAIN category (Shops/Eat & Drink/
-- Experiences/Services & Care) — the same 6-value legacy enum
-- `gifts.category` already stores. That's redundant: the business's own
-- location already has a real main category (`locations.main_category_id`)
-- once it's been assigned one (see the `main_category_id` backfill this
-- session). This adds a place to store which of that location's own
-- SUBcategories (`category_labels`, admin-managed under
-- localhost:3002/admin/categories) the merchant actually picked — same
-- pattern lg_menu_items.category already uses for the Menu form, except
-- here it's a real FK since gifts already has an admin-facing Gift Detail
-- editor that benefits from a resolvable reference, not free text.
--
-- `gifts.category` itself is UNCHANGED and still required (NOT NULL +
-- CHECK, migration 117/148) — it keeps being auto-derived server-side from
-- the location's own main category (BACKEND/services/business.lg.service.js),
-- never picked by the merchant directly anymore. Nothing downstream (Give
-- matching, publish validation) needs to change: Give matching never read
-- gifts.category in the first place (see 137_give_taxonomy.sql), and
-- publish validation's `GIFT_CATEGORIES.includes(gift.category)` check
-- keeps passing since category is still always a valid legacy value.

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS category_label_id uuid REFERENCES category_labels(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_gifts_category_label_id ON gifts(category_label_id);
