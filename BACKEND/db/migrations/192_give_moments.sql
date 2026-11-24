-- ============================================================
-- Migration: 192_give_moments
-- LocalGifts 1.0 final brief (21 Oct 2026), sections 3-4: Give becomes three screens - nine Moments, budget + preference chips,
-- results - on top of the EXISTING GMC. Nothing is removed or renamed: the 30 Wishes, the 9 goals and the 19 subgoals stay exactly as
-- they are (they simply stop being shown), and the engine stays the only matching engine.
--
--   give3_moments               the nine Moments (M01 Birthday ... M09 For Myself)
--   give3_moment_wishes         each Moment's PRIMARY and SECONDARY Wish links (a separate table from the customer's explicitly selected
--                               Wishes, so the existing maximum of five explicit Wishes is untouched)
--   give3_occasion_moments      a specific occasion (Christmas, Mother's Day, ...) preselects the matching Moment; the occasion itself
--                               stays a separate context value
--   give3_preferences           the nine preference chips (ALL + 8 specific)
--   give3_preference_rules      what verified Gift data makes a Gift match a chip (a Wish, a Wish category, a refinement value or the
--                               Gift type). A Gift matches a chip when ANY of its rules matches; chips are combined with OR.
--
-- All of it is Admin-editable data (active flag, labels, order). Safe to re-run. The Moment -> Wish mapping and the chip rules below are
-- the client's tables (Moments) and a first proposal (chip rules); both must be validated on real staging data before launch.
-- ============================================================

CREATE TABLE IF NOT EXISTS give3_moments (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text        NOT NULL UNIQUE,
  code          text        NOT NULL UNIQUE CHECK (code ~ '^M[0-9]{2}$'),
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  is_self       boolean     NOT NULL DEFAULT false, -- M09 "For Myself": a self-purchase, not a gift for someone else
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);

CREATE TABLE IF NOT EXISTS give3_moment_wishes (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  moment_id  uuid        NOT NULL REFERENCES give3_moments(id) ON DELETE CASCADE,
  wish_id    uuid        NOT NULL REFERENCES give3_wishes(id) ON DELETE RESTRICT,
  kind       text        NOT NULL CHECK (kind IN ('primary', 'secondary')),
  position   int         NOT NULL DEFAULT 0,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  UNIQUE (moment_id, wish_id) -- a Wish is primary OR secondary within one Moment, never both
);
CREATE INDEX IF NOT EXISTS idx_give3_moment_wishes_wish ON give3_moment_wishes(wish_id);

CREATE TABLE IF NOT EXISTS give3_occasion_moments (
  occasion_option_id uuid        PRIMARY KEY REFERENCES give3_options(id) ON DELETE CASCADE,
  moment_id          uuid        NOT NULL REFERENCES give3_moments(id) ON DELETE CASCADE,
  created_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid
);

CREATE TABLE IF NOT EXISTS give3_preferences (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text        NOT NULL UNIQUE,
  code          text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z]+$'),
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  icon_key      text,
  is_all        boolean     NOT NULL DEFAULT false, -- "Everything": selected by default, no filtering
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid
);

CREATE TABLE IF NOT EXISTS give3_preference_rules (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  preference_id uuid        NOT NULL REFERENCES give3_preferences(id) ON DELETE CASCADE,
  rule_type     text        NOT NULL CHECK (rule_type IN ('wish', 'wish_category', 'refine_value', 'gift_type')),
  rule_value    text        NOT NULL, -- wish code | wish category code | refine value key | 'value' / 'offer'
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_by    uuid,
  UNIQUE (preference_id, rule_type, rule_value)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['give3_moments', 'give3_moment_wishes', 'give3_preferences', 'give3_preference_rules']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  EXECUTE 'ALTER TABLE give3_occasion_moments ENABLE ROW LEVEL SECURITY';
END $$;

-- ─── Seed: the nine Moments (client brief section 3, Screen 1). icon_key stays NULL: the app picks a lucide icon by key. ──
INSERT INTO give3_moments (key, code, label_nl, label_en, icon_key, is_self, display_order) VALUES
  ('birthday',      'M01', 'Verjaardag',               'Birthday',                  NULL, false, 1),
  ('holidays',      'M02', 'Feestdagen',               'Holidays',                  NULL, false, 2),
  ('celebrate',     'M03', 'Iets te vieren',           'Something to Celebrate',    NULL, false, 3),
  ('love',          'M04', 'Liefde & samen zijn',      'Love & Togetherness',       NULL, false, 4),
  ('thank_you',     'M05', 'Bedankt',                  'Thank You',                 NULL, false, 5),
  ('support',       'M06', 'Een steuntje in de rug',   'A Little Support',          NULL, false, 6),
  ('new_beginning', 'M07', 'Succes & nieuw begin',     'Success & New Beginnings',  NULL, false, 7),
  ('just_because',  'M08', 'Zomaar',                   'Just Because',              NULL, false, 8),
  ('for_myself',    'M09', 'Voor mezelf',              'For Myself',                NULL, true,  9)
ON CONFLICT (key) DO NOTHING;

-- ─── Seed: Moment -> Wish mapping (client brief section 4: primary table + secondary list) ──
INSERT INTO give3_moment_wishes (moment_id, wish_id, kind, position)
SELECT m.id, w.id, x.kind, x.pos
FROM (VALUES
  ('M01','primary',1,'0402'),('M01','primary',2,'0307'),('M01','primary',3,'0101'),
  ('M01','secondary',1,'0103'),('M01','secondary',2,'0202'),('M01','secondary',3,'0301'),('M01','secondary',4,'0408'),('M01','secondary',5,'0305'),('M01','secondary',6,'0302'),('M01','secondary',7,'0403'),
  ('M02','primary',1,'0402'),('M02','primary',2,'0107'),('M02','primary',3,'0106'),
  ('M02','secondary',1,'0103'),('M02','secondary',2,'0401'),('M02','secondary',3,'0404'),('M02','secondary',4,'0408'),('M02','secondary',5,'0105'),('M02','secondary',6,'0307'),('M02','secondary',7,'0407'),
  ('M03','primary',1,'0403'),('M03','primary',2,'0308'),('M03','primary',3,'0301'),
  ('M03','secondary',1,'0101'),('M03','secondary',2,'0202'),('M03','secondary',3,'0407'),('M03','secondary',4,'0408'),('M03','secondary',5,'0402'),('M03','secondary',6,'0304'),('M03','secondary',7,'0305'),('M03','secondary',8,'0303'),('M03','secondary',9,'0302'),
  ('M04','primary',1,'0101'),('M04','primary',2,'0107'),('M04','primary',3,'0202'),
  ('M04','secondary',1,'0102'),('M04','secondary',2,'0103'),('M04','secondary',3,'0105'),('M04','secondary',4,'0201'),('M04','secondary',5,'0301'),('M04','secondary',6,'0302'),('M04','secondary',7,'0305'),('M04','secondary',8,'0306'),('M04','secondary',9,'0308'),('M04','secondary',10,'0309'),('M04','secondary',11,'0401'),('M04','secondary',12,'0403'),
  ('M05','primary',1,'0404'),('M05','primary',2,'0401'),('M05','primary',3,'0103'),
  ('M05','secondary',1,'0104'),('M05','secondary',2,'0106'),('M05','secondary',3,'0201'),('M05','secondary',4,'0402'),('M05','secondary',5,'0403'),('M05','secondary',6,'0407'),('M05','secondary',7,'0102'),('M05','secondary',8,'0101'),
  ('M06','primary',1,'0201'),('M06','primary',2,'0404'),('M06','primary',3,'0401'),
  ('M06','secondary',1,'0104'),('M06','secondary',2,'0106'),('M06','secondary',3,'0203'),('M06','secondary',4,'0403'),('M06','secondary',5,'0107'),('M06','secondary',6,'0301'),('M06','secondary',7,'0402'),('M06','secondary',8,'0307'),
  ('M07','primary',1,'0403'),('M07','primary',2,'0407'),('M07','primary',3,'0303'),
  ('M07','secondary',1,'0301'),('M07','secondary',2,'0302'),('M07','secondary',3,'0304'),('M07','secondary',4,'0309'),('M07','secondary',5,'0404'),('M07','secondary',6,'0408'),('M07','secondary',7,'0201'),('M07','secondary',8,'0202'),('M07','secondary',9,'0203'),('M07','secondary',10,'0204'),('M07','secondary',11,'0502'),
  ('M08','primary',1,'0402'),('M08','primary',2,'0408'),('M08','primary',3,'0106'),
  ('M08','secondary',1,'0103'),('M08','secondary',2,'0104'),('M08','secondary',3,'0401'),('M08','secondary',4,'0501'),('M08','secondary',5,'0404'),('M08','secondary',6,'0403'),('M08','secondary',7,'0406'),('M08','secondary',8,'0407'),('M08','secondary',9,'0405'),
  ('M09','primary',1,'0201'),('M09','primary',2,'0202'),('M09','primary',3,'0204'),
  ('M09','secondary',1,'0203'),('M09','secondary',2,'0104'),('M09','secondary',3,'0105'),('M09','secondary',4,'0301'),('M09','secondary',5,'0302'),('M09','secondary',6,'0303'),('M09','secondary',7,'0304'),('M09','secondary',8,'0305'),('M09','secondary',9,'0306'),('M09','secondary',10,'0309'),('M09','secondary',11,'0405'),('M09','secondary',12,'0406'),('M09','secondary',13,'0408'),('M09','secondary',14,'0501'),('M09','secondary',15,'0502')
) AS x(moment_code, kind, pos, wish_code)
JOIN give3_moments m ON m.code = x.moment_code
JOIN give3_wishes  w ON w.code = x.wish_code
ON CONFLICT (moment_id, wish_id) DO NOTHING;

-- ─── Seed: occasion -> Moment (a PROPOSAL, not in the client brief: Admin can change it) ─────
INSERT INTO give3_occasion_moments (occasion_option_id, moment_id)
SELECT o.id, m.id
FROM (VALUES
  ('birthday', 'M01'), ('christmas', 'M02'), ('valentines', 'M04'), ('anniversary', 'M04'),
  ('mothers_day', 'M05'), ('fathers_day', 'M05'), ('thanks', 'M05'), ('new_start', 'M07'), ('just_because', 'M08')
) AS x(occasion_key, moment_code)
JOIN give3_options o ON o.kind = 'occasion' AND o.key = x.occasion_key
JOIN give3_moments m ON m.code = x.moment_code
ON CONFLICT (occasion_option_id) DO NOTHING;

-- ─── Seed: the nine preference chips (client brief section 3, Screen 2) ─────
INSERT INTO give3_preferences (key, code, label_nl, label_en, icon_key, is_all, display_order) VALUES
  ('all',        'ALL',        'Alles',                 'Everything',              NULL, true,  0),
  ('food',       'FOOD',       'Iets lekkers',          'Something Delicious',     NULL, false, 1),
  ('relax',      'RELAX',      'Ontspanning',           'Relaxation',              NULL, false, 2),
  ('experience', 'EXPERIENCE', 'Een belevenis',         'An Experience',           NULL, false, 3),
  ('physical',   'PHYSICAL',   'Iets tastbaars',        'Something Tangible',      NULL, false, 4),
  ('together',   'TOGETHER',   'Samen genieten',        'Enjoying Time Together',  NULL, false, 5),
  ('sport',      'SPORT',      'Sport & activiteiten',  'Sports & Activities',     NULL, false, 6),
  ('creative',   'CREATIVE',   'Creativiteit & cultuur','Creativity & Culture',    '🎨', false, 7),
  ('value',      'VALUE',      'Laat ze zelf kiezen',   'Let Them Choose',         NULL, false, 8)
ON CONFLICT (key) DO NOTHING;

-- ─── Seed: chip rules - PROPOSAL built only from verified Gift data (Wish links, Wish categories, Admin attributes, Gift type) ──
-- Wish categories: 0100 food & drink, 0200 wellness, 0300 experiences, 0400 gifts, 0500 services.
INSERT INTO give3_preference_rules (preference_id, rule_type, rule_value)
SELECT p.id, x.rule_type, x.rule_value
FROM (VALUES
  ('food',       'wish_category', '0100'), ('food', 'refine_value', 'good_food'), ('food', 'refine_value', 'food_drink'), ('food', 'refine_value', 'coffee_sweet'),
  ('relax',      'wish_category', '0200'), ('relax', 'refine_value', 'relax'), ('relax', 'refine_value', 'pampering'),
  ('experience', 'wish_category', '0300'), ('experience', 'refine_value', 'experience'), ('experience', 'refine_value', 'adventure'),
  ('physical',   'wish_category', '0400'), ('physical', 'refine_value', 'product'),
  ('together',   'wish', '0101'), ('together', 'wish', '0105'), ('together', 'wish', '0107'), ('together', 'wish', '0301'), ('together', 'wish', '0307'), ('together', 'refine_value', 'cosy'),
  ('sport',      'wish', '0303'), ('sport', 'wish', '0304'), ('sport', 'refine_value', 'sport'), ('sport', 'refine_value', 'active_fun'),
  ('creative',   'wish', '0302'), ('creative', 'wish', '0305'), ('creative', 'wish', '0306'), ('creative', 'wish', '0308'), ('creative', 'wish', '0309'), ('creative', 'refine_value', 'creative'), ('creative', 'refine_value', 'making'),
  ('value',      'gift_type', 'value'), ('value', 'wish', '0408')
) AS x(pref_key, rule_type, rule_value)
JOIN give3_preferences p ON p.key = x.pref_key
ON CONFLICT (preference_id, rule_type, rule_value) DO NOTHING;
