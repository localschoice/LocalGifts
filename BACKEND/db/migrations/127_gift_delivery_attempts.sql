-- ─────────────────────────────────────────────────────────────────────────
-- 127_gift_delivery_attempts.sql — Phase 4, TASK 12 (Merchant Sales List +
-- Delivery Correction)
--
-- Append-only history of every real delivery send/resend attempt for a
-- gift_instances row (spec rule 40). Before this migration, resendDelivery()
-- (admin.lg.service.js) overwrote gift_instances.delivery_attempts (a count)
-- and delivery_last_error (a single string) in place — no history of past
-- addresses or past failures was ever kept, and there was no way to tell
-- WHO corrected an address or WHEN. This table is the real history; the
-- counter/last-error columns on gift_instances stay as-is (still useful as
-- a cheap "how many tries, what's the latest error" summary) and are kept
-- in sync alongside every new row here, not replaced by it.
--
-- Column choices, stated:
--   recipient_email  — the address this specific attempt actually sent to
--                       (not always the CURRENT gift_instances.recipient_email,
--                       once a later correction has since changed it again)
--   previous_email   — null on the very first attempt for an instance;
--                       otherwise the pre-correction address, populated only
--                       on the attempt immediately following a correction
--                       (rule 40's "preserve the previous address in history")
--   status           — this attempt's own outcome ('sent' | 'failed'), not
--                       the instance's overall delivery status
--   corrected_by     — the acting profile id, populated ONLY when this
--                       attempt was triggered by an explicit merchant
--                       correction (a changed recipientEmail); null for a
--                       plain resend-to-same-address or the original
--                       purchase-time send
--
-- Purchase-time first delivery NOT backfilled/wired into this table as part
-- of this migration — investigated and deliberately scoped out (see
-- services/lg.delivery.service.js's doc comment on deliverInstance/
-- correctDelivery): the original send happens inside
-- lg.webhook.service.js:insertGiftInstance, a different code path with a
-- different call shape (no actor, no correction), and retrofitting it here
-- would touch the checkout/webhook flow for a feature (sales history) that
-- doesn't need it — every instance's own delivered_at/delivery_attempts
-- columns already record whether *a* first send happened. Flagged as a
-- reasonable follow-up, not done here.
-- ─────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_delivery_attempts (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id   uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  recipient_email    text        NOT NULL,
  previous_email     text,
  status             text        NOT NULL CHECK (status IN ('sent', 'failed')),
  error_message      text,
  corrected_by       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_delivery_attempts_instance
  ON gift_delivery_attempts(gift_instance_id, created_at DESC);

ALTER TABLE gift_delivery_attempts ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies — this table is only ever read/written via
-- the service_role connection (business/admin controllers), same posture as
-- gift_instances itself (117_localgifts_core.sql).
