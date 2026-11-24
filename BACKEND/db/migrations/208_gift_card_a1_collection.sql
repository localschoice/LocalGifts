-- ============================================================
-- Migration: 208_gift_card_a1_collection
-- A1 (15 greeting cards), data part. Needs 207. Safe to re-run: a card that already has this art_version is left alone, so a re-run never
-- undoes Admin edits, and the Moment / occasion links only move on the first run.
--
-- Copy comes from the client's CARD_COPY.json (client decision: the Noir collection replaces the live CARD01-CARD13 under the same ids and adds
-- CARD14 + CARD15). message_nl/en hold the middle line of the pack's sample message; "Lieve <name>," and "Liefs, <sender>" are built from
-- the real names, the sample names Sophie and Emma are never stored.
--
-- Sold Gifts: each template update below goes through gift_card_templates_version(), so the old content stays in
-- gift_card_template_versions and the reveal reads theme + art from the Gift's own card_content_version. CARD98 (inactive test row) is not touched.
-- ============================================================

BEGIN;

-- First run only: existing Give Moment and occasion links would otherwise keep pointing at ids that now hold a different card.
-- Design decision (not in the pack): each link goes to the card that fits its meaning, using the pack's own top-three as the guide.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM gift_card_templates WHERE code = 'CARD01' AND art_version IS NULL) THEN
    UPDATE gift_card_template_occasions o SET template_id = t.id
    FROM (VALUES
      ('birthday','CARD03'),('Birthday','CARD03'),
      ('anniversary','CARD05'),('Anniversary','CARD05'),('valentines','CARD05'),('Love','CARD05'),
      ('thanks','CARD02'),('Thank you','CARD02'),('mothers_day','CARD02'),('fathers_day','CARD02'),
      ('just_because','CARD04'),('Just because','CARD04')
    ) AS x(occasion_key, code)
    JOIN gift_card_templates t ON t.code = x.code
    WHERE o.occasion_key = x.occasion_key;

    INSERT INTO gift_card_template_moments (moment_id, template_id)
    SELECT m.id, t.id
    FROM (VALUES
      ('birthday','CARD03'),('holidays','CARD02'),('celebrate','CARD03'),('love','CARD05'),
      ('thank_you','CARD02'),('support','CARD06'),('new_beginning','CARD07'),('just_because','CARD04')
    ) AS x(moment_key, code)
    JOIN give3_moments m ON m.key = x.moment_key
    JOIN gift_card_templates t ON t.code = x.code
    ON CONFLICT (moment_id) DO UPDATE SET template_id = EXCLUDED.template_id;
  END IF;
END;
$$;

INSERT INTO gift_card_templates (code, theme, label_nl, label_en, title_nl, title_en, subtitle_nl, subtitle_en, message_nl, message_en, display_order, active, art_version, subtitle_allowed) VALUES
  ('CARD01', 'a1_noir', 'Noir', 'Noir',
   'Voor jou. Met klasse.', 'For you. With style.', 'Een bijzonder gebaar.', 'A thoughtful gesture.',
   'Voor al die momenten waarop je nét iets extra’s verdient. Geniet van iets bijzonders.',
   'For all those moments when you deserve a little something extra. Enjoy something special.', 1, true, 'a1-v1', true),
  ('CARD02', 'a1_ivory_bloom', 'Ivory Bloom', 'Ivory Bloom',
   'Een bijzonder gebaar', 'A thoughtful gesture', 'Speciaal voor jou.', 'Just for you.',
   'Omdat jij zo vaak aan anderen denkt, is dit keer iets moois voor jou.',
   'You are always thinking of others. This time, something lovely is just for you.', 2, true, 'a1-v1', true),
  ('CARD03', 'a1_confetti', 'Confetti', 'Confetti',
   'Van harte!', 'Celebrate!', 'Dit moment is voor jou.', 'This moment is yours.',
   'Er valt iets te vieren! Ik hoop dat jouw dag net zo leuk wordt als jij.',
   'There is something to celebrate! I hope your day is every bit as lovely as you.', 3, true, 'a1-v1', true),
  ('CARD04', 'a1_surprise', 'Surprise', 'Surprise',
   'Er staat iets leuks klaar!', 'A little surprise!', 'Helemaal voor jou.', 'Just for you.',
   'Zomaar, omdat ik je graag zie lachen. Geniet van jouw verrassing!',
   'Just because I love seeing you smile. Enjoy your little surprise!', 4, true, 'a1-v1', true),
  ('CARD05', 'a1_blush', 'Blush', 'Blush',
   'Voor iemand bijzonders', 'For someone special', 'Met liefde gegeven.', 'Given with love.',
   'Sommige mensen maken alles een beetje mooier. Jij bent er één van.',
   'Some people make everything a little brighter. You are one of them.', 5, true, 'a1-v1', true),
  ('CARD06', 'a1_golden_hour', 'Golden Hour', 'Golden Hour',
   'Ik denk aan je', 'Thinking of you', 'Een gebaar uit het hart.', 'A gesture from the heart.',
   'Even een berichtje om je te laten weten dat ik aan je denk.',
   'Just a little something to let you know you are on my mind.', 6, true, 'a1-v1', true),
  ('CARD07', 'a1_lucky', 'Lucky', 'Lucky',
   'Geluk voor jou', 'Good things ahead', 'Op alles wat komt.', 'To all that lies ahead.',
   'Heel veel succes met alles wat je te wachten staat. Ik geloof in je!',
   'Wishing you all the best for what is ahead. I believe in you!', 7, true, 'a1-v1', true),
  ('CARD08', 'a1_afterglow', 'Afterglow', 'Afterglow',
   'Tijd voor ons', 'Time for us', 'Samen is mooier.', 'Better together.',
   'De mooiste momenten zijn vaak de momenten die we samen delen. Op nog veel meer!',
   'The best moments are the ones we share. Here is to many more!', 8, true, 'a1-v1', true),
  ('CARD09', 'a1_botanic', 'Botanic', 'Botanic',
   'Speciaal voor jou', 'Just for you', 'Omdat je het verdient.', 'Because you deserve it.',
   'Een klein gebaar, gewoon om je dag net iets fijner te maken.',
   'A small gesture, just to make your day a little brighter.', 9, true, 'a1-v1', true),
  ('CARD10', 'a1_emerald', 'Emerald', 'Emerald',
   'Geniet ervan', 'Enjoy every moment', 'Een moment helemaal voor jou.', 'A moment just for you.',
   'Soms is er maar één reden nodig: jij verdient dit. Geniet ervan!',
   'Sometimes no reason is needed. You deserve this. Enjoy!', 10, true, 'a1-v1', true),
  ('CARD11', 'a1_art_deco', 'Art Deco', 'Art Deco',
   'Voor jou, met klasse', 'For you, with style', 'Een bijzonder cadeau.', 'A thoughtful gift.',
   'Voor iemand met smaak. Ik hoop dat dit cadeau je een mooie avond bezorgt.',
   'For someone with impeccable taste. I hope this gift makes your evening.', 11, true, 'a1-v1', true),
  ('CARD12', 'a1_moonlight', 'Moonlight', 'Moonlight',
   'Op naar avontuur', 'Adventure awaits', 'Voor mooie herinneringen.', 'For wonderful memories.',
   'Tijd om iets nieuws te ontdekken. Ik wens je heel veel mooie momenten!',
   'Time to discover something new. Wishing you wonderful adventures!', 12, true, 'a1-v1', true),
  ('CARD13', 'a1_momentum', 'Momentum', 'Momentum',
   'Ga er vol voor!', 'Go all in!', 'Dit is jouw moment.', 'This is your moment.',
   'Jij kunt dit. Ga ervoor, maak herinneringen en vergeet vooral niet te genieten.',
   'You have got this. Go for it, make memories and remember to enjoy every moment.', 13, true, 'a1-v1', true),
  ('CARD14', 'a1_midnight_bloom', 'Midnight Bloom', 'Midnight Bloom',
   'Neem tijd voor jezelf', 'Time for yourself', 'Een moment van rust.', 'A moment to recharge.',
   'Even niets moeten. Alleen ontspannen en genieten. Dit moment is voor jou.',
   'No to-do list. No rush. Just relax and enjoy. This moment is yours.', 14, true, 'a1-v1', true),
  ('CARD15', 'a1_blue_spark', 'Blue Spark', 'Blue Spark',
   'Van harte!', 'Here’s to you!', 'Een moment om te vieren.', 'A moment worth celebrating.',
   'Vandaag draait om jou. Vier het op jouw manier en geniet van je cadeau!',
   'Today is all about you. Celebrate your way and enjoy your gift!', 15, true, 'a1-v1', true)
ON CONFLICT (code) DO UPDATE SET
  theme = EXCLUDED.theme, label_nl = EXCLUDED.label_nl, label_en = EXCLUDED.label_en,
  title_nl = EXCLUDED.title_nl, title_en = EXCLUDED.title_en, subtitle_nl = EXCLUDED.subtitle_nl, subtitle_en = EXCLUDED.subtitle_en,
  message_nl = EXCLUDED.message_nl, message_en = EXCLUDED.message_en, display_order = EXCLUDED.display_order, active = EXCLUDED.active,
  art_version = EXCLUDED.art_version, subtitle_allowed = EXCLUDED.subtitle_allowed
WHERE gift_card_templates.art_version IS DISTINCT FROM EXCLUDED.art_version;

INSERT INTO gift_card_moments (key, label_nl, label_en, display_order) VALUES
  ('celebrate', 'Iets te vieren', 'Something to celebrate', 1),
  ('achievement', 'Een succes belonen', 'Celebrate an achievement', 2),
  ('love', 'Liefde laten voelen', 'Show your love', 3),
  ('appreciation', 'Waardering laten zien', 'Show appreciation', 4),
  ('be_there', 'Er voor iemand zijn', 'Be there for someone', 5),
  ('boost', 'Een boost geven', 'Give a boost', 6),
  ('luck', 'Geluk meegeven', 'Wish someone luck', 7),
  ('just_because', 'Zomaar blij maken', 'Just because', 8),
  ('together', 'Samen genieten', 'Enjoy together', 9)
ON CONFLICT (key) DO NOTHING;

INSERT INTO gift_card_moment_cards (moment_id, rank, template_id)
SELECT m.id, x.rank, t.id
FROM (VALUES
  ('celebrate', 1, 'CARD03'), ('celebrate', 2, 'CARD15'), ('celebrate', 3, 'CARD11'),
  ('achievement', 1, 'CARD01'), ('achievement', 2, 'CARD13'), ('achievement', 3, 'CARD11'),
  ('love', 1, 'CARD05'), ('love', 2, 'CARD08'), ('love', 3, 'CARD02'),
  ('appreciation', 1, 'CARD02'), ('appreciation', 2, 'CARD10'), ('appreciation', 3, 'CARD01'),
  ('be_there', 1, 'CARD06'), ('be_there', 2, 'CARD14'), ('be_there', 3, 'CARD02'),
  ('boost', 1, 'CARD12'), ('boost', 2, 'CARD13'), ('boost', 3, 'CARD01'),
  ('luck', 1, 'CARD07'), ('luck', 2, 'CARD15'), ('luck', 3, 'CARD03'),
  ('just_because', 1, 'CARD04'), ('just_because', 2, 'CARD09'), ('just_because', 3, 'CARD02'),
  ('together', 1, 'CARD08'), ('together', 2, 'CARD11'), ('together', 3, 'CARD10')
) AS x(moment_key, rank, code)
JOIN gift_card_moments m ON m.key = x.moment_key
JOIN gift_card_templates t ON t.code = x.code
ON CONFLICT DO NOTHING;

COMMIT;

NOTIFY pgrst, 'reload schema';
