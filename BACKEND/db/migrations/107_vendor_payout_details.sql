-- ============================================================
-- Migration: 107_vendor_payout_details
-- Vendor Manual Payout — bank details a partner (Owner) submits so Admin
-- can pay them manually outside the system. One row per `partners.id`
-- (not per location — a partner's locations share one payout destination).
--
-- Absence of a row means "missing" — that state is never persisted, it's
-- computed by the service layer (see payout.service.js#getPayoutDetails).
-- Any edit to an existing row resets verification_status back to
-- 'pending_review' (enforced in payout.service.js#upsertPayoutDetails), so
-- Admin always re-checks details before the next payout batch can be created.
-- ============================================================

CREATE TABLE IF NOT EXISTS partner_payout_details (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id            uuid NOT NULL UNIQUE REFERENCES partners(id) ON DELETE CASCADE,
  account_holder_name   text NOT NULL,
  iban                  text NOT NULL,
  bank_name             text NOT NULL,
  verification_status   text NOT NULL DEFAULT 'pending_review'
                           CHECK (verification_status IN ('pending_review', 'verified')),
  verified_by           uuid REFERENCES admin_users(id),
  verified_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_payout_details_status ON partner_payout_details (verification_status);

ALTER TABLE partner_payout_details ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_payout_details"
  ON partner_payout_details FOR ALL
  USING (auth.role() = 'service_role');
