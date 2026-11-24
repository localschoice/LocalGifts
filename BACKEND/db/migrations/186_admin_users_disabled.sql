-- ============================================================
-- Migration: 186_admin_users_disabled
-- Client request (Oct 2026): test admin accounts must not stay usable in production, and keeping permanent audit history must not
-- stop an account from being switched off. Admin accounts cannot simply be deleted: partners.reviewed_by, partner_onboarding_reviews
-- .resolved_by, partner_payout_details.verified_by, payout_batches / lg_payout_batches created_by + paid_by and gift_review_requests
-- .resolved_by all reference admin_users(id) with no delete rule, and the audit tables (audit_events, give_admin_audit_events) keep the
-- admin id as a bare uuid that must keep resolving. So an account is DISABLED (and its email / password scrubbed by
-- scripts/deactivate-test-admins.js) instead of deleted.
--
-- `disabled_at`: when set, the account can no longer sign in AND any token it already holds stops working immediately
-- (requireAdmin checks it). NULL = active, which is every existing account.
-- ============================================================

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS disabled_at timestamptz;

COMMENT ON COLUMN admin_users.disabled_at IS 'Set when the account was deactivated: no sign-in and no valid tokens. NULL = active. Rows are kept because history tables reference them.';
