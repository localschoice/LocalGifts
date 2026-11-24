-- ============================================================
-- Migration: 108_vendor_payout_agreements
-- Append-only audit trail of every time a partner (Owner) agreed to the
-- payout terms — at initial bank-details setup and again on every edit
-- (partner_payout_details itself never records "which version was agreed
-- to" — this table is the source of truth for that history).
-- ============================================================

CREATE TABLE IF NOT EXISTS partner_payout_agreements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id      uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  profile_id      uuid REFERENCES profiles(id), -- who clicked agree
  terms_version   text NOT NULL,                -- e.g. 'v1'
  terms_text      text NOT NULL,                -- snapshot of the exact copy shown at the time
  agreed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_payout_agreements_partner ON partner_payout_agreements (partner_id, agreed_at DESC);

ALTER TABLE partner_payout_agreements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_payout_agreements"
  ON partner_payout_agreements FOR ALL
  USING (auth.role() = 'service_role');
