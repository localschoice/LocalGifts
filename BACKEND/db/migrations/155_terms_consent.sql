-- Migration: 155_terms_consent
--
-- Pre-launch QA fix (point 49, "Privacy, legal consent + data lifecycle"):
-- a confirmed, real gap — neither customer nor business self-registration
-- (local-gifts/src/app/(customer)/sign-up/page.js) showed a Terms/Privacy
-- consent checkbox at all, and no consent/version information was recorded
-- anywhere for either flow (grepped services/customer.auth.service.js and
-- services/business.auth.service.js — zero matches for terms/consent).
-- Real Terms/Privacy content pages already exist and are publicly
-- reachable (local-gifts/src/components/profile/TermsScreen.jsx,
-- PrivacyPolicyScreen.jsx, at /profile/terms and /profile/privacy-policy)
-- — this closes the gap between "the pages exist" and "signing up
-- actually requires and records agreeing to them."
--
-- `terms_version` is a free-text version tag (e.g. 'v1'), not a foreign
-- key to a versioned-document table — matches this codebase's own
-- existing precedent (db/migrations/108_vendor_payout_agreements.sql's
-- `terms_version text NOT NULL`) rather than inventing a new pattern.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_version      text;

ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_version      text;
