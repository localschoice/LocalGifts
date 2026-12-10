-- 268_voor_jou.sql
-- Haarlem pilot "Voor jou" (client brief V7.2 + response V3, 10 Dec 2026):
--   1. lg_question_events        shown / answered / skipped / refused per customer, for Q01-Q04 caps and cooldowns
--   2. lg_return_feedback        Q03 "Voor herhaling vatbaar?" answers per issued Gift (latest per customer + business counts)
--   3. lg_contact_consents       Q04 email permission per customer + business (pending -> active -> withdrawn / expired)
--   4. lg_contact_consent_events immutable consent / withdrawal record, kept separately from the live permission
--   5. gift_redemptions.verified_redeemer_profile_id  nullable, future successful redemptions only
-- Safe to re-run. Server-only tables (service role); anon/authenticated have no access.

-- ─── 1. Question exposure / answer log ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_question_events (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  question_id       text        NOT NULL CHECK (question_id IN ('Q01', 'Q02', 'Q03', 'Q04')),
  event             text        NOT NULL CHECK (event IN ('shown', 'answered', 'skipped', 'refused')),
  proactive         boolean     NOT NULL DEFAULT true,   -- false = customer-initiated choice help (exempt from caps)
  placement         text,                                -- voor_jou | home | discover | give | redemption_success
  location_id       uuid        REFERENCES locations(id) ON DELETE CASCADE,       -- Q03 / Q04 business
  gift_instance_id  uuid        REFERENCES gift_instances(id) ON DELETE CASCADE,  -- Q03 / Q04 issued Gift
  session_id        text,                                -- client session key (one proactive question per session)
  answer            jsonb,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_question_events_customer ON lg_question_events(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_question_events_location ON lg_question_events(customer_id, location_id, question_id, created_at DESC);

-- ─── 2. Q03 return / give feedback ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_return_feedback (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  location_id       uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  gift_instance_id  uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  would_return      boolean     NOT NULL DEFAULT false,
  would_give        boolean     NOT NULL DEFAULT false,
  answer            text        NOT NULL CHECK (answer IN ('positive', 'maybe', 'prefer_new')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lg_return_feedback_one_per_gift UNIQUE (customer_id, gift_instance_id),
  CONSTRAINT lg_return_feedback_shape CHECK (
    (answer = 'positive' AND (would_return OR would_give)) OR
    (answer IN ('maybe', 'prefer_new') AND NOT would_return AND NOT would_give)
  )
);
CREATE INDEX IF NOT EXISTS idx_lg_return_feedback_latest ON lg_return_feedback(location_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_return_feedback_customer ON lg_return_feedback(customer_id, created_at DESC);

-- ─── 3. Q04 contact permission per business ─────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_contact_consents (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id            uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  location_id            uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  email                  text        NOT NULL,                 -- stored lower-cased and trimmed
  frequency              text        NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'quarterly')),
  status                 text        NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'active', 'withdrawn', 'expired')),
  consent_text_version   text        NOT NULL,
  consent_text           text        NOT NULL,                 -- exact text shown, with the business name filled in
  source                 text        CHECK (source IN ('redemption_success', 'voor_jou', 'profile')),
  gift_instance_id       uuid        REFERENCES gift_instances(id) ON DELETE SET NULL,
  verify_token_hash      text,
  verify_expires_at      timestamptz,
  unsubscribe_token_hash text        NOT NULL,
  requested_at           timestamptz NOT NULL DEFAULT now(),
  confirmed_at           timestamptz,
  withdrawn_at           timestamptz,
  last_activity_at       timestamptz NOT NULL DEFAULT now(),   -- 24-month inactivity rule counts from here
  updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_contact_consents_open
  ON lg_contact_consents(location_id, email) WHERE status IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS idx_lg_contact_consents_location ON lg_contact_consents(location_id, status);
CREATE INDEX IF NOT EXISTS idx_lg_contact_consents_customer ON lg_contact_consents(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_contact_consents_verify ON lg_contact_consents(verify_token_hash) WHERE verify_token_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_contact_consents_unsub ON lg_contact_consents(unsubscribe_token_hash);

-- ─── 4. Consent record (append-only) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_contact_consent_events (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_id            uuid        REFERENCES lg_contact_consents(id) ON DELETE SET NULL,
  location_id           uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  email                 text        NOT NULL,
  event                 text        NOT NULL CHECK (event IN ('requested', 'confirmed', 'frequency_changed', 'withdrawn', 'expired')),
  frequency             text,
  consent_text_version  text,
  actor                 text        NOT NULL DEFAULT 'customer' CHECK (actor IN ('customer', 'system', 'admin')),
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_contact_consent_events_consent ON lg_contact_consent_events(consent_id, created_at);

CREATE OR REPLACE FUNCTION lg_contact_consent_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Only the FK's own ON DELETE SET NULL of consent_id may change a row.
  IF (to_jsonb(NEW) - 'consent_id') IS DISTINCT FROM (to_jsonb(OLD) - 'consent_id') OR NEW.consent_id IS NOT NULL THEN
    RAISE EXCEPTION 'lg_contact_consent_events is append-only';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_lg_contact_consent_events_immutable ON lg_contact_consent_events;
CREATE TRIGGER trg_lg_contact_consent_events_immutable
  BEFORE UPDATE ON lg_contact_consent_events
  FOR EACH ROW EXECUTE FUNCTION lg_contact_consent_events_immutable();

-- ─── 5. Verified redeemer on future redemptions ─────────────────────────────
ALTER TABLE gift_redemptions
  ADD COLUMN IF NOT EXISTS verified_redeemer_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_gift_redemptions_verified_redeemer
  ON gift_redemptions(location_id, verified_redeemer_profile_id, redeemed_at)
  WHERE verified_redeemer_profile_id IS NOT NULL;

-- ─── Access ─────────────────────────────────────────────────────────────────
ALTER TABLE lg_question_events        ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_return_feedback        ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_contact_consents       ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_contact_consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_question_events, lg_return_feedback, lg_contact_consents, lg_contact_consent_events FROM anon, authenticated;
