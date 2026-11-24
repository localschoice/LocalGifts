-- ============================================================
-- Migration: 190_give3_taxonomy
-- Give 2.0 + GMC "R2" Final Development Master (20 Oct 2026), Phase 2: the NEW canonical taxonomy.
--
-- Added ALONGSIDE the current Give taxonomy (give_taxonomy_items, goals/wishes/outcomes of migrations 177/182) so the working Give
-- keeps running until the new journey is switched on; nothing is renamed, remapped by position or deleted (document ch. 34).
--
--   give3_goals / give3_subgoals                 9 goals, 19 subgoals (each subgoal belongs to one goal)
--   give3_wish_categories / give3_wishes         the 30 Wishes, public four-character STRING codes ('0101'), stable and never reused;
--                                                the five wish categories are NOT the four main Business categories
--   give3_subgoal_wishes                         135 primary + 57 additional links (a Wish is one record reused across subgoals)
--   give3_options                                relationships (incl. Vrienden), occasions, participant options, refinement groups
--                                                + values, cuisines (child of Interesse -> Lekker eten)
--   give3_gift_wishes                            Gift <-> Wish associations. Only status 'approved' AND active ones count as explicit
--                                                Wish matches; everything else (proposed / rejected) never influences ranking.
--
-- Everything is Admin-managed data (active flag, labels, order, audit columns). Safe to re-run.
-- ============================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS give3_goals (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text        NOT NULL UNIQUE,
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);

CREATE TABLE IF NOT EXISTS give3_subgoals (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text        NOT NULL UNIQUE,
  goal_id       uuid        NOT NULL REFERENCES give3_goals(id) ON DELETE RESTRICT,
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);
CREATE INDEX IF NOT EXISTS idx_give3_subgoals_goal ON give3_subgoals(goal_id);

CREATE TABLE IF NOT EXISTS give3_wish_categories (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text        NOT NULL UNIQUE CHECK (code ~ '^[0-9]{4}$'),
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);

CREATE TABLE IF NOT EXISTS give3_wishes (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text        NOT NULL UNIQUE CHECK (code ~ '^[0-9]{4}$'), -- string, leading zeros kept; never an integer or a primary key
  category_id   uuid        NOT NULL REFERENCES give3_wish_categories(id) ON DELETE RESTRICT,
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);
CREATE INDEX IF NOT EXISTS idx_give3_wishes_category ON give3_wishes(category_id);

CREATE TABLE IF NOT EXISTS give3_subgoal_wishes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subgoal_id     uuid        NOT NULL REFERENCES give3_subgoals(id) ON DELETE CASCADE,
  wish_id        uuid        NOT NULL REFERENCES give3_wishes(id) ON DELETE RESTRICT,
  kind           text        NOT NULL CHECK (kind IN ('primary', 'additional')),
  is_default_top boolean     NOT NULL DEFAULT false, -- the first three primary Wishes: default DISPLAY priority only, never a ranking bonus
  position       int         NOT NULL DEFAULT 0,
  active         boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_by     uuid,
  UNIQUE (subgoal_id, wish_id) -- a Wish is primary OR additional within one subgoal, never both
);
CREATE INDEX IF NOT EXISTS idx_give3_subgoal_wishes_wish ON give3_subgoal_wishes(wish_id);

CREATE TABLE IF NOT EXISTS give3_options (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text        NOT NULL CHECK (kind IN ('relationship', 'occasion', 'participant', 'refine_group', 'refine_value', 'cuisine')),
  key           text        NOT NULL,
  parent_id     uuid        REFERENCES give3_options(id) ON DELETE RESTRICT, -- refine_value -> its group; cuisine -> the "Lekker eten" value
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid,
  UNIQUE (kind, key),
  CONSTRAINT give3_options_parent_pairing CHECK (
    (kind IN ('refine_value', 'cuisine') AND parent_id IS NOT NULL) OR
    (kind NOT IN ('refine_value', 'cuisine') AND parent_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_give3_options_kind ON give3_options(kind, active);
CREATE INDEX IF NOT EXISTS idx_give3_options_parent ON give3_options(parent_id);

CREATE TABLE IF NOT EXISTS give3_gift_wishes (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id          uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  wish_id          uuid        NOT NULL REFERENCES give3_wishes(id) ON DELETE RESTRICT,
  status           text        NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  source           text        NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'proposal')), -- 'proposal' = machine-drafted, needs Admin review
  note             text,
  active           boolean     NOT NULL DEFAULT true,
  taxonomy_version text,
  approved_by      uuid,
  approved_at      timestamptz,
  created_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gift_id, wish_id) -- one association per Gift + Wish; matching the same Wish through several records still counts once
);
CREATE INDEX IF NOT EXISTS idx_give3_gift_wishes_gift ON give3_gift_wishes(gift_id);
CREATE INDEX IF NOT EXISTS idx_give3_gift_wishes_wish ON give3_gift_wishes(wish_id, status);

-- updated_at triggers + RLS (the backend uses the service role; no client key may read or write these tables directly)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['give3_goals', 'give3_subgoals', 'give3_wish_categories', 'give3_wishes', 'give3_subgoal_wishes', 'give3_options', 'give3_gift_wishes']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
