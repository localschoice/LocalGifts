-- ============================================================
-- Migration: 139_give_admin_audit_events
-- Give Admin (track 02) — TASK 1: a SECOND, platform-wide audit table,
-- deliberately separate from the existing `audit_events` (122_audit_events.sql).
--
-- Why not reuse `audit_events`: that table's `partner_id` is
-- `NOT NULL REFERENCES partners(id)` — every existing use is a
-- business-scoped action (a gift published, a team member's role changed,
-- etc.). Taxonomy mutations (creating a Category, deactivating a
-- Preference) aren't any single business's event — there is no real
-- `partner_id` to attach them to. Business Detail/Gift Detail admin
-- actions (track 02's later tasks) ARE business/gift-scoped and correctly
-- belong in the EXISTING `audit_events` table with new AUDIT_ACTION
-- entries — this new table is for Taxonomy Settings' own mutations only
-- (owner-confirmed scoping, per this task's own brief).
--
-- Kept visually and structurally distinct from `audit_events` (different
-- name, no partner_id at all, `entity_type` generic for "any future
-- non-partner-scoped Give Admin action" — not just today's taxonomy case)
-- so the two are never confused at a glance.
--
-- Immutability pattern mirrored EXACTLY from 122_audit_events.sql: RLS with
-- a single service_role policy, and BEFORE UPDATE/DELETE triggers that
-- unconditionally RAISE EXCEPTION regardless of role (service_role has
-- BYPASSRLS but is not exempt from triggers) — same "stricter than the
-- rest of this schema's append-only tables" reasoning that file's own
-- comment gives for why a trigger-level guarantee, not just app discipline,
-- is warranted for an audit trail specifically.
-- ============================================================

CREATE TABLE IF NOT EXISTS give_admin_audit_events (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text        NOT NULL,   -- 'give_taxonomy_item' today; kept generic for any future non-partner-scoped Give Admin action (see header comment)
  entity_id   uuid        NOT NULL,
  action      text        NOT NULL,   -- see constants/platformAuditEvents.js:PLATFORM_AUDIT_ACTION
  actor_id    uuid        NOT NULL,   -- admin_users.id — always a real admin for this table, no system-actor case exists yet (unlike audit_events.actor_id, which is nullable for webhook-driven events)
  reason      text,
  metadata    jsonb,                  -- before/after snapshot — see adminGive.audit.service.js call sites for the exact shape per action
  created_at  timestamptz NOT NULL DEFAULT now()
  -- No updated_at — insert-only by design, enforced below at the DB level
  -- (see the trigger below), same as audit_events.
);

ALTER TABLE give_admin_audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to give_admin_audit_events"
  ON give_admin_audit_events FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_give_admin_audit_events_entity ON give_admin_audit_events (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_give_admin_audit_events_action ON give_admin_audit_events (action, created_at DESC);

CREATE OR REPLACE FUNCTION reject_give_admin_audit_events_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'give_admin_audit_events is immutable — % is not permitted on this table', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER give_admin_audit_events_no_update
  BEFORE UPDATE ON give_admin_audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_give_admin_audit_events_mutation();

CREATE TRIGGER give_admin_audit_events_no_delete
  BEFORE DELETE ON give_admin_audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_give_admin_audit_events_mutation();
