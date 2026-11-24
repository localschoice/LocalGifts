-- ============================================================
-- Migration: 169_admin_users_scope
-- Review-doc item 4 ("LG-Only Admin") — direct user request: a separate
-- admin portal/credential for LocalGifts-only staff.
--
-- Real finding before writing this: `admin_users` (002_admin_users.sql)
-- has NO role/scope column at all today — "role" only ever existed as a
-- hardcoded literal string baked into the JWT at sign time
-- (BACKEND/services/admin.service.js:signAdminToken), never read from the
-- DB row. There was genuinely nothing to branch an LG-only portal on.
--
-- `scope` is intentionally NOT a boolean — 'all' vs 'lg' reads clearly at
-- every call site (JWT payload, login redirect, layout guard) and leaves
-- room for a future third scope without another migration.
-- ============================================================

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'lg'));
