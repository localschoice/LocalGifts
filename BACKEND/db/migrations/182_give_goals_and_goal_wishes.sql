-- ============================================================
-- Migration: 182_give_goals_and_goal_wishes
-- #52 Give 2.0 (part A) - the 7 goals and 30 wishes of the new Give wizard
-- ("Goal + wish" step), kept in the SAME admin-managed taxonomy table the
-- categories / outcomes ('wish' group) / attributes already use, so labels,
-- icon, order and active state are editable in Taxonomy Settings and bump
-- taxonomyVersion like every other group.
--
--   * 'goal'       the 7 goals
--   * 'goal_wish'  the 30 wishes, each filed under exactly one goal
--                  (`goal_id`)
--   * gift_give_goal_wishes   Gift -> wish join. A Gift matches a goal when
--                  it carries any wish filed under that goal.
--
-- The existing 'wish' group (10 rows) is the spec's "desired outcomes" - it
-- is untouched here.
--
-- NL labels below are PLACEHOLDERS until the approved #52 v52.1 wording is
-- supplied by the client (docs/GIVE_2_MAPPING.md, flag 1).
-- Safe to re-run: every statement is idempotent.
-- ============================================================

ALTER TABLE give_taxonomy_items DROP CONSTRAINT IF EXISTS give_taxonomy_items_group_check;
ALTER TABLE give_taxonomy_items ADD CONSTRAINT give_taxonomy_items_group_check
  CHECK ("group" IN ('category', 'preference', 'occasion', 'wish', 'attribute_group', 'attribute', 'goal', 'goal_wish'));

ALTER TABLE give_taxonomy_items ADD COLUMN IF NOT EXISTS goal_id uuid REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT;

ALTER TABLE give_taxonomy_items DROP CONSTRAINT IF EXISTS give_taxonomy_goal_pairing;
ALTER TABLE give_taxonomy_items ADD CONSTRAINT give_taxonomy_goal_pairing CHECK (
  ("group" = 'goal_wish' AND goal_id IS NOT NULL) OR
  ("group" <> 'goal_wish' AND goal_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_give_taxonomy_goal ON give_taxonomy_items(goal_id);

CREATE OR REPLACE FUNCTION enforce_give_taxonomy_goal_is_goal()
RETURNS trigger AS $$
BEGIN
  IF NEW.goal_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE id = NEW.goal_id AND "group" = 'goal') THEN
      RAISE EXCEPTION 'goal_id % does not reference a goal row', NEW.goal_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_give_taxonomy_goal_is_goal ON give_taxonomy_items;
CREATE TRIGGER trg_give_taxonomy_goal_is_goal
  BEFORE INSERT OR UPDATE ON give_taxonomy_items
  FOR EACH ROW EXECUTE FUNCTION enforce_give_taxonomy_goal_is_goal();

-- Gift -> wish join (same shape/posture as gift_attributes, migration 177).
CREATE TABLE IF NOT EXISTS gift_give_goal_wishes (
  gift_id      uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  goal_wish_id uuid        NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gift_id, goal_wish_id)
);

CREATE INDEX IF NOT EXISTS idx_gift_give_goal_wishes_wish ON gift_give_goal_wishes(goal_wish_id);

CREATE OR REPLACE FUNCTION enforce_gift_goal_wish_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE id = NEW.goal_wish_id AND "group" = 'goal_wish') THEN
    RAISE EXCEPTION 'goal_wish_id % does not reference a goal_wish row', NEW.goal_wish_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_goal_wish_group ON gift_give_goal_wishes;
CREATE TRIGGER trg_gift_goal_wish_group
  BEFORE INSERT OR UPDATE ON gift_give_goal_wishes
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_goal_wish_group();

ALTER TABLE gift_give_goal_wishes ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: reads/writes go through the service role.

-- 7 goals
INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order) VALUES

  ('goal_celebrate', 'goal', 'Vieren', 'Celebrate', 'gift', 1),
  ('goal_congratulate', 'goal', 'Feliciteren', 'Congratulate', 'star', 2),
  ('goal_love_appreciation', 'goal', 'Liefde & waardering', 'Love & appreciation', 'heart', 3),
  ('goal_support', 'goal', 'Steunen', 'Support', 'smile', 4),
  ('goal_wish_well', 'goal', 'Het beste wensen', 'Wish someone well', 'sun', 5),
  ('goal_surprise', 'goal', 'Verrassen', 'Surprise', 'sparkles', 6),
  ('goal_experience_together', 'goal', 'Samen beleven', 'Experience together', 'users', 7)
ON CONFLICT (system_key) DO NOTHING;

-- 30 wishes (NL = placeholder wording)
INSERT INTO give_taxonomy_items (system_key, "group", goal_id, label_nl, label_en, icon_key, display_order)
SELECT v.system_key, 'goal_wish', g.id, v.label_nl, v.label_en, NULL, v.display_order
FROM (VALUES
  ('gw_birthday','goal_celebrate','Verjaardag','Birthday',1),
  ('gw_anniversary','goal_celebrate','Jubileum','Anniversary',2),
  ('gw_holiday','goal_celebrate','Feestdag','Holiday',3),
  ('gw_special_moment','goal_celebrate','Bijzonder moment','Special moment',4),
  ('gw_graduation','goal_congratulate','Afgestudeerd','Graduation',1),
  ('gw_new_job','goal_congratulate','Nieuwe baan','New job',2),
  ('gw_new_home','goal_congratulate','Nieuw huis','New home',3),
  ('gw_achievement','goal_congratulate','Wat een prestatie!','What an achievement!',4),
  ('gw_i_love_you','goal_love_appreciation','Ik hou van je','I love you',1),
  ('gw_thank_you','goal_love_appreciation','Bedankt voor alles','Thank you for everything',2),
  ('gw_proud_of_you','goal_love_appreciation','Ik ben trots op je','I am proud of you',3),
  ('gw_i_miss_you','goal_love_appreciation','Ik mis je','I miss you',4),
  ('gw_you_are_special','goal_love_appreciation','Je bent bijzonder','You are special',5),
  ('gw_get_well','goal_support','Beterschap','Get well soon',1),
  ('gw_lots_of_strength','goal_support','Heel veel sterkte','Lots of strength',2),
  ('gw_you_can_do_this','goal_support','Jij kunt dit!','You can do this!',3),
  ('gw_cheer_up','goal_support','Kop op','Cheer up',4),
  ('gw_i_am_here','goal_support','Ik ben er voor je','I am here for you',5),
  ('gw_good_luck','goal_wish_well','Veel succes','Good luck',1),
  ('gw_good_health','goal_wish_well','Een goede gezondheid','Good health',2),
  ('gw_bright_future','goal_wish_well','Een mooie toekomst','A bright future',3),
  ('gw_new_beginning','goal_wish_well','Een nieuw begin','A new beginning',4),
  ('gw_just_because','goal_surprise','Zomaar','Just because',1),
  ('gw_thinking_of_you','goal_surprise','Ik denk aan je','Thinking of you',2),
  ('gw_you_deserve_this','goal_surprise','Je verdient dit','You deserve this',3),
  ('gw_something_for_you','goal_surprise','Ik heb iets voor je...','I have something for you...',4),
  ('gw_dinner_together','goal_experience_together','Samen dineren','Dinner together',1),
  ('gw_time_for_us','goal_experience_together','Tijd voor ons','Time for us',2),
  ('gw_something_fun','goal_experience_together','Samen iets leuks doen','Do something fun together',3),
  ('gw_make_memories','goal_experience_together','Herinneringen maken','Make memories',4)
) AS v(system_key, goal_key, label_nl, label_en, display_order)
JOIN give_taxonomy_items g ON g.system_key = v.goal_key AND g."group" = 'goal'
ON CONFLICT (system_key) DO NOTHING;
