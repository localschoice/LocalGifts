-- 229: Give Home V15 occasion pages (Kerst | Verjaardag | Bedankje). Idempotent.
-- One reusable public occasion page per row, managed in Admin: NL/EN titles + banner copy, optional countdown rule, tile image,
-- optional page banner, active flag and display order, plus a manually ordered list of linked Gifts. Public pages only ever show
-- linked Gifts that pass the existing Discover eligibility checks (LIVE, purchasable, business LIVE). Give / Discover ranking untouched.

CREATE TABLE IF NOT EXISTS give_occasion_pages (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key                text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9][a-z0-9-]{1,48}$'), -- immutable after create (enforced below)
  title_nl           text NOT NULL CHECK (length(btrim(title_nl)) > 0),
  title_en           text NOT NULL CHECK (length(btrim(title_en)) > 0),
  tile_label_nl      text NOT NULL CHECK (length(btrim(tile_label_nl)) > 0),
  tile_label_en      text NOT NULL CHECK (length(btrim(tile_label_en)) > 0),
  banner_title_nl    text,
  banner_title_en    text,
  banner_text_nl     text,
  banner_text_en     text,
  countdown_rule     text CHECK (countdown_rule IS NULL OR countdown_rule ~ '^annual:(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  tile_image_url     text NOT NULL,
  banner_image_url   text,
  active             boolean NOT NULL DEFAULT false,
  display_order      integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS give_occasion_page_gifts (
  occasion_page_id uuid NOT NULL REFERENCES give_occasion_pages(id) ON DELETE CASCADE,
  gift_id          uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  sort_order       integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (occasion_page_id, gift_id)
);
CREATE INDEX IF NOT EXISTS give_occasion_page_gifts_order_idx ON give_occasion_page_gifts (occasion_page_id, sort_order);

-- The key is a stable public identifier (deep links): never changes once created.
CREATE OR REPLACE FUNCTION give_occasion_pages_key_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.key <> OLD.key THEN RAISE EXCEPTION 'give_occasion_pages.key is immutable'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS give_occasion_pages_key_immutable ON give_occasion_pages;
CREATE TRIGGER give_occasion_pages_key_immutable BEFORE UPDATE ON give_occasion_pages
  FOR EACH ROW EXECUTE FUNCTION give_occasion_pages_key_immutable();

-- Server-side only (service role), like the other Give Admin tables.
ALTER TABLE give_occasion_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE give_occasion_page_gifts ENABLE ROW LEVEL SECURITY;

-- Launch set (V15 brief): Kerst | Verjaardag | Bedankje. Christmas has no supplied page banner: its page uses the neutral header
-- until Admin uploads one. Seeding never overwrites rows Admin already edited (ON CONFLICT DO NOTHING).
INSERT INTO give_occasion_pages (key, title_nl, title_en, tile_label_nl, tile_label_en, banner_title_nl, banner_title_en, banner_text_nl, banner_text_en, countdown_rule, tile_image_url, banner_image_url, active, display_order) VALUES
  ('kerst', 'Kerstcadeaus', 'Christmas gifts', 'Kerst', 'Christmas', 'Kerst', 'Christmas', 'Geef dit jaar iets lokaals onder de kerstboom.', 'Give something local under the tree this year.', 'annual:12-25', '/give-home/occ-christmas.jpg', NULL, true, 10),
  ('verjaardag', 'Verjaardagscadeaus', 'Birthday gifts', 'Verjaardag', 'Birthday', 'Verjaardag', 'Birthday', 'Verras iemand met een cadeau dat echt past.', 'Surprise someone with a gift that truly fits.', NULL, '/give-home/occ-birthday.jpg', '/give-home/banner-verjaardag.jpg', true, 20),
  ('bedankje', 'Bedankcadeaus', 'Thank-you gifts', 'Bedankje', 'Thank you', 'Bedankje', 'Thank you', 'Een klein gebaar, een groot verschil.', 'A small gesture, a big difference.', NULL, '/give-home/occ-thank-you.jpg', '/give-home/banner-bedankje.jpg', true, 30)
ON CONFLICT (key) DO NOTHING;

COMMENT ON TABLE give_occasion_pages IS 'Give Home V15: Admin-managed public occasion pages (key immutable). Only eligible LIVE linked Gifts are shown publicly.';
