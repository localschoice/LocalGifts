-- ============================================================
-- Migration: 047_deals_visibility
-- Adds configurable visibility per deal:
--   public          — visible to everyone
--   login_required  — customer must be logged in to reveal
--   pass_required   — customer must have an active pass to reveal
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(20)
    CHECK (visibility IN ('public', 'login_required', 'pass_required'))
    DEFAULT 'public';
