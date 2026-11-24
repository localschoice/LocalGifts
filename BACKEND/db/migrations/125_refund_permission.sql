-- Migration: 125_refund_permission.sql
-- Merchant-Initiated Refunds (Phase 3, TASK 7) — per the source spec PDF
-- §5 Core data contract, BusinessUser entity: "id, business_id, role,
-- refund_permission, status, last_login_at" — refund_permission is a
-- FIELD ON THE USER RECORD ITSELF, not a permission-template array entry
-- like the existing `lg_gift_manager`/`lg_redeem_staff` templates
-- (constants/teamPermissions.js). Role table's "Direct refund" row: Owner
-- = Yes (unconditionally — Owners aren't rows in partner_members at all,
-- see middleware/requirePartnerAuth.js; `role === 'owner'` is already a
-- separate, always-true signal, so no flag is needed or stored for
-- Owners), Manager = "Only when refund_permission = true", Redeem-only
-- staff = No (this column is simply never meaningful for a Staff row —
-- see services/business.team.service.js:updateMember, which forces it
-- false for any non-Manager base_role, mirroring how permission_templates
-- is already forced to [] for non-Staff roles).
ALTER TABLE partner_members
  ADD COLUMN IF NOT EXISTS refund_permission boolean NOT NULL DEFAULT false;
