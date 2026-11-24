-- ============================================================
-- Migration: 207_gift_card_a1_schema
-- A1 (15 greeting cards), schema part. Data follows in 208. Safe to re-run.
--
--   gift_card_templates.art_version       which approved clean-art set the card uses (files in local-gifts public/greeting-cards/<art_version>/<code>/);
--                                         NULL = the older drawn gradient. Art files are never overwritten: new art = a new art_version.
--   gift_card_templates.subtitle_allowed  whether a buyer may put a subtitle on this card.
--   gift_card_templates_version()         now also versions art_version + subtitle_allowed, so the row for a sold Gift's card_content_version
--                                         keeps the theme and art that were bought, however the template changes later.
--   gift_card_moments / _moment_cards     the nine greeting-card moments with their ordered top three. Separate from give3_moments on purpose:
--                                         those drive Give matching and have different meanings.
--   Freeze triggers                       a Gift's card and a paid order's card can no longer change, by any write path.
-- ============================================================

BEGIN;

ALTER TABLE gift_card_templates
  ADD COLUMN IF NOT EXISTS art_version      text CHECK (art_version IS NULL OR art_version ~ '^[a-z0-9-]+$'),
  ADD COLUMN IF NOT EXISTS subtitle_allowed boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION gift_card_templates_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO gift_card_template_versions (template_id, content_version, snapshot, created_by)
    VALUES (NEW.id, NEW.content_version, to_jsonb(NEW), NEW.created_by) ON CONFLICT DO NOTHING;
    RETURN NEW;
  END IF;
  IF (NEW.theme, NEW.title_nl, NEW.title_en, NEW.subtitle_nl, NEW.subtitle_en, NEW.message_nl, NEW.message_en, NEW.art_version, NEW.subtitle_allowed)
     IS DISTINCT FROM (OLD.theme, OLD.title_nl, OLD.title_en, OLD.subtitle_nl, OLD.subtitle_en, OLD.message_nl, OLD.message_en, OLD.art_version, OLD.subtitle_allowed) THEN
    NEW.content_version := OLD.content_version + 1;
    INSERT INTO gift_card_template_versions (template_id, content_version, snapshot, created_by)
    VALUES (NEW.id, NEW.content_version, to_jsonb(NEW), NEW.updated_by);
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- A version row is the record of what was sold: it can be added, never rewritten.
CREATE OR REPLACE FUNCTION gift_card_template_versions_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'gift_card_template_versions rows are immutable';
END;
$$ LANGUAGE plpgsql;
REVOKE ALL ON FUNCTION gift_card_template_versions_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_gift_card_template_versions_guard ON gift_card_template_versions;
CREATE TRIGGER trg_gift_card_template_versions_guard BEFORE UPDATE ON gift_card_template_versions FOR EACH ROW EXECUTE FUNCTION gift_card_template_versions_guard();

CREATE TABLE IF NOT EXISTS gift_card_moments (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text        NOT NULL UNIQUE,
  label_nl      text        NOT NULL,
  label_en      text        NOT NULL,
  display_order int         NOT NULL DEFAULT 0,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gift_card_moment_cards (
  moment_id   uuid     NOT NULL REFERENCES gift_card_moments(id) ON DELETE CASCADE,
  rank        smallint NOT NULL CHECK (rank BETWEEN 1 AND 3),
  template_id uuid     NOT NULL REFERENCES gift_card_templates(id),
  PRIMARY KEY (moment_id, rank),
  UNIQUE (moment_id, template_id)
);

ALTER TABLE gift_card_moments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_card_moment_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gift_card_moments, gift_card_moment_cards FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_gift_card_moments_updated_at ON gift_card_moments;
CREATE TRIGGER trg_gift_card_moments_updated_at BEFORE UPDATE ON gift_card_moments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The card of an issued Gift is what was bought.
CREATE OR REPLACE FUNCTION gift_instances_freeze_card_fields() RETURNS trigger AS $$
BEGIN
  IF OLD.card_template_id IS NOT NULL AND (NEW.card_template_id, NEW.card_title, NEW.card_subtitle, NEW.card_content_version, NEW.personal_message, NEW.sender_name)
     IS DISTINCT FROM (OLD.card_template_id, OLD.card_title, OLD.card_subtitle, OLD.card_content_version, OLD.personal_message, OLD.sender_name) THEN
    RAISE EXCEPTION 'the card of an issued Gift cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
REVOKE ALL ON FUNCTION gift_instances_freeze_card_fields() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_gift_instances_freeze_card_fields ON gift_instances;
CREATE TRIGGER trg_gift_instances_freeze_card_fields BEFORE UPDATE ON gift_instances FOR EACH ROW EXECUTE FUNCTION gift_instances_freeze_card_fields();

-- Same for the order, from the moment it is paid.
CREATE OR REPLACE FUNCTION lg_checkout_intents_freeze_card_fields() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'paid' AND OLD.card_template_id IS NOT NULL AND (NEW.card_template_id, NEW.card_title, NEW.card_subtitle, NEW.card_content_version, NEW.personal_message, NEW.sender_name)
     IS DISTINCT FROM (OLD.card_template_id, OLD.card_title, OLD.card_subtitle, OLD.card_content_version, OLD.personal_message, OLD.sender_name) THEN
    RAISE EXCEPTION 'the card of a paid order cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
REVOKE ALL ON FUNCTION lg_checkout_intents_freeze_card_fields() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_lg_checkout_intents_freeze_card_fields ON lg_checkout_intents;
CREATE TRIGGER trg_lg_checkout_intents_freeze_card_fields BEFORE UPDATE ON lg_checkout_intents FOR EACH ROW EXECUTE FUNCTION lg_checkout_intents_freeze_card_fields();

COMMIT;

NOTIFY pgrst, 'reload schema';
