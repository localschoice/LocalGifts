-- ============================================================
-- Migration: 131_gift_instances_buyer_email_index
-- TASK 20, Part 3 — supports claimGuestGiftPurchases()
-- (services/lg.customer.service.js) being called on every customer login,
-- not just registration/first Google sign-in (see this task's own decision
-- in that file's doc comment: spec §13's "on verified sign-in" reads
-- general, not registration-only, and catches a real edge case — an
-- account that already existed BEFORE a later guest purchase under its
-- email, which neither register() nor first-time Google sign-in would ever
-- revisit).
--
-- Without this, that lookup (`buyer_email = ? AND buyer_profile_id IS
-- NULL`) would be an unindexed scan of the whole gift_instances table on
-- every single login, forever — unlike claimGuestPasses' existing
-- payments.customer_email lookup (also unindexed today, a pre-existing gap
-- this task deliberately does NOT touch — see docs/KNOWN_ISSUES.md), this
-- is new load this task itself introduces, so it comes with its own index.
--
-- Partial index (WHERE buyer_profile_id IS NULL) rather than a full index
-- on buyer_email: the ONLY query shape that needs this index is exactly
-- "find UNCLAIMED rows for this email" — once a row is claimed it drops out
-- of the index for free, keeping it small regardless of total purchase
-- history size, and it costs nothing for the (increasingly common, as an
-- account accumulates claimed history) case where a customer's login has
-- nothing left to claim.
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_gift_instances_buyer_email_unclaimed
  ON gift_instances(buyer_email)
  WHERE buyer_profile_id IS NULL;
