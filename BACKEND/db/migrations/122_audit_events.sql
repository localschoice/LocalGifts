-- Migration: 122_audit_events.sql
-- Audit Logging (Phase 2, TASK 4) — per the source spec PDF:
--   §5 Core data contract, AuditEvent entity:
--     id, business_id, entity_type, entity_id, action, actor_id, reason,
--     immutable_metadata, created_at
--   §11: "Every publish, pause, end, delivery correction, resend,
--     redemption, refund, role change and security change must append an
--     AuditEvent containing actor, event type, entity, timestamp and
--     reason/metadata. AuditEvent records are immutable."
--   §14.6 AUD-01: "Perform every protected action" → "Immutable AuditEvent
--     contains actor, entity, action, timestamp and reason/metadata."
--
-- NOT the same table as `activities` (055_activities.sql) — that's
-- customer-facing notifications, fire-and-forget, allowed to silently fail
-- (see services/activity.service.js). This table is the opposite in every
-- respect: internal/admin-facing only, never shown to a customer, and
-- failures must be visible (see services/audit.service.js). Do not conflate
-- the two, per TASK 1D's finding that even the *existing* activities
-- inserts have had silent-failure bugs — exactly the failure mode an audit
-- trail cannot tolerate going unnoticed.
--
-- "business_id" in spec terms → partner_id here, matching the tenant
-- boundary Task 2 (business_capabilities) and Task 3 (lg_subscriptions)
-- both already established at the partner level.
CREATE TABLE IF NOT EXISTS audit_events (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id  uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  entity_type text        NOT NULL,
  entity_id   uuid        NOT NULL,
  action      text        NOT NULL,
  actor_id    uuid,       -- nullable ONLY for genuinely system-initiated events (e.g. a Mollie webhook marking past_due with no human actor) — see constants/auditEvents.js:ACTOR_TYPE.SYSTEM and services/audit.service.js for where this is actually used
  actor_type  text        NOT NULL CHECK (actor_type IN ('business_owner', 'business_manager', 'business_staff', 'admin', 'system')),
  reason      text,       -- human-entered reason, where a caller provides one (no current endpoint collects this yet — e.g. refund reason, once Phase 3 builds refunds)
  metadata    jsonb,      -- "immutable_metadata" per spec — before/after snapshot or other context, shape varies per action (see constants/auditEvents.js and services/audit.service.js call sites for what each action records)
  created_at  timestamptz NOT NULL DEFAULT now()
  -- No updated_at — insert-only by design, enforced below at the DB level,
  -- not just application discipline (every other "append-only" table in
  -- this codebase — activities, gift_redemptions, scan_logs — relies on
  -- app code simply never calling UPDATE/DELETE; the spec's explicit,
  -- compliance-grade "immutable" requirement here warrants a stronger
  -- guarantee than that, since RLS policies do not restrict the
  -- service_role connection this backend always uses — only a trigger
  -- fires regardless of RLS bypass).
);

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to audit_events"
  ON audit_events FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_audit_events_partner ON audit_events (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_action ON audit_events (partner_id, action, created_at DESC);

-- ─── DB-level immutability — belt AND suspenders on top of "insert only" ───
-- Fires on UPDATE or DELETE regardless of which Postgres role performs it
-- (including service_role, which has BYPASSRLS but is not exempt from
-- triggers) and raises unconditionally. This is stricter than every other
-- "append-only" table already in this schema — a deliberate step up,
-- matching the spec's explicit "immutable" wording rather than the softer
-- app-level discipline this codebase otherwise relies on.
CREATE OR REPLACE FUNCTION reject_audit_events_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is immutable — % is not permitted on this table', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_events_no_update
  BEFORE UPDATE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_events_mutation();

CREATE TRIGGER audit_events_no_delete
  BEFORE DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_events_mutation();
