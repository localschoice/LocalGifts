-- ============================================================
-- Migration: 137_give_taxonomy
-- Give (new Implementation-Ready Pack, track 01) — TASK 1: taxonomy schema
-- + seed data + a read-only public endpoint (see this repo's
-- CURRENT_TASK_PROMPT.md for the full task brief this migration answers to).
--
-- Give's eligibility/ranking engine and every customer-facing screen depend
-- on a taxonomy of Categories, Preferences (each owned by one Category), and
-- Occasions being loadable at runtime (functional spec §3: "Do not
-- permanently hard-code production options").
--
-- Design decision (owner-approved): dedicated new tables, NOT a fork of LC's
-- main_categories/category_labels. Confirmed while reading 060_main_categories.sql
-- and 036_category_labels.sql: neither has systemKey, locale-split labels, or
-- audit fields, and gifts.category is an unrelated hardcoded 4-value enum
-- (groceries|eat_drink|experiences|services) — a completely different
-- category set from Give's own five (Food & drink / Things to do /
-- Relaxation & care / Shopping / Useful & practical).
--
-- Tables:
--   give_taxonomy_items   — Categories, Preferences and Occasions in one
--                            table ("group" column distinguishes them —
--                            simpler than three separate tables, since
--                            preferences/occasions never need a shape
--                            category/occasion don't).
--   gift_give_category    — Gift → Category, exactly one required per Gift.
--   gift_give_preferences — Gift → Preference, zero to three (app-enforced).
--   gift_give_occasions   — Gift → Occasion, zero to many.
--
-- Scope boundary: this task owns schema + seed + a read-only public
-- endpoint only. Admin CRUD/UI (Taxonomy Settings, per-Gift assignment) is
-- track 02 (Give Admin)'s scope — no admin write routes are added here.
-- ============================================================

-- ─── give_taxonomy_items ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS give_taxonomy_items (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  system_key     text        NOT NULL UNIQUE, -- normalized, immutable once created (Admin spec §6)
  "group"        text        NOT NULL CHECK ("group" IN ('category', 'preference', 'occasion')),
  category_id    uuid        REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,
  label_nl       text        NOT NULL,
  label_en       text        NOT NULL,
  icon_key       text,
  active         boolean     NOT NULL DEFAULT true,
  display_order  int         NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Bare uuid, no hard FK to admin_users — same convention
  -- 120_business_capabilities.sql's `enabled_by` already established in this
  -- repo. Null for this task's own seed rows (system-set, not an admin
  -- action); track 02's Admin write endpoints populate real values later.
  created_by     uuid,
  updated_by     uuid,
  CONSTRAINT give_taxonomy_category_id_pairing CHECK (
    ("group" = 'preference' AND category_id IS NOT NULL) OR
    ("group" != 'preference' AND category_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_give_taxonomy_group_active ON give_taxonomy_items("group", active);
CREATE INDEX IF NOT EXISTS idx_give_taxonomy_category      ON give_taxonomy_items(category_id);

-- Reuses the set_updated_at() trigger function already defined in
-- 117_localgifts_core.sql (CREATE OR REPLACE there, so this migration can
-- run standalone too if 117 hasn't run yet in some environment — belt and
-- braces, it's a no-op if it already exists identically).
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_give_taxonomy_items_updated_at ON give_taxonomy_items;
CREATE TRIGGER trg_give_taxonomy_items_updated_at
  BEFORE UPDATE ON give_taxonomy_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Defensive addition beyond the task's literal ask: a Preference's
-- category_id must actually point at a 'category'-group row, not another
-- preference or occasion. Postgres CHECK constraints can't cross-reference
-- another row's own column, so this needs a trigger — same reasoning the
-- task brief gives for the join tables below, applied here too since a
-- self-referencing FK has the identical gap.
CREATE OR REPLACE FUNCTION enforce_give_taxonomy_category_id_is_category()
RETURNS trigger AS $$
BEGIN
  IF NEW.category_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM give_taxonomy_items WHERE id = NEW.category_id AND "group" = 'category'
    ) THEN
      RAISE EXCEPTION 'give_taxonomy_items.category_id % does not reference a category-group row', NEW.category_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_give_taxonomy_category_id_is_category ON give_taxonomy_items;
CREATE TRIGGER trg_give_taxonomy_category_id_is_category
  BEFORE INSERT OR UPDATE ON give_taxonomy_items
  FOR EACH ROW EXECUTE FUNCTION enforce_give_taxonomy_category_id_is_category();

-- ─── system_key generation helper ──────────────────────────────────────────
-- Admin spec §6: "Generate a normalized unique system key at creation; allow
-- Admin to resolve a collision before save." This task only needs the
-- DB-level UNIQUE constraint (above) + this reusable generator — track 02's
-- Admin create/edit endpoints call it and handle the collision-resolution
-- UI themselves. Normalizes to lowercase snake_case and appends a numeric
-- suffix on collision (never raises — always returns a free key).
CREATE OR REPLACE FUNCTION generate_give_taxonomy_system_key(p_label text)
RETURNS text AS $$
DECLARE
  base_key  text;
  candidate text;
  suffix    int := 1;
BEGIN
  base_key := lower(regexp_replace(trim(p_label), '[^a-zA-Z0-9]+', '_', 'g'));
  base_key := regexp_replace(base_key, '^_+|_+$', '', 'g');
  IF base_key = '' THEN base_key := 'item'; END IF;

  candidate := base_key;
  WHILE EXISTS (SELECT 1 FROM give_taxonomy_items WHERE system_key = candidate) LOOP
    suffix := suffix + 1;
    candidate := base_key || '_' || suffix;
  END LOOP;

  RETURN candidate;
END;
$$ LANGUAGE plpgsql;

-- ─── Join tables: Gift → taxonomy ───────────────────────────────────────────
-- ON DELETE CASCADE from gifts (a deleted Gift's mappings go with it);
-- ON DELETE RESTRICT from give_taxonomy_items (a referenced taxonomy item
-- must be deactivated, never hard-deleted — Admin spec §6 "Permanently
-- delete only when no current or historical reference exists").

-- One category per Gift, required — a 1:1 table (gift_id is the PK) rather
-- than a nullable column on `gifts`, so "required for Give eligibility,
-- explicitly absent until mapped" is a clean missing-row state, matching
-- the Admin spec's "flagged and becomes ineligible until remapped" behavior
-- when a Gift's category is deactivated.
CREATE TABLE IF NOT EXISTS gift_give_category (
  gift_id      uuid NOT NULL PRIMARY KEY REFERENCES gifts(id) ON DELETE CASCADE,
  category_id  uuid NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT
);

-- Zero to three rows per gift, enforced in APPLICATION CODE, not a DB
-- constraint (accepted risk, documented not silent — a race-prone
-- constraint isn't worth it here since track 02's Admin UI is the only
-- writer and already caps at 3 client-side per the spec).
CREATE TABLE IF NOT EXISTS gift_give_preferences (
  gift_id        uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  preference_id  uuid NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,
  PRIMARY KEY (gift_id, preference_id)
);

-- Zero to many rows per gift.
CREATE TABLE IF NOT EXISTS gift_give_occasions (
  gift_id      uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  occasion_id  uuid NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,
  PRIMARY KEY (gift_id, occasion_id)
);

CREATE INDEX IF NOT EXISTS idx_gift_give_category_category       ON gift_give_category(category_id);
CREATE INDEX IF NOT EXISTS idx_gift_give_preferences_preference  ON gift_give_preferences(preference_id);
CREATE INDEX IF NOT EXISTS idx_gift_give_occasions_occasion      ON gift_give_occasions(occasion_id);

-- Each join table's taxonomy-side FK must resolve to a row of the RIGHT
-- group (a category mapping must point at a 'category' row, not a
-- 'preference'/'occasion' row, etc). Postgres CHECK constraints cannot
-- cross-reference another table's row, so each needs its own trigger.

CREATE OR REPLACE FUNCTION enforce_gift_give_category_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM give_taxonomy_items WHERE id = NEW.category_id AND "group" = 'category'
  ) THEN
    RAISE EXCEPTION 'gift_give_category.category_id % is not a category-group taxonomy item', NEW.category_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_give_category_group ON gift_give_category;
CREATE TRIGGER trg_gift_give_category_group
  BEFORE INSERT OR UPDATE ON gift_give_category
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_give_category_group();

CREATE OR REPLACE FUNCTION enforce_gift_give_preference_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM give_taxonomy_items WHERE id = NEW.preference_id AND "group" = 'preference'
  ) THEN
    RAISE EXCEPTION 'gift_give_preferences.preference_id % is not a preference-group taxonomy item', NEW.preference_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_give_preference_group ON gift_give_preferences;
CREATE TRIGGER trg_gift_give_preference_group
  BEFORE INSERT OR UPDATE ON gift_give_preferences
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_give_preference_group();

CREATE OR REPLACE FUNCTION enforce_gift_give_occasion_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM give_taxonomy_items WHERE id = NEW.occasion_id AND "group" = 'occasion'
  ) THEN
    RAISE EXCEPTION 'gift_give_occasions.occasion_id % is not an occasion-group taxonomy item', NEW.occasion_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_give_occasion_group ON gift_give_occasions;
CREATE TRIGGER trg_gift_give_occasion_group
  BEFORE INSERT OR UPDATE ON gift_give_occasions
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_give_occasion_group();

-- ─── Row Level Security ──────────────────────────────────────────────────────
-- Service role (supabaseAdmin) bypasses RLS entirely — matches every other
-- LG table's convention (117_localgifts_core.sql). The public taxonomy
-- endpoint reads via supabaseAdmin like the rest of services/lg.public.service.js,
-- but an anon read policy is still added here as defense in depth, same
-- spirit as `gifts: anon read published` in 117.

ALTER TABLE give_taxonomy_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_give_category     ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_give_preferences  ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_give_occasions    ENABLE ROW LEVEL SECURITY;

CREATE POLICY "give_taxonomy_items: anon read active"
  ON give_taxonomy_items FOR SELECT TO anon, authenticated
  USING (active = true);

-- Join tables: no anon/authenticated policies — no public endpoint reads
-- them in this task (out of scope: assigning gifts is track 02's job), and
-- any future public read goes through supabaseAdmin like gift_redemptions/
-- gift_reviews already do.

-- ============================================================
-- Seed data — the real launch content locked in by the supplied visual
-- boards (01_GIVE_USER_FLOW/02_INDIVIDUAL_SCREENS), not placeholder copy.
-- See this migration's own comments per group below for exact source files.
-- ============================================================

-- ─── Categories (5) ─────────────────────────────────────────────────────────
-- Source: LocalGifts_EN_02_What_you_know.png / LocalGifts_NL_02_Wat_weet_je.png

INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order)
VALUES
  ('food_drink',        'category', 'Eten & drinken',            'Food & drink',          'utensils',      1),
  ('things_to_do',       'category', 'Doen & beleven',            'Things to do',          'ticket',        2),
  ('relaxation_care',    'category', 'Ontspanning & verzorging',  'Relaxation & care',     'flower-2',      3),
  ('shopping',           'category', 'Shoppen',                   'Shopping',              'shopping-bag',  4),
  ('useful_practical',   'category', 'Handig & praktisch',        'Useful & practical',    'wrench',        5)
ON CONFLICT (system_key) DO NOTHING;

-- ─── Preferences — Food & drink only (8) ────────────────────────────────────
-- Source: LocalGifts_EN_02B_Category_preferences.png / LocalGifts_NL_02B_Categorie_voorkeuren.png
--
-- REAL CONTENT GAP (flagged, not guessed): the other four categories'
-- preference sets are never shown in any supplied screen — the pack has no
-- source for them. Those four category rows above are seeded with ZERO
-- preferences rather than inventing placeholder labels. See this task's
-- completion report / docs/KNOWN_ISSUES.md for the follow-up this leaves
-- for track 02 or the client.

INSERT INTO give_taxonomy_items (system_key, "group", category_id, label_nl, label_en, display_order)
SELECT v.system_key, 'preference', c.id, v.label_nl, v.label_en, v.display_order
FROM (VALUES
  ('dining_out',               'Uit eten',                  'Dining out',               1),
  ('lunch_brunch',              'Lunch & brunch',            'Lunch & brunch',           2),
  ('coffee_tea',                'Koffie & thee',             'Coffee & tea',             3),
  ('drinks_cocktails',          'Borrel & cocktails',        'Drinks & cocktails',       4),
  ('sweet_treats',              'Zoet & lekkers',            'Sweet treats',             5),
  ('special_food_tastings',     'Speciaal eten & proeven',   'Special food & tastings',  6),
  ('healthy_food',              'Gezond eten',               'Healthy food',             7),
  ('takeaway_delicatessen',     'Afhalen & delicatessen',    'Takeaway & delicatessen',  8)
) AS v(system_key, label_nl, label_en, display_order)
CROSS JOIN (SELECT id FROM give_taxonomy_items WHERE system_key = 'food_drink') AS c
ON CONFLICT (system_key) DO NOTHING;

-- ─── Occasions (6) ──────────────────────────────────────────────────────────
-- Source: LocalGifts_EN_01_Basics.png / LocalGifts_NL_01_Basis.png

INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order)
VALUES
  ('birthday',        'occasion', 'Verjaardag',        'Birthday',         'gift',         1),
  ('thank_you',        'occasion', 'Bedankt',           'Thank you',        'heart',        2),
  ('congratulations',  'occasion', 'Gefeliciteerd',     'Congratulations',  'sparkles',     3),
  ('get_well',         'occasion', 'Beterschap',        'Get well',         'plus',         4),
  ('just_because',     'occasion', 'Zomaar',            'Just because',     'heart',        5),
  ('other_occasion',   'occasion', 'Andere gelegenheid','Other occasion',   'help-circle',  6)
ON CONFLICT (system_key) DO NOTHING;
