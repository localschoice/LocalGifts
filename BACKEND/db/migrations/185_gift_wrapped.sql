-- ============================================================
-- Migration: 185_gift_wrapped
-- #52 part B - Gift Wrapped 2.0 (Master Document §4-§6, §9.2).
--   1. gifts.together_eligible / together_terms_*: whether the Gift's own conditions let the giver take part
--      ('yes' | 'no' | 'unknown'; unknown = Together stays disabled). Set by the business, overridable by Admin.
--   2. gift_video_assets: every video the server has actually validated (type, size, duration). A video only counts
--      (and its EUR 0.99 is only charged) when its URL is in this table.
--   3. wrapped_stories: the immutable, versioned story snapshot. Preview, the paid order and the recipient reveal all
--      use the SAME row; an edit before payment creates a NEW version, never an UPDATE. Only `gift_instance_id` may be
--      set once (when the payment is verified).
--   4. lg_checkout_intents.wrapped_story_id / sender_name and gift_instances.wrapped_story_id.
-- Existing rows are untouched. Safe to re-run.
-- ============================================================

-- 1. Together eligibility -------------------------------------------------
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS together_eligible text NOT NULL DEFAULT 'unknown' CHECK (together_eligible IN ('yes', 'no', 'unknown'));
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS together_terms_nl text;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS together_terms_en text;

-- 2. Validated videos -----------------------------------------------------
CREATE TABLE IF NOT EXISTS gift_video_assets (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  url              text        NOT NULL UNIQUE,
  mime_type        text        NOT NULL,
  size_bytes       bigint      NOT NULL,
  duration_seconds numeric(7,2) NOT NULL,
  validated_at     timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE gift_video_assets ENABLE ROW LEVEL SECURITY; -- service role only, like the other server-side tables

-- the gift-videos bucket accepts up to 100 MB (the project's own storage plan may cap it lower)
UPDATE storage.buckets SET file_size_limit = 104857600 WHERE id = 'gift-videos';

-- 3. Stories --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wrapped_stories (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  checkout_intent_id uuid        NOT NULL REFERENCES lg_checkout_intents(id) ON DELETE CASCADE,
  gift_instance_id   uuid        REFERENCES gift_instances(id) ON DELETE SET NULL,
  version            int         NOT NULL CHECK (version >= 1),
  content_hash       text        NOT NULL,
  template_version   text        NOT NULL,
  story_mode         text        NOT NULL CHECK (story_mode IN ('standard', 'together')), -- not called `mode`: that name is a Postgres aggregate and breaks PostgREST selects
  vibe_key           text        NOT NULL,
  locale             text,
  snapshot           jsonb       NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (checkout_intent_id, version)
);
CREATE INDEX IF NOT EXISTS idx_wrapped_stories_instance ON wrapped_stories(gift_instance_id);
ALTER TABLE wrapped_stories ENABLE ROW LEVEL SECURITY;

-- Immutable: the content never changes after insert. The only allowed UPDATE links the story to its paid Gift, once.
CREATE OR REPLACE FUNCTION wrapped_stories_immutable()
RETURNS trigger AS $$
BEGIN
  IF NEW.checkout_intent_id IS DISTINCT FROM OLD.checkout_intent_id
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.template_version IS DISTINCT FROM OLD.template_version
     OR NEW.story_mode IS DISTINCT FROM OLD.story_mode
     OR NEW.vibe_key IS DISTINCT FROM OLD.vibe_key
     OR NEW.locale IS DISTINCT FROM OLD.locale
     OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'wrapped_stories rows are immutable: create a new version instead';
  END IF;
  IF OLD.gift_instance_id IS NOT NULL AND NEW.gift_instance_id IS DISTINCT FROM OLD.gift_instance_id THEN
    RAISE EXCEPTION 'wrapped_stories.gift_instance_id can only be set once';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_wrapped_stories_immutable ON wrapped_stories;
CREATE TRIGGER trg_wrapped_stories_immutable
  BEFORE UPDATE ON wrapped_stories
  FOR EACH ROW EXECUTE FUNCTION wrapped_stories_immutable();

-- 4. Links ----------------------------------------------------------------
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS sender_name text CHECK (sender_name IS NULL OR char_length(sender_name) <= 50);
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS wrapped_story_id uuid REFERENCES wrapped_stories(id) ON DELETE SET NULL;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS wrapped_story_id uuid REFERENCES wrapped_stories(id) ON DELETE SET NULL;

-- Make sure the two links really are foreign keys even if the columns already existed (idempotent).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_wrapped_story_fk') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_wrapped_story_fk FOREIGN KEY (wrapped_story_id) REFERENCES wrapped_stories(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_wrapped_story_fk') THEN
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_wrapped_story_fk FOREIGN KEY (wrapped_story_id) REFERENCES wrapped_stories(id) ON DELETE SET NULL;
  END IF;
END $$;
