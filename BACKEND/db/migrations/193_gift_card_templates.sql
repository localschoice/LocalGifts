-- ============================================================
-- Migration: 193_gift_card_templates
-- LocalGifts 1.0 final brief (21 Oct 2026), section 6: nine reusable Gift Card templates (CARD01..CARD09) with a dynamic front-cover title,
-- an optional subtitle and an auto-suggested, editable NL/EN message; managed centrally by Admin with version control; a purchased card
-- must never change when a template is edited later.
--
--   gift_card_templates          the nine templates: visual `theme` key (the card art is drawn by the app), default title / subtitle /
--                                suggested message in NL + EN, `content_version` (bumped automatically whenever its content changes)
--   gift_card_template_versions  every content version of every template (written by a trigger, so ANY edit path is versioned)
--   gift_card_template_moments   which template a Give Moment suggests (one template per Moment; CARD09 = no Moment / direct purchase)
--   gift_card_template_occasions occasion -> template, with an optional title / subtitle / message of its own ("Get Well Soon" uses CARD06;
--                                a single template supports several occasions and titles). Empty override columns inherit the template.
--   lg_checkout_intents / gift_instances get the FROZEN card content that was bought (template, title, subtitle, content version), and
--   gift_instances also keeps the sender's name, so later template edits never change a purchased card.
--
-- Not a card for self-purchases (is_gift = false keeps these columns NULL). Safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS gift_card_templates (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text        NOT NULL UNIQUE CHECK (code ~ '^CARD[0-9]{2}$'),
  theme           text        NOT NULL,
  label_nl        text        NOT NULL,
  label_en        text        NOT NULL,
  title_nl        text        NOT NULL,
  title_en        text        NOT NULL,
  subtitle_nl     text,
  subtitle_en     text,
  message_nl      text        NOT NULL,
  message_en      text        NOT NULL,
  display_order   int         NOT NULL DEFAULT 0,
  active          boolean     NOT NULL DEFAULT true,
  content_version int         NOT NULL DEFAULT 1,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_by      uuid
);

CREATE TABLE IF NOT EXISTS gift_card_template_versions (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id     uuid        NOT NULL REFERENCES gift_card_templates(id) ON DELETE CASCADE,
  content_version int         NOT NULL,
  snapshot        jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  UNIQUE (template_id, content_version)
);

CREATE TABLE IF NOT EXISTS gift_card_template_moments (
  moment_id   uuid        PRIMARY KEY REFERENCES give3_moments(id) ON DELETE CASCADE, -- one suggested template per Moment
  template_id uuid        NOT NULL REFERENCES gift_card_templates(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid
);

CREATE TABLE IF NOT EXISTS gift_card_template_occasions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id  uuid        NOT NULL REFERENCES gift_card_templates(id) ON DELETE CASCADE,
  occasion_key text        NOT NULL UNIQUE, -- a checkout occasion value ('Get well') or a Give occasion key ('christmas')
  title_nl     text,
  title_en     text,
  subtitle_nl  text,
  subtitle_en  text,
  message_nl   text,
  message_en   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_by   uuid
);
CREATE INDEX IF NOT EXISTS idx_gift_card_template_occasions_template ON gift_card_template_occasions(template_id);

-- Versioning: the first row is version 1; any change to the card's CONTENT bumps content_version and stores a snapshot.
CREATE OR REPLACE FUNCTION gift_card_templates_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO gift_card_template_versions (template_id, content_version, snapshot, created_by)
    VALUES (NEW.id, NEW.content_version, to_jsonb(NEW), NEW.created_by) ON CONFLICT DO NOTHING;
    RETURN NEW;
  END IF;
  IF (NEW.theme, NEW.title_nl, NEW.title_en, NEW.subtitle_nl, NEW.subtitle_en, NEW.message_nl, NEW.message_en)
     IS DISTINCT FROM (OLD.theme, OLD.title_nl, OLD.title_en, OLD.subtitle_nl, OLD.subtitle_en, OLD.message_nl, OLD.message_en) THEN
    NEW.content_version := OLD.content_version + 1;
    INSERT INTO gift_card_template_versions (template_id, content_version, snapshot, created_by)
    VALUES (NEW.id, NEW.content_version, to_jsonb(NEW), NEW.updated_by);
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_card_templates_ins ON gift_card_templates;
CREATE TRIGGER trg_gift_card_templates_ins AFTER INSERT ON gift_card_templates FOR EACH ROW EXECUTE FUNCTION gift_card_templates_version();
DROP TRIGGER IF EXISTS trg_gift_card_templates_upd ON gift_card_templates;
CREATE TRIGGER trg_gift_card_templates_upd BEFORE UPDATE ON gift_card_templates FOR EACH ROW EXECUTE FUNCTION gift_card_templates_version();
DROP TRIGGER IF EXISTS trg_gift_card_template_occasions_updated_at ON gift_card_template_occasions;
CREATE TRIGGER trg_gift_card_template_occasions_updated_at BEFORE UPDATE ON gift_card_template_occasions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE gift_card_templates          ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_card_template_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_card_template_moments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_card_template_occasions ENABLE ROW LEVEL SECURITY;

-- Frozen card content on the order and on the gift that was bought.
ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS card_template_id    uuid REFERENCES gift_card_templates(id),
  ADD COLUMN IF NOT EXISTS card_title          text CHECK (card_title IS NULL OR char_length(card_title) <= 60),
  ADD COLUMN IF NOT EXISTS card_subtitle       text CHECK (card_subtitle IS NULL OR char_length(card_subtitle) <= 120),
  ADD COLUMN IF NOT EXISTS card_content_version int;
ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS card_template_id    uuid REFERENCES gift_card_templates(id),
  ADD COLUMN IF NOT EXISTS card_title          text,
  ADD COLUMN IF NOT EXISTS card_subtitle       text,
  ADD COLUMN IF NOT EXISTS card_content_version int,
  ADD COLUMN IF NOT EXISTS sender_name         text CHECK (sender_name IS NULL OR char_length(sender_name) <= 50);

-- ─── Seed: the nine templates (suggested copy is a proposal for the client to approve; Admin can edit it, edits are versioned) ──
INSERT INTO gift_card_templates (code, theme, label_nl, label_en, title_nl, title_en, subtitle_nl, subtitle_en, message_nl, message_en, display_order) VALUES
  ('CARD01', 'birthday', 'Verjaardag', 'Birthday',
   'Gefeliciteerd!', 'Happy Birthday!', 'Op een dag vol plezier', 'Here''s to a day full of joy',
   'Gefeliciteerd met je verjaardag! Ik hoop dat je dag vol plezier, gelach en alles waar je van houdt zit. Geniet van dit cadeautje, je verdient het!',
   'Happy birthday! I hope your day is filled with joy, laughter and everything you love. Enjoy this little treat, you deserve it!', 1),
  ('CARD02', 'holidays', 'Feestdagen', 'Holidays',
   'Fijne feestdagen', 'Happy Holidays', 'Warme wensen voor een gezellige tijd', 'Warm wishes for a cosy season',
   'Ik wens je warme en gezellige feestdagen! Hier is iets lekker lokaals om ze nog specialer te maken.',
   'Wishing you warm and cosy holidays! Here is a little something local to make them even more special.', 2),
  ('CARD03', 'celebrate', 'Iets te vieren', 'Something to Celebrate',
   'Laten we vieren!', 'Let''s Celebrate!', 'Gefeliciteerd met je mooie nieuws', 'Congratulations on your good news',
   'Gefeliciteerd! Dit verdient een feestje. Ik hoop dat dit cadeau het moment nog specialer maakt.',
   'Congratulations! This deserves a celebration. I hope this gift makes the moment even more special.', 3),
  ('CARD04', 'love', 'Liefde & samen zijn', 'Love & Togetherness',
   'Met liefde', 'With Love', 'Omdat jij zoveel voor me betekent', 'Because you mean the world to me',
   'Je betekent zo veel voor me. Ik hoop dat dit cadeau ons een moment geeft om samen van te genieten.',
   'You mean so much to me. I hope this gift gives us a moment to enjoy together.', 4),
  ('CARD05', 'thank_you', 'Bedankt', 'Thank You',
   'Dankjewel', 'Thank You', 'Met een heel dikke dankjewel', 'With a big thank you',
   'Heel erg bedankt voor alles wat je doet. Ik hoop dat dit cadeautje een glimlach op je gezicht tovert.',
   'Thank you so much for everything you do. I hope this little gift puts a smile on your face.', 5),
  ('CARD06', 'support', 'Een steuntje in de rug', 'A Little Support',
   'Ik denk aan je', 'Thinking of You', 'Iets kleins om je op te beuren', 'A little something to lift your spirits',
   'Ik stuur je een dikke knuffel. Ik hoop dat dit cadeautje je dag een beetje mooier maakt.',
   'Sending you a big hug. I hope this little gift brightens your day.', 6),
  ('CARD07', 'new_beginning', 'Succes & nieuw begin', 'Success & New Beginnings',
   'Een nieuw begin', 'New Beginnings', 'Veel succes met je volgende hoofdstuk', 'Best of luck on your next chapter',
   'Gefeliciteerd met deze mooie stap! Ik wens je veel succes en geluk in dit nieuwe hoofdstuk.',
   'Congratulations on this exciting step! I wish you all the success and happiness in this new chapter.', 7),
  ('CARD08', 'just_because', 'Zomaar', 'Just Because',
   'Zomaar', 'Just Because', 'Daar heb je geen reden voor nodig', 'No reason needed',
   'Geen bijzondere reden, ik wilde je gewoon iets leuks geven. Geniet ervan!',
   'No special occasion, I just wanted to give you something nice. Enjoy!', 8),
  ('CARD09', 'neutral', 'Neutraal LocalGifts', 'Neutral LocalGifts',
   'Een cadeau voor jou', 'A Gift for You', 'Iets lokaals, speciaal voor jou', 'Something local, just for you',
   'Ik hoop dat dit cadeau je iets moois brengt. Geniet ervan!',
   'I hope this gift brings you something nice. Enjoy!', 9)
ON CONFLICT (code) DO NOTHING;

-- Moment -> suggested template (M09 "For Myself" has no card; CARD09 is the direct-purchase default)
INSERT INTO gift_card_template_moments (moment_id, template_id)
SELECT m.id, t.id
FROM (VALUES ('M01','CARD01'),('M02','CARD02'),('M03','CARD03'),('M04','CARD04'),('M05','CARD05'),('M06','CARD06'),('M07','CARD07'),('M08','CARD08')) AS x(moment_code, card_code)
JOIN give3_moments m ON m.code = x.moment_code
JOIN gift_card_templates t ON t.code = x.card_code
ON CONFLICT (moment_id) DO NOTHING;

-- Occasion -> template (+ the occasions that carry their own title / message, e.g. Get Well Soon on CARD06 as in the brief's example)
INSERT INTO gift_card_template_occasions (template_id, occasion_key, title_nl, title_en, subtitle_nl, subtitle_en, message_nl, message_en)
SELECT t.id, x.occasion_key, x.title_nl, x.title_en, x.subtitle_nl, x.subtitle_en, x.message_nl, x.message_en
FROM (VALUES
  ('CARD01', 'Birthday',        NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD03', 'Congratulations', NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD06', 'Get well',        'Beterschap', 'Get Well Soon', 'Sterkte en een warme knuffel', 'Sending you strength and a warm hug',
   'Beterschap! Ik hoop dat je je snel weer de oude voelt. Tot die tijd verdien je iets lekkers. Geniet ervan!',
   'Wishing you a speedy recovery! I hope you''re feeling like yourself again soon. Until then, you deserve something lovely. Enjoy!'),
  ('CARD05', 'Thank you',       NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD08', 'Just because',    NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD09', 'Other occasion',  NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD01', 'birthday',        NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD02', 'christmas',       'Fijne kerst', 'Merry Christmas', 'Warme wensen voor een gezellige kerst', 'Warm wishes for a cosy Christmas', NULL, NULL),
  ('CARD04', 'valentines',      'Fijne Valentijnsdag', 'Happy Valentine''s Day', NULL, NULL, NULL, NULL),
  ('CARD05', 'mothers_day',     'Fijne Moederdag', 'Happy Mother''s Day', 'Omdat je de allerbeste bent', 'Because you are simply the best', NULL, NULL),
  ('CARD05', 'fathers_day',     'Fijne Vaderdag', 'Happy Father''s Day', 'Omdat je de allerbeste bent', 'Because you are simply the best', NULL, NULL),
  ('CARD04', 'anniversary',     'Gefeliciteerd met jullie jubileum', 'Happy Anniversary', 'Op nog veel mooie jaren', 'Here''s to many more years', NULL, NULL),
  ('CARD05', 'thanks',          NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD07', 'new_start',       NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD08', 'just_because',    NULL, NULL, NULL, NULL, NULL, NULL),
  ('CARD09', 'other',           NULL, NULL, NULL, NULL, NULL, NULL)
) AS x(card_code, occasion_key, title_nl, title_en, subtitle_nl, subtitle_en, message_nl, message_en)
JOIN gift_card_templates t ON t.code = x.card_code
ON CONFLICT (occasion_key) DO NOTHING;
