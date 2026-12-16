-- 269_selected_partner_offers.sql
-- Selected Partners (client brief 15 Dec 2026, V3): a private, merchant-specific annual benefit assigned by Admin during the
-- onboarding review. Standard (0 free months, the existing EUR 99 flow) or Selected 3 / 6 / 9 free months.
--
-- partner_offers        one row per assigned offer version (append-only; a reissue supersedes the previous version)
-- partner_offer_emails  one row per offer version + email kind (approval, reminder_1, reminder_2): send-once + retry log
-- lg_subscriptions      the offer a subscription was paid under (locked fee, renewal amount)
-- lg_subscription_attempts  the offer version a first payment attempt was created for + terms acceptance time
--
-- Reminder settings live in the existing site_settings table (key 'selected_partner_reminders'), no column here.

CREATE TABLE IF NOT EXISTS partner_offers (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id        uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  version           integer     NOT NULL CHECK (version >= 1),
  free_months       integer     NOT NULL CHECK (free_months IN (0, 3, 6, 9)),
  annual_fee_cents  integer     NOT NULL CHECK (annual_fee_cents > 0),
  vat_rate_bps      integer     NOT NULL DEFAULT 2100 CHECK (vat_rate_bps >= 0),
  vat_cents         integer     NOT NULL CHECK (vat_cents >= 0),
  total_cents       integer     NOT NULL CHECK (total_cents > 0),
  currency          text        NOT NULL DEFAULT 'EUR',
  status            text        NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'superseded', 'paid')),
  reason            text,
  assigned_by       uuid,
  assigned_at       timestamptz NOT NULL DEFAULT now(),
  approved_at       timestamptz NOT NULL DEFAULT now(),
  locked_at         timestamptz,
  subscription_id   uuid        REFERENCES lg_subscriptions(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, version),
  CHECK (total_cents = annual_fee_cents + vat_cents)
);

-- At most one offer a business can pay at any moment.
CREATE UNIQUE INDEX IF NOT EXISTS partner_offers_one_open
  ON partner_offers (partner_id) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS partner_offers_partner ON partner_offers (partner_id, version DESC);

ALTER TABLE partner_offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_offers_service ON partner_offers;
CREATE POLICY partner_offers_service ON partner_offers FOR ALL
  USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

CREATE TABLE IF NOT EXISTS partner_offer_emails (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id      uuid        NOT NULL REFERENCES partner_offers(id) ON DELETE CASCADE,
  partner_id    uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  kind          text        NOT NULL CHECK (kind IN ('approval', 'reminder_1', 'reminder_2')),
  status        text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts      integer     NOT NULL DEFAULT 0,
  last_error    text,
  message_id    text,
  sent_at       timestamptz,
  resent_count  integer     NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offer_id, kind)
);
CREATE INDEX IF NOT EXISTS partner_offer_emails_retry ON partner_offer_emails (status) WHERE status IN ('pending', 'failed');

ALTER TABLE partner_offer_emails ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_offer_emails_service ON partner_offer_emails;
CREATE POLICY partner_offer_emails_service ON partner_offer_emails FOR ALL
  USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

ALTER TABLE lg_subscriptions
  ADD COLUMN IF NOT EXISTS offer_id          uuid REFERENCES partner_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS free_months       integer,
  ADD COLUMN IF NOT EXISTS annual_fee_cents  integer,
  ADD COLUMN IF NOT EXISTS vat_cents         integer,
  ADD COLUMN IF NOT EXISTS currency          text;

ALTER TABLE lg_subscription_attempts
  ADD COLUMN IF NOT EXISTS offer_id          uuid REFERENCES partner_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- A payment that cleared for an offer that was no longer current is held for Admin instead of activating.
ALTER TABLE lg_subscription_attempts DROP CONSTRAINT IF EXISTS lg_subscription_attempts_status_check;
ALTER TABLE lg_subscription_attempts ADD CONSTRAINT lg_subscription_attempts_status_check
  CHECK (status IN ('open', 'pending', 'paid', 'failed', 'canceled', 'expired', 'held'));
