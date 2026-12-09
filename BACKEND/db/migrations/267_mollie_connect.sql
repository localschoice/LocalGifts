-- 267: Mollie Connect (client decisions of 8 Dec 2026).
--
-- LocalGifts moves to its own Mollie organization ("Local Gifts", org_19701034). From the switch-over date (env MOLLIE_CONNECT_SWITCH_AT)
-- a Gift is paid on the business's own Mollie account: the Gift value goes to the business, the Gift service fee (+ video fee) is moved
-- to LocalGifts as a Mollie application fee. Payments made before the switch stay on the account they were made on (legacy).
--
--   mollie_connections      one row per business (partner). OAuth tokens are stored encrypted (AES-256-GCM, server key outside the
--                           database). Status fields mirror Mollie's onboarding status for the connected organization.
--   mollie_oauth_states     single-use state values of a started "Connect Mollie" / "Create Mollie account" flow (hash only).
--   payments                which Mollie account a payment was made on (legacy = the old Locals Choice organization, lg = the
--                           LocalGifts platform account, connect = the business's own account) + the application fee taken.
--   gift_instances          funds_route 'connect' = the business already received the money through Mollie, so the Gift is never
--                           part of a LocalGifts payout.
--
-- Service role only (RLS on, no policies). Safe to re-run. The backend tolerates this migration not being applied yet (every payment
-- then stays on the legacy account, as before).
BEGIN;

CREATE TABLE IF NOT EXISTS mollie_connections (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id               uuid        NOT NULL UNIQUE REFERENCES partners(id) ON DELETE CASCADE,
  mollie_organization_id   text,
  mollie_organization_name text,
  profile_id               text,
  access_token_cipher      text,
  refresh_token_cipher     text,
  access_token_expires_at  timestamptz,
  scopes                   text,
  testmode                 boolean     NOT NULL DEFAULT false,
  status                   text        NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'revoked', 'error')),
  onboarding_status        text        CHECK (onboarding_status IN ('needs-data', 'in-review', 'completed')),
  can_receive_payments     boolean     NOT NULL DEFAULT false,
  can_receive_settlements  boolean     NOT NULL DEFAULT false,
  methods_enabled          text[]      NOT NULL DEFAULT '{}',
  last_error               text,
  connected_by             uuid,
  connected_at             timestamptz NOT NULL DEFAULT now(),
  last_synced_at           timestamptz,
  revoked_at               timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mollie_oauth_states (
  state_hash  text        PRIMARY KEY,
  partner_id  uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  flow        text        NOT NULL DEFAULT 'connect' CHECK (flow IN ('connect', 'create')),
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);
CREATE INDEX IF NOT EXISTS idx_mollie_oauth_states_partner ON mollie_oauth_states (partner_id);

ALTER TABLE payments ADD COLUMN IF NOT EXISTS mollie_account text NOT NULL DEFAULT 'legacy';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS mollie_connection_id uuid REFERENCES mollie_connections(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS application_fee_cents integer CHECK (application_fee_cents IS NULL OR application_fee_cents >= 0);
DO $$ BEGIN
  ALTER TABLE payments ADD CONSTRAINT payments_mollie_account_check CHECK (mollie_account IN ('legacy', 'lg', 'connect'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_payments_mollie_connection ON payments (mollie_connection_id) WHERE mollie_connection_id IS NOT NULL;

ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS funds_route text NOT NULL DEFAULT 'platform';
DO $$ BEGIN
  ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_funds_route_check CHECK (funds_route IN ('platform', 'connect'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE mollie_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE mollie_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mollie_connections, mollie_oauth_states FROM anon, authenticated;
GRANT ALL ON mollie_connections, mollie_oauth_states TO service_role;

COMMENT ON TABLE mollie_connections IS 'Mollie Connect (8 Dec 2026): the business''s own Mollie account linked to LocalGifts. Tokens encrypted with a server key.';
COMMENT ON COLUMN payments.mollie_account IS 'legacy = old Locals Choice organization, lg = LocalGifts platform account, connect = the business''s own account.';
COMMENT ON COLUMN gift_instances.funds_route IS 'connect = paid on the business''s own Mollie account (never in a LocalGifts payout).';

COMMIT;

NOTIFY pgrst, 'reload schema';
