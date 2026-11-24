-- ============================================================
-- Migration: 187_wrapped_story_engine
-- #52 Master V2 + client answers (19 Oct 2026): the Wrapped story engine.
--   1. wrapped_vibes: the nine public vibes (Droog, Brutaal, Grappig, Lief, Romantisch, Mysterieus, Feestelijk, Stijlvol, Bemoedigend).
--      Four reuse existing keys because the meaning matches (romantic, funny, mysterious, celebratory); five are new (dry, cheeky, sweet,
--      stylish, encouraging). The five older vibes stay as NON-public rows so Gifts already bought keep their vibe and look.
--   2. wrapped_story_templates + wrapped_story_wishes + wrapped_story_contents + wrapped_story_content_versions: the story library.
--      One permanent story number per story, separate NL and EN content (own status, activation, version) and an insert-only history.
--      Only an ACTIVE, complete story in the buyer's language can ever be served; test stories (is_test) only where the backend allows.
--   3. gifts.together_verified_at / together_verified_by: Together needs the business's "yes" AND LocalGifts Admin verification.
--   4. The six Wish labels that differed from Master V2 are aligned (existing Wish IDs and keys are untouched).
--   5. The 45 official launch stories are seeded as DRAFT with empty text (NL and EN), mapped to their existing Wish IDs.
-- Purchased Gifts (wrapped_stories snapshots) are not touched. Safe to re-run.
-- ============================================================

-- 1. Vibes ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wrapped_vibes (
  key        text        PRIMARY KEY,
  label_nl   text        NOT NULL,
  label_en   text        NOT NULL,
  is_public  boolean     NOT NULL DEFAULT true,   -- false = legacy vibe: kept for Gifts already bought, never offered
  sort_order int         NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wrapped_vibes ENABLE ROW LEVEL SECURITY; -- service role only

INSERT INTO wrapped_vibes (key, label_nl, label_en, is_public, sort_order) VALUES
  ('dry',          'Droog',       'Dry',         true,  10),
  ('cheeky',       'Brutaal',     'Cheeky',      true,  20),
  ('funny',        'Grappig',     'Funny',       true,  30),
  ('sweet',        'Lief',        'Sweet',       true,  40),
  ('romantic',     'Romantisch',  'Romantic',    true,  50),
  ('mysterious',   'Mysterieus',  'Mysterious',  true,  60),
  ('celebratory',  'Feestelijk',  'Festive',     true,  70),
  ('stylish',      'Stijlvol',    'Stylish',     true,  80),
  ('encouraging',  'Bemoedigend', 'Encouraging', true,  90),
  -- legacy (Gift Wrapped 2.0 first build): not offered any more, still valid inside the snapshots of Gifts already bought
  ('heartfelt',    'Warm & oprecht', 'Heartfelt',   false, 110),
  ('adventurous',  'Avontuurlijk',   'Adventurous', false, 120),
  ('elegant',      'Elegant',        'Elegant',     false, 130),
  ('uplifting',    'Opbeurend',      'Uplifting',   false, 140),
  ('comforting',   'Troostend',      'Comforting',  false, 150)
ON CONFLICT (key) DO NOTHING;

-- 2. Story library ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS wrapped_story_templates (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),   -- technical id, never shown
  story_number   int         NOT NULL UNIQUE CHECK (story_number > 0), -- permanent, never renumbered; shown as #002
  internal_title text        NOT NULL,                                 -- admin only, e.g. "Verjaardag – Brutaal – #001"
  vibe_key       text        NOT NULL REFERENCES wrapped_vibes(key),
  is_test        boolean     NOT NULL DEFAULT false,                   -- staging-only sample story: never served in production
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wrapped_story_templates_vibe ON wrapped_story_templates(vibe_key);
ALTER TABLE wrapped_story_templates ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS wrapped_story_wishes (
  story_id uuid NOT NULL REFERENCES wrapped_story_templates(id) ON DELETE CASCADE,
  wish_id  uuid NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,  -- an existing 'goal_wish' row
  PRIMARY KEY (story_id, wish_id)
);
CREATE INDEX IF NOT EXISTS idx_wrapped_story_wishes_wish ON wrapped_story_wishes(wish_id);
ALTER TABLE wrapped_story_wishes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS wrapped_story_contents (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id        uuid        NOT NULL REFERENCES wrapped_story_templates(id) ON DELETE CASCADE,
  locale          text        NOT NULL CHECK (locale IN ('nl', 'en')),
  hook            text,
  story           text,
  twist           text,
  reveal_lead     text,
  together_text   text,
  status          text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'active')),
  content_version int         NOT NULL DEFAULT 1 CHECK (content_version >= 1),
  approved_by     uuid,
  approved_at     timestamptz,
  activated_at    timestamptz,
  updated_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (story_id, locale),
  -- an approved or active story must be COMPLETE (hook, story, twist and reveal lead); only a draft may be empty
  CONSTRAINT wrapped_story_contents_complete CHECK (
    status = 'draft' OR (
      btrim(coalesce(hook, '')) <> '' AND btrim(coalesce(story, '')) <> '' AND btrim(coalesce(twist, '')) <> '' AND btrim(coalesce(reveal_lead, '')) <> ''
    )
  )
);
CREATE INDEX IF NOT EXISTS idx_wrapped_story_contents_active ON wrapped_story_contents(locale, status);
ALTER TABLE wrapped_story_contents ENABLE ROW LEVEL SECURITY;

-- Insert-only history of every saved version of every language of every story.
CREATE TABLE IF NOT EXISTS wrapped_story_content_versions (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id        uuid        NOT NULL REFERENCES wrapped_story_templates(id) ON DELETE CASCADE,
  locale          text        NOT NULL CHECK (locale IN ('nl', 'en')),
  content_version int         NOT NULL,
  hook            text,
  story           text,
  twist           text,
  reveal_lead     text,
  together_text   text,
  status          text        NOT NULL,
  event           text        NOT NULL,   -- created | edited | approved | activated | deactivated | imported
  changed_by      uuid,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wrapped_story_versions_story ON wrapped_story_content_versions(story_id, locale, created_at DESC);
ALTER TABLE wrapped_story_content_versions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION reject_wrapped_story_versions_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'wrapped_story_content_versions is insert-only: % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS wrapped_story_versions_no_update ON wrapped_story_content_versions;
CREATE TRIGGER wrapped_story_versions_no_update BEFORE UPDATE ON wrapped_story_content_versions FOR EACH ROW EXECUTE FUNCTION reject_wrapped_story_versions_mutation();
DROP TRIGGER IF EXISTS wrapped_story_versions_no_delete ON wrapped_story_content_versions;
CREATE TRIGGER wrapped_story_versions_no_delete BEFORE DELETE ON wrapped_story_content_versions FOR EACH ROW EXECUTE FUNCTION reject_wrapped_story_versions_mutation();

-- 3. Together verification --------------------------------------------------
-- Together is offered only when the business says "yes" AND a LocalGifts Admin has verified it (verified_at set). Editing the answer
-- or the terms resets the verification (done in the services). Bare uuid for the admin, like the other admin-attributed columns.
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS together_verified_at timestamptz;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS together_verified_by uuid;

-- 4. Wish labels aligned with Master V2 (existing Wish IDs and system keys untouched) --------------------
UPDATE give_taxonomy_items SET label_nl = 'Geslaagd',           updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_graduation'       AND label_nl <> 'Geslaagd';
UPDATE give_taxonomy_items SET label_nl = 'Wat een prestatie',  updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_achievement'      AND label_nl <> 'Wat een prestatie';
UPDATE give_taxonomy_items SET label_nl = 'Jij bent bijzonder', updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_you_are_special'  AND label_nl <> 'Jij bent bijzonder';
UPDATE give_taxonomy_items SET label_nl = 'Goede gezondheid',   updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_good_health'      AND label_nl <> 'Goede gezondheid';
UPDATE give_taxonomy_items SET label_nl = 'Dit verdien je',     updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_you_deserve_this' AND label_nl <> 'Dit verdien je';
UPDATE give_taxonomy_items SET label_nl = 'Samen uit eten',     updated_at = now() WHERE "group" = 'goal_wish' AND system_key = 'gw_dinner_together'  AND label_nl <> 'Samen uit eten';

-- 5. The 45 official launch stories: DRAFT, empty text, NL + EN, mapped to the existing Wish IDs --------------
INSERT INTO wrapped_story_templates (story_number, internal_title, vibe_key) VALUES
  (1, 'Verjaardag – Brutaal – #001', 'cheeky'),
  (2, 'Verjaardag – Grappig – #002', 'funny'),
  (3, 'Verjaardag – Droog – #003', 'dry'),
  (4, 'Verjaardag – Feestelijk – #004', 'celebratory'),
  (5, 'Verjaardag – Mysterieus – #005', 'mysterious'),
  (223, 'Jubileum – Lief – #223', 'sweet'),
  (228, 'Feestdag – Feestelijk – #228', 'celebratory'),
  (233, 'Bijzonder moment – Stijlvol – #233', 'stylish'),
  (129, 'Geslaagd – Brutaal – #129', 'cheeky'),
  (139, 'Nieuwe baan – Grappig – #139', 'funny'),
  (149, 'Nieuw huis – Grappig – #149', 'funny'),
  (237, 'Wat een prestatie – Bemoedigend – #237', 'encouraging'),
  (45, 'Ik hou van je – Romantisch – #045', 'romantic'),
  (46, 'Ik hou van je – Lief – #046', 'sweet'),
  (47, 'Ik hou van je – Brutaal – #047', 'cheeky'),
  (29, 'Bedankt voor alles – Droog – #029', 'dry'),
  (30, 'Bedankt voor alles – Grappig – #030', 'funny'),
  (31, 'Bedankt voor alles – Lief – #031', 'sweet'),
  (159, 'Ik ben trots op je – Bemoedigend – #159', 'encouraging'),
  (242, 'Ik mis je – Lief – #242', 'sweet'),
  (167, 'Jij bent bijzonder – Stijlvol – #167', 'stylish'),
  (177, 'Beterschap – Grappig – #177', 'funny'),
  (246, 'Heel veel sterkte – Bemoedigend – #246', 'encouraging'),
  (249, 'Jij kunt dit! – Bemoedigend – #249', 'encouraging'),
  (253, 'Kop op – Droog – #253', 'dry'),
  (257, 'Ik ben er voor je – Lief – #257', 'sweet'),
  (260, 'Veel succes – Brutaal – #260', 'cheeky'),
  (264, 'Goede gezondheid – Lief – #264', 'sweet'),
  (267, 'Een mooie toekomst – Bemoedigend – #267', 'encouraging'),
  (271, 'Een nieuw begin – Bemoedigend – #271', 'encouraging'),
  (65, 'Zomaar – Grappig – #065', 'funny'),
  (66, 'Zomaar – Droog – #066', 'dry'),
  (67, 'Zomaar – Mysterieus – #067', 'mysterious'),
  (215, 'Ik denk aan je – Lief – #215', 'sweet'),
  (185, 'Dit verdien je – Brutaal – #185', 'cheeky'),
  (109, 'Ik heb iets voor je... – Mysterieus – #109', 'mysterious'),
  (110, 'Ik heb iets voor je... – Grappig – #110', 'funny'),
  (89, 'Samen uit eten – Grappig – #089', 'funny'),
  (90, 'Samen uit eten – Romantisch – #090', 'romantic'),
  (91, 'Samen uit eten – Brutaal – #091', 'cheeky'),
  (195, 'Tijd voor ons – Romantisch – #195', 'romantic'),
  (196, 'Tijd voor ons – Grappig – #196', 'funny'),
  (205, 'Samen iets leuks doen – Grappig – #205', 'funny'),
  (206, 'Samen iets leuks doen – Feestelijk – #206', 'celebratory'),
  (275, 'Herinneringen maken – Lief – #275', 'sweet')
ON CONFLICT (story_number) DO NOTHING;

INSERT INTO wrapped_story_wishes (story_id, wish_id)
SELECT t.id, w.id
FROM (VALUES
  (1, 'gw_birthday'),
  (2, 'gw_birthday'),
  (3, 'gw_birthday'),
  (4, 'gw_birthday'),
  (5, 'gw_birthday'),
  (223, 'gw_anniversary'),
  (228, 'gw_holiday'),
  (233, 'gw_special_moment'),
  (129, 'gw_graduation'),
  (139, 'gw_new_job'),
  (149, 'gw_new_home'),
  (237, 'gw_achievement'),
  (45, 'gw_i_love_you'),
  (46, 'gw_i_love_you'),
  (47, 'gw_i_love_you'),
  (29, 'gw_thank_you'),
  (30, 'gw_thank_you'),
  (31, 'gw_thank_you'),
  (159, 'gw_proud_of_you'),
  (242, 'gw_i_miss_you'),
  (167, 'gw_you_are_special'),
  (177, 'gw_get_well'),
  (246, 'gw_lots_of_strength'),
  (249, 'gw_you_can_do_this'),
  (253, 'gw_cheer_up'),
  (257, 'gw_i_am_here'),
  (260, 'gw_good_luck'),
  (264, 'gw_good_health'),
  (267, 'gw_bright_future'),
  (271, 'gw_new_beginning'),
  (65, 'gw_just_because'),
  (66, 'gw_just_because'),
  (67, 'gw_just_because'),
  (215, 'gw_thinking_of_you'),
  (185, 'gw_you_deserve_this'),
  (109, 'gw_something_for_you'),
  (110, 'gw_something_for_you'),
  (89, 'gw_dinner_together'),
  (90, 'gw_dinner_together'),
  (91, 'gw_dinner_together'),
  (195, 'gw_time_for_us'),
  (196, 'gw_time_for_us'),
  (205, 'gw_something_fun'),
  (206, 'gw_something_fun'),
  (275, 'gw_make_memories')
) AS m(story_number, wish_key)
JOIN wrapped_story_templates t ON t.story_number = m.story_number
JOIN give_taxonomy_items w ON w."group" = 'goal_wish' AND w.system_key = m.wish_key
ON CONFLICT DO NOTHING;

INSERT INTO wrapped_story_contents (story_id, locale, status)
SELECT t.id, l.locale, 'draft'
FROM wrapped_story_templates t CROSS JOIN (VALUES ('nl'), ('en')) AS l(locale)
WHERE t.is_test = false
ON CONFLICT (story_id, locale) DO NOTHING;
