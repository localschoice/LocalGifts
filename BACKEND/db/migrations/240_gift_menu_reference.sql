-- 240_gift_menu_reference.sql
-- Gift Page refinement V2 (client pack 25 Nov 2026): one optional "Menu & Prijzen" reference per Gift, chosen in Gift Maker Step 1 from the
-- business's existing Store Page menu photos (location_menu_photos, migration 203). Informational only: it puts that photo first in the
-- Gift page's menu carousel; it never defines what the Gift includes. No new upload, editor or price fields.
--
-- The photo must belong to the Gift's own location: checked by the backend (business.lg.service.js applyMenuPhotoReference, 400
-- invalid_menu_photo). Deleting the photo clears the reference (ON DELETE SET NULL), so the Gift page falls back to the original order.
--
-- Safe to re-run. Apply BEFORE the backend release is not required: the backend reads and writes without this column until it exists.

ALTER TABLE gifts ADD COLUMN IF NOT EXISTS menu_photo_id uuid REFERENCES location_menu_photos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_gifts_menu_photo_id ON gifts (menu_photo_id) WHERE menu_photo_id IS NOT NULL;

COMMENT ON COLUMN gifts.menu_photo_id IS 'Optional Menu & Prijzen reference: one location_menu_photos row of the Gift''s own location, shown first on the Gift page. NULL = no preference.';
