-- 246_refund_resend_rules.sql
-- Client spec 26 Nov 2026 "Refund & Resend | Business" (LocalGifts_Refund_Resend_READY_Visual.pdf).
--
-- 1. gift_instances.resend_requested_at: when the business last started "Cadeau opnieuw versturen". The five-minute cooldown is a
--    compare-and-set on this column (services/lg.saleActions.service.js), so two requests at the same moment send once.
-- 2. gift_refund_attempts.service_fee_cents / retained_service_fee_cents: the Gift service part of a refund. amount_cents stays the
--    total returned through Mollie (Gift value + Gift service when the Gift Reveal was not delivered); gift_instances.refunded_amount_cents
--    keeps counting the Gift value only, so the business payout is never charged for the LocalGifts fee.
--
-- Safe to re-run. The backend works without these columns until they exist (cooldown falls back to the delivery history; the fee split
-- is then derived from the amounts).

ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS resend_requested_at timestamptz;

ALTER TABLE gift_refund_attempts
  ADD COLUMN IF NOT EXISTS service_fee_cents int NOT NULL DEFAULT 0 CHECK (service_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS retained_service_fee_cents int CHECK (retained_service_fee_cents IS NULL OR retained_service_fee_cents >= 0);

COMMENT ON COLUMN gift_instances.resend_requested_at IS 'Last business resend start; five-minute cooldown (Refund & Resend spec 26 Nov 2026).';
COMMENT ON COLUMN gift_refund_attempts.service_fee_cents IS 'Part of amount_cents that is the Gift service fee (refunded because the Gift Reveal was not delivered).';
COMMENT ON COLUMN gift_refund_attempts.retained_service_fee_cents IS 'Gift service fee LocalGifts kept on this refund (Gift Reveal delivered). NULL for refunds from before migration 246.';
