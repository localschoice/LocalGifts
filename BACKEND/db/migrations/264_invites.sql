-- 264: Invite V2 FINAL (client package 1 Dec 2026): free personal invitations shared via a link / WhatsApp.
--   * lg_invite_formats              the ONE central format library (moments, tags, default card front + message, NL/EN). Seeded below with
--                                    LocalGifts default texts (the client's final library is still open); Admin / the client can replace
--                                    any row. A rerun never overwrites an edited row (ON CONFLICT DO NOTHING).
--   * lg_invitations                 one invitation: the organiser's customer id, an unguessable share token, card front, details, options.
--                                    status active | cancelled ("past" is derived from the event date).
--   * lg_invitation_responses        RSVP (optional, off by default): name, Yes / Maybe / No, number of people, optional note. No account,
--                                    no email. The guest edits through a personal token; only its SHA-256 hash is stored.
--   * lg_invitation_wishlist_links   per-invitation access to the organiser's Wishlist (migration 263): its own revocable token, tied to the
--                                    Wishlist share row that was active when the organiser consented. Disabling it or cancelling the
--                                    invitation revokes this link only; revoking the global share (global deactivation) makes every link
--                                    that points at it stop working; a revoked link is frozen and never revives.
-- Requires 263 (lg_wishlists, lg_wishlist_shares). Server-side only (service role). Idempotent: every statement can run twice.
BEGIN;

CREATE TABLE IF NOT EXISTS lg_invite_formats (
  key         text        PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{2,40}$'),
  sort_order  integer     NOT NULL DEFAULT 100,
  featured    boolean     NOT NULL DEFAULT false,
  active      boolean     NOT NULL DEFAULT true,
  emoji       text,
  bg_color    text        NOT NULL DEFAULT '#F7F1E8' CHECK (bg_color ~ '^#[0-9A-Fa-f]{6}$'),
  label_nl    text        NOT NULL,
  label_en    text        NOT NULL,
  tags        text[]      NOT NULL DEFAULT '{}',
  lines_nl    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  lines_en    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  message_nl  text        NOT NULL DEFAULT '',
  message_en  text        NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lg_invitations (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid        NOT NULL,
  token             text        NOT NULL UNIQUE CHECK (char_length(token) >= 32),
  format_key        text,
  locale            text        NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl', 'en')),
  title             text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  front             jsonb       NOT NULL DEFAULT '{}'::jsonb,
  message           text        CHECK (message IS NULL OR char_length(message) <= 600),
  sender_name       text        CHECK (sender_name IS NULL OR char_length(sender_name) <= 60),
  event_date        date,
  start_time        text        CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time          text        CHECK (end_time IS NULL OR end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  address           text        CHECK (address IS NULL OR char_length(address) <= 300),
  lat               double precision,
  lng               double precision,
  place_name        text        CHECK (place_name IS NULL OR char_length(place_name) <= 100),
  location_note     text        CHECK (location_note IS NULL OR char_length(location_note) <= 100),
  emoji             text        CHECK (emoji IS NULL OR char_length(emoji) <= 16),
  rsvp_enabled      boolean     NOT NULL DEFAULT false,
  rsvp_deadline     date,
  rsvp_allow_guests boolean     NOT NULL DEFAULT false,
  status            text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_invitations_customer ON lg_invitations (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lg_invitation_responses (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id   uuid        NOT NULL REFERENCES lg_invitations(id) ON DELETE CASCADE,
  edit_token_hash text        NOT NULL UNIQUE CHECK (char_length(edit_token_hash) = 64),
  name            text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  status          text        NOT NULL CHECK (status IN ('yes', 'maybe', 'no')),
  guests          integer     NOT NULL DEFAULT 1 CHECK (guests BETWEEN 1 AND 20),
  note            text        CHECK (note IS NULL OR char_length(note) <= 250),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_invitation_responses_invitation ON lg_invitation_responses (invitation_id, created_at);

CREATE TABLE IF NOT EXISTS lg_invitation_wishlist_links (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid        NOT NULL REFERENCES lg_invitations(id) ON DELETE CASCADE,
  wishlist_id   uuid        NOT NULL REFERENCES lg_wishlists(id) ON DELETE CASCADE,
  share_id      uuid        NOT NULL REFERENCES lg_wishlist_shares(id) ON DELETE CASCADE,
  token         text        NOT NULL UNIQUE CHECK (char_length(token) >= 32),
  consented_at  timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_invitation_wishlist_links_active ON lg_invitation_wishlist_links (invitation_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_lg_invitation_wishlist_links_share ON lg_invitation_wishlist_links (share_id);

-- A revoked invitation link never works again: token, targets and revocation are frozen.
CREATE OR REPLACE FUNCTION lg_invitation_wishlist_links_freeze() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.token IS DISTINCT FROM OLD.token OR NEW.invitation_id IS DISTINCT FROM OLD.invitation_id
     OR NEW.wishlist_id IS DISTINCT FROM OLD.wishlist_id OR NEW.share_id IS DISTINCT FROM OLD.share_id THEN
    RAISE EXCEPTION 'invitation wishlist link is immutable';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'a revoked invitation wishlist link is immutable';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS lg_invitation_wishlist_links_freeze ON lg_invitation_wishlist_links;
CREATE TRIGGER lg_invitation_wishlist_links_freeze BEFORE UPDATE ON lg_invitation_wishlist_links FOR EACH ROW EXECUTE FUNCTION lg_invitation_wishlist_links_freeze();

-- Default format library (LocalGifts default texts, replaceable by Admin / the client).
INSERT INTO lg_invite_formats (key, sort_order, featured, emoji, bg_color, label_nl, label_en, tags, lines_nl, lines_en, message_nl, message_en) VALUES
  ('verjaardag', 10, true, '🎂', '#F9E1DC', 'Verjaardag', 'Birthday', ARRAY['verjaardag', 'jarig', 'birthday', 'feest', 'party', 'taart', 'cake']::text[], '[{"text":"JE BENT UITGENODIGD","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Samen mijn","font":"italic","size":38,"color":"#3A1F1D"},{"text":"verjaardag vieren!","font":"italic","size":38,"color":"#3A1F1D"}]'::jsonb, '[{"text":"YOU''RE INVITED","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Come celebrate","font":"italic","size":38,"color":"#3A1F1D"},{"text":"my birthday!","font":"italic","size":38,"color":"#3A1F1D"}]'::jsonb, 'Ik word een jaartje ouder en vier dat graag met jou. Ik hoop dat je erbij bent!', 'I''m turning a year older and would love to celebrate with you. I hope you can make it!'),
  ('samen_tafelen', 20, true, '🍽️', '#F3E7D7', 'Samen tafelen', 'Dinner together', ARRAY['tafelen', 'eten', 'diner', 'dinner', 'lunch', 'brunch', 'restaurant', 'etentje']::text[], '[{"text":"UITNODIGING","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Samen","font":"script","size":40,"color":"#3A1F1D"},{"text":"tafelen","font":"serif","size":52,"color":"#3A1F1D"}]'::jsonb, '[{"text":"INVITATION","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Dinner","font":"script","size":40,"color":"#3A1F1D"},{"text":"together","font":"serif","size":52,"color":"#3A1F1D"}]'::jsonb, 'Een avond met lekker eten en goed gezelschap. Schuif je aan?', 'An evening of good food and great company. Will you join us at the table?'),
  ('samen_eropuit', 30, true, '🧺', '#E3EEDF', 'Samen eropuit', 'Day out together', ARRAY['eropuit', 'uitje', 'dagje uit', 'day out', 'trip', 'picknick', 'picnic', 'wandelen']::text[], '[{"text":"ZIN IN EEN UITJE?","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Samen","font":"script","size":40,"color":"#3A1F1D"},{"text":"eropuit!","font":"serif","size":50,"color":"#3A1F1D"}]'::jsonb, '[{"text":"FANCY A DAY OUT?","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Let''s go","font":"script","size":40,"color":"#3A1F1D"},{"text":"together!","font":"serif","size":50,"color":"#3A1F1D"}]'::jsonb, 'Tijd voor een dag samen eropuit. Ga je mee?', 'Time for a day out together. Are you in?'),
  ('feest_borrel', 40, true, '🥂', '#FBE7D3', 'Feest & borrel', 'Party & drinks', ARRAY['feest', 'borrel', 'party', 'drinks', 'proosten', 'cheers', 'vrijdagmiddagborrel']::text[], '[{"text":"JE BENT UITGENODIGD","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Feest &","font":"serif","size":46,"color":"#3A1F1D"},{"text":"borrel","font":"script","size":42,"color":"#3A1F1D"}]'::jsonb, '[{"text":"YOU''RE INVITED","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Party &","font":"serif","size":46,"color":"#3A1F1D"},{"text":"drinks","font":"script","size":42,"color":"#3A1F1D"}]'::jsonb, 'Proosten, kletsen en het glas heffen. Vier je het met ons mee?', 'Cheers, chats and raised glasses. Will you celebrate with us?'),
  ('jubileum', 50, true, '🎊', '#F4EBD0', 'Jubileum', 'Anniversary', ARRAY['jubileum', 'anniversary', 'jaar', 'years', 'getrouwd', 'werkjubileum']::text[], '[{"text":"WE VIEREN HET","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Ons","font":"script","size":40,"color":"#3A1F1D"},{"text":"jubileum","font":"serif","size":50,"color":"#3A1F1D"}]'::jsonb, '[{"text":"WE''RE CELEBRATING","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Our","font":"script","size":40,"color":"#3A1F1D"},{"text":"anniversary","font":"serif","size":44,"color":"#3A1F1D"}]'::jsonb, 'Een mijlpaal om samen bij stil te staan. We vieren het graag met jou.', 'A milestone worth marking together. We''d love to celebrate it with you.'),
  ('liefde', 60, true, '❤️', '#F8D9DD', 'Liefde', 'Love', ARRAY['liefde', 'love', 'date', 'valentijn', 'valentine', 'romantisch', 'romantic']::text[], '[{"text":"VOOR JOU","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Een avond","font":"italic","size":38,"color":"#3A1F1D"},{"text":"met z''n tweeën","font":"script","size":38,"color":"#3A1F1D"}]'::jsonb, '[{"text":"FOR YOU","font":"sans","size":13,"color":"#9B1C2C"},{"text":"An evening","font":"italic","size":38,"color":"#3A1F1D"},{"text":"for the two of us","font":"script","size":34,"color":"#3A1F1D"}]'::jsonb, 'Even alleen wij twee. Ik kijk er nu al naar uit.', 'Just the two of us. I''m already looking forward to it.'),
  ('mijlpaal', 70, true, '🏆', '#E2E8F3', 'Mijlpaal', 'Milestone', ARRAY['mijlpaal', 'milestone', 'geslaagd', 'diploma', 'graduation', 'promotie', 'pensioen', 'retirement']::text[], '[{"text":"HET IS ZOVER","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Een mijlpaal","font":"serif","size":42,"color":"#3A1F1D"},{"text":"om te vieren","font":"script","size":38,"color":"#3A1F1D"}]'::jsonb, '[{"text":"IT''S TIME","font":"sans","size":13,"color":"#9B1C2C"},{"text":"A milestone","font":"serif","size":42,"color":"#3A1F1D"},{"text":"to celebrate","font":"script","size":38,"color":"#3A1F1D"}]'::jsonb, 'Er is iets bijzonders bereikt en dat vieren we graag samen.', 'Something special has been achieved, and we''d love to celebrate it together.'),
  ('feestdagen', 80, true, '🎄', '#E4EEE6', 'Feestdagen', 'Holidays', ARRAY['feestdagen', 'holidays', 'kerst', 'christmas', 'oud en nieuw', 'new year', 'pasen', 'easter']::text[], '[{"text":"FIJNE FEESTDAGEN","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Samen de","font":"italic","size":36,"color":"#3A1F1D"},{"text":"feestdagen vieren","font":"italic","size":36,"color":"#3A1F1D"}]'::jsonb, '[{"text":"HAPPY HOLIDAYS","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Celebrate the","font":"italic","size":36,"color":"#3A1F1D"},{"text":"holidays together","font":"italic","size":36,"color":"#3A1F1D"}]'::jsonb, 'De mooiste dagen van het jaar vier je samen. Kom je ook?', 'The best days of the year are for celebrating together. Will you join us?'),
  ('zomaar_samen', 90, true, '☕', '#F1E4D8', 'Zomaar samen', 'Just because', ARRAY['zomaar', 'samen', 'just because', 'koffie', 'coffee', 'afspreken', 'meet up', 'bijpraten']::text[], '[{"text":"ZOMAAR","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Even","font":"script","size":40,"color":"#3A1F1D"},{"text":"samen zijn","font":"serif","size":46,"color":"#3A1F1D"}]'::jsonb, '[{"text":"JUST BECAUSE","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Let''s spend","font":"script","size":38,"color":"#3A1F1D"},{"text":"time together","font":"serif","size":40,"color":"#3A1F1D"}]'::jsonb, 'Geen speciale reden, gewoon tijd voor elkaar. Zin om af te spreken?', 'No special reason, just time for each other. Fancy meeting up?'),
  ('high_tea', 110, false, '🫖', '#F6DCD3', 'High tea', 'High tea', ARRAY['high tea', 'thee', 'tea', 'vriendinnen', 'friends', 'taartjes']::text[], '[{"text":"Uitnodiging","font":"script","size":40,"color":"#3A1F1D"},{"text":"High Tea","font":"serif","size":52,"color":"#3A1F1D"},{"text":"met vriendinnen","font":"sans","size":22,"color":"#3A1F1D"}]'::jsonb, '[{"text":"Invitation","font":"script","size":40,"color":"#3A1F1D"},{"text":"High Tea","font":"serif","size":52,"color":"#3A1F1D"},{"text":"with friends","font":"sans","size":22,"color":"#3A1F1D"}]'::jsonb, 'Zin in een gezellige high tea samen? Ik zou het superleuk vinden als je erbij bent!', 'Fancy a lovely high tea together? I''d love for you to be there!'),
  ('bruiloft', 120, false, '💍', '#F5EFE6', 'Bruiloft', 'Wedding', ARRAY['bruiloft', 'trouwen', 'wedding', 'huwelijk', 'marriage']::text[], '[{"text":"WIJ GAAN TROUWEN","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Vier je","font":"script","size":40,"color":"#3A1F1D"},{"text":"het met ons?","font":"italic","size":38,"color":"#3A1F1D"}]'::jsonb, '[{"text":"WE''RE GETTING MARRIED","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Will you","font":"script","size":40,"color":"#3A1F1D"},{"text":"celebrate with us?","font":"italic","size":34,"color":"#3A1F1D"}]'::jsonb, 'We zeggen ja tegen elkaar en willen deze dag graag met jou delen.', 'We''re saying yes to each other and would love to share this day with you.'),
  ('nieuw_leven', 130, false, '🍼', '#E6EEF5', 'Nieuw leven', 'New baby', ARRAY['baby', 'babyshower', 'kraamfeest', 'geboorte', 'birth', 'new baby', 'nieuw leven']::text[], '[{"text":"KOM JE KIJKEN?","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Welkom","font":"script","size":42,"color":"#3A1F1D"},{"text":"kleine schat","font":"italic","size":38,"color":"#3A1F1D"}]'::jsonb, '[{"text":"COME AND MEET","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Welcome","font":"script","size":42,"color":"#3A1F1D"},{"text":"little one","font":"italic","size":38,"color":"#3A1F1D"}]'::jsonb, 'Ons gezin is gegroeid! Kom je kennismaken en een beschuitje met muisjes eten?', 'Our family has grown! Come and say hello over something sweet.'),
  ('housewarming', 140, false, '🏡', '#EFE8DA', 'Housewarming', 'Housewarming', ARRAY['housewarming', 'verhuizen', 'nieuw huis', 'new home', 'moving']::text[], '[{"text":"NIEUW ADRES","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Kom je","font":"script","size":40,"color":"#3A1F1D"},{"text":"binnen?","font":"serif","size":50,"color":"#3A1F1D"}]'::jsonb, '[{"text":"NEW ADDRESS","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Come on","font":"script","size":40,"color":"#3A1F1D"},{"text":"in!","font":"serif","size":52,"color":"#3A1F1D"}]'::jsonb, 'We zijn verhuisd en laten je graag ons nieuwe plekje zien. Kom je proosten?', 'We''ve moved and would love to show you our new place. Come and raise a glass!'),
  ('afscheid', 150, false, '👋', '#E9E4F0', 'Afscheid', 'Farewell', ARRAY['afscheid', 'farewell', 'goodbye', 'vertrek', 'leaving', 'pensioen']::text[], '[{"text":"TOT ZIENS","font":"sans","size":13,"color":"#9B1C2C"},{"text":"Een mooi","font":"italic","size":38,"color":"#3A1F1D"},{"text":"afscheid","font":"serif","size":48,"color":"#3A1F1D"}]'::jsonb, '[{"text":"SEE YOU SOON","font":"sans","size":13,"color":"#9B1C2C"},{"text":"A proper","font":"italic","size":38,"color":"#3A1F1D"},{"text":"farewell","font":"serif","size":48,"color":"#3A1F1D"}]'::jsonb, 'Voordat ik vertrek wil ik graag nog één keer samen proosten. Ben je erbij?', 'Before I go, I''d love to raise a glass together one more time. Will you be there?'),
  ('eigen', 190, false, '✉️', '#F7F1E8', 'Eigen uitnodiging', 'Your own invitation', ARRAY['eigen', 'leeg', 'blanco', 'own', 'blank', 'anders', 'other', 'overig']::text[], '[{"text":"Uitnodiging","font":"script","size":44,"color":"#3A1F1D"}]'::jsonb, '[{"text":"Invitation","font":"script","size":44,"color":"#3A1F1D"}]'::jsonb, 'Ik zou het heel leuk vinden als je erbij bent!', 'I''d love for you to be there!')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE lg_invite_formats ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_invitation_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_invitation_wishlist_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON lg_invite_formats, lg_invitations, lg_invitation_responses, lg_invitation_wishlist_links FROM anon, authenticated;
GRANT ALL ON lg_invite_formats, lg_invitations, lg_invitation_responses, lg_invitation_wishlist_links TO service_role;

COMMENT ON TABLE lg_invite_formats IS 'Invite V2 (1 Dec 2026): the central invitation format library (moments, tags, default front + message NL/EN). Seeded with LocalGifts default texts.';
COMMENT ON TABLE lg_invitations IS 'Invite V2: one invitation per row; organiser = customer_id; token = the unguessable share link.';
COMMENT ON TABLE lg_invitation_responses IS 'Invite V2 RSVP: no account, no email; the guest edits via a personal token (only its SHA-256 hash is stored).';
COMMENT ON TABLE lg_invitation_wishlist_links IS 'Invite V2: per-invitation Wishlist access; valid only while not revoked AND its lg_wishlist_shares row is still active.';

COMMIT;

NOTIFY pgrst, 'reload schema';
