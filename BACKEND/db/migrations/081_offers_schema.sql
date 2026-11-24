-- ============================================================
-- Migration: 081_offers_schema
-- Business OS "Menu & Services" — a shared catalog model for menu
-- items, retail products, services, treatments and experiences.
-- Distinct from `deals` (discount benefits): an offer is a sellable
-- item; a deal is a perk applied on top of one.
--
-- Every offer hangs off a single location_id (NOT NULL, cascade) so
-- a partner's item is always unambiguously attached to one venue,
-- even when the partner operates several locations.
--
-- Status is derived, not stored: ACTIVE = active && orderable,
-- PUBLIC ONLY = active && !orderable, ARCHIVED = !active.
-- ============================================================

-- ---------- offer_categories ----------
-- Per-location so each venue curates its own tabs (e.g. "Lunch",
-- "Coffee") rather than sharing one list across a partner's venues.
CREATE TABLE IF NOT EXISTS offer_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  name_nl     text NOT NULL,
  name_en     text NOT NULL,
  sort_order  smallint NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offer_categories_location ON offer_categories (location_id);

DROP TRIGGER IF EXISTS offer_categories_updated_at ON offer_categories;
CREATE TRIGGER offer_categories_updated_at
BEFORE UPDATE ON offer_categories
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- offers ----------
CREATE TABLE IF NOT EXISTS offers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  category_id uuid REFERENCES offer_categories(id) ON DELETE SET NULL,

  offer_type  text NOT NULL CHECK (offer_type IN ('food_drink', 'retail', 'service', 'treatment', 'experience')),

  name_nl        text NOT NULL,
  name_en        text NOT NULL,
  description_nl text,
  description_en text,

  price numeric(10,2) NOT NULL,

  -- Prep time (food_drink) or session length (service/treatment/experience) —
  -- mutually exclusive by offer_type, so one column covers both.
  duration_minutes smallint,

  -- e.g. ["gluten", "vegetarian"] — allergens and dietary tags share one pool.
  allergen_tags jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- Card/detail images; first entry is the primary image.
  images jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- Order channels
  orderable                 boolean NOT NULL DEFAULT false,
  pickup_available          boolean NOT NULL DEFAULT false,
  delivery_available        boolean NOT NULL DEFAULT false,
  dine_in_available         boolean NOT NULL DEFAULT false,
  live_availability_enabled boolean NOT NULL DEFAULT false,
  is_available               boolean NOT NULL DEFAULT true,

  featured boolean NOT NULL DEFAULT false,
  active   boolean NOT NULL DEFAULT true,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offers_location ON offers (location_id);
CREATE INDEX IF NOT EXISTS idx_offers_category ON offers (category_id);

DROP TRIGGER IF EXISTS offers_updated_at ON offers;
CREATE TRIGGER offers_updated_at
BEFORE UPDATE ON offers
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- offer_option_groups ----------
-- Covers both required single-select "variants" (e.g. Size) and
-- optional multi-select "extras" (e.g. Oat milk) — same shape, only
-- selection_type/is_required differ, so there's no separate table.
CREATE TABLE IF NOT EXISTS offer_option_groups (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL REFERENCES offers(id) ON DELETE CASCADE,

  name_nl text NOT NULL,
  name_en text NOT NULL,

  selection_type text NOT NULL CHECK (selection_type IN ('single', 'multiple')),
  is_required    boolean NOT NULL DEFAULT false,
  min_select     smallint NOT NULL DEFAULT 0,
  max_select     smallint,

  sort_order smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offer_option_groups_offer ON offer_option_groups (offer_id);

DROP TRIGGER IF EXISTS offer_option_groups_updated_at ON offer_option_groups;
CREATE TRIGGER offer_option_groups_updated_at
BEFORE UPDATE ON offer_option_groups
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- offer_options ----------
CREATE TABLE IF NOT EXISTS offer_options (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES offer_option_groups(id) ON DELETE CASCADE,

  name_nl        text NOT NULL,
  name_en        text NOT NULL,
  description_nl text,
  description_en text,

  price_delta numeric(10,2) NOT NULL DEFAULT 0,
  is_default  boolean NOT NULL DEFAULT false,
  sort_order  smallint NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offer_options_group ON offer_options (group_id);

DROP TRIGGER IF EXISTS offer_options_updated_at ON offer_options;
CREATE TRIGGER offer_options_updated_at
BEFORE UPDATE ON offer_options
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- RLS ----------
-- The backend only ever talks to Supabase via the service-role key
-- (supabaseAdmin), which bypasses RLS — these policies are a safety
-- net, matching the pattern used for partner_invites/profile_roles.
ALTER TABLE offer_categories     ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers               ENABLE ROW LEVEL SECURITY;
ALTER TABLE offer_option_groups  ENABLE ROW LEVEL SECURITY;
ALTER TABLE offer_options        ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to offer_categories"
  ON offer_categories FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Service role full access to offers"
  ON offers FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Service role full access to offer_option_groups"
  ON offer_option_groups FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Service role full access to offer_options"
  ON offer_options FOR ALL
  USING (auth.role() = 'service_role');

-- Public read access — the customer app browses active, orderable
-- offers directly (mirrors "Public read access to active deals").
CREATE POLICY "Public read access to active offers"
  ON offers FOR SELECT
  USING (active = true);

CREATE POLICY "Public read access to offer_categories"
  ON offer_categories FOR SELECT
  USING (active = true);

CREATE POLICY "Public read access to offer_option_groups"
  ON offer_option_groups FOR SELECT
  USING (true);

CREATE POLICY "Public read access to offer_options"
  ON offer_options FOR SELECT
  USING (active = true);
