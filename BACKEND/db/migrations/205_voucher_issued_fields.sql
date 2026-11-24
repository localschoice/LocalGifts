-- Migration 205: Voucher Strategy 1.0 - the issued Gift.
--
--   gift_code / redemption_token  the private fallback code and the opaque QR token. NULL on every Gift issued before this migration:
--                                 those keep redeeming with gift_id_public, so saved QR codes and emails keep working. No backfill.
--   voucher_theme, reference_value_cents, terms_snapshot(_version)
--                                 frozen at issuance (spec sections 4 and 5); a trigger refuses any later change.
--   terms_token                   the permanent, non-credential link to the purchased terms. The volatile default gives every existing
--                                 row one too (one table rewrite when this runs).
--   refund_lock                   blocks redemption while a refund is pending or failed. status is not touched by the lock.
--   gift_refund_attempts          one row per refund attempt; the partial unique index allows only one open attempt per Gift.

BEGIN;

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS gift_code text,
  ADD COLUMN IF NOT EXISTS redemption_token text,
  ADD COLUMN IF NOT EXISTS voucher_theme text,
  ADD COLUMN IF NOT EXISTS reference_value_cents int,
  ADD COLUMN IF NOT EXISTS terms_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS terms_snapshot_version int,
  ADD COLUMN IF NOT EXISTS terms_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS refund_lock text,
  ADD COLUMN IF NOT EXISTS refund_locked_at timestamptz;

ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_voucher_theme_check;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_voucher_theme_check
  CHECK (voucher_theme IS NULL OR voucher_theme IN ('green', 'blue', 'yellow', 'burgundy', 'ivory'));

ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_refund_lock_check;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_refund_lock_check
  CHECK (refund_lock IS NULL OR refund_lock IN ('pending', 'failed'));

-- NOT VALID: enforced for every new write, without depending on what existing rows hold.
ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_balance_non_negative;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_balance_non_negative CHECK (balance_cents IS NULL OR balance_cents >= 0) NOT VALID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_instances_gift_code ON gift_instances(gift_code) WHERE gift_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_instances_redemption_token ON gift_instances(redemption_token) WHERE redemption_token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_instances_terms_token ON gift_instances(terms_token);
CREATE INDEX IF NOT EXISTS idx_gift_instances_refund_lock ON gift_instances(refund_lock) WHERE refund_lock IS NOT NULL;

CREATE OR REPLACE FUNCTION gift_instances_freeze_voucher_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (OLD.gift_code IS NOT NULL AND NEW.gift_code IS DISTINCT FROM OLD.gift_code)
     OR (OLD.redemption_token IS NOT NULL AND NEW.redemption_token IS DISTINCT FROM OLD.redemption_token)
     OR (OLD.voucher_theme IS NOT NULL AND NEW.voucher_theme IS DISTINCT FROM OLD.voucher_theme)
     OR (OLD.reference_value_cents IS NOT NULL AND NEW.reference_value_cents IS DISTINCT FROM OLD.reference_value_cents)
     OR (OLD.terms_snapshot IS NOT NULL AND NEW.terms_snapshot IS DISTINCT FROM OLD.terms_snapshot)
     OR (OLD.terms_snapshot_version IS NOT NULL AND NEW.terms_snapshot_version IS DISTINCT FROM OLD.terms_snapshot_version)
     OR NEW.terms_token IS DISTINCT FROM OLD.terms_token THEN
    RAISE EXCEPTION 'issued voucher fields are immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION gift_instances_freeze_voucher_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_gift_instances_freeze_voucher_fields ON gift_instances;
CREATE TRIGGER trg_gift_instances_freeze_voucher_fields
  BEFORE UPDATE ON gift_instances
  FOR EACH ROW EXECUTE FUNCTION gift_instances_freeze_voucher_fields();

CREATE TABLE IF NOT EXISTS gift_refund_attempts (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id   uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE RESTRICT,
  amount_cents       int         NOT NULL CHECK (amount_cents > 0),
  status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'failed', 'completed', 'released')),
  mollie_refund_id   text,
  actor_id           uuid,
  actor_type         text,
  reason             text,
  error_message      text,
  resolved_by        uuid,
  resolution_reason  text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  resolved_at        timestamptz
);

CREATE INDEX IF NOT EXISTS idx_gift_refund_attempts_instance ON gift_refund_attempts(gift_instance_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_refund_attempts_open ON gift_refund_attempts(gift_instance_id) WHERE status IN ('pending', 'failed');

ALTER TABLE gift_refund_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gift_refund_attempts FROM PUBLIC, anon, authenticated;

ALTER TABLE gift_redemptions DROP CONSTRAINT IF EXISTS gift_redemptions_reject_reason_check;
ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
  CHECK (reject_reason IS NULL OR reject_reason IN (
    'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable', 'refund_locked'
  ));

COMMIT;

NOTIFY pgrst, 'reload schema';
