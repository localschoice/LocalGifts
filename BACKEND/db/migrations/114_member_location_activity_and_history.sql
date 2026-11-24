-- Migration: 114_member_location_activity_and_history.sql
-- Member x Location Rank + Engagement Engine (Module D), part 2 — see
-- 113_member_location_relationships.sql for context and the naming note.

-- ── 1.3 member_location_activity_events ────────────────────────────────────
-- The pluggable ingestion log. Every other part of the engine (rank/
-- engagement computation) reads ONLY from this table — never re-derives
-- anything from orders/scan_logs/claims directly. A new verified source
-- later is one CHECK-list extension + one new recordValidActivity() call
-- site, not a redesign. See services/engagement.service.js.

CREATE TABLE IF NOT EXISTS member_location_activity_events (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid        NOT NULL,
  location_id   uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  source        text        NOT NULL CHECK (source IN ('order', 'check_in', 'redemption')),
  source_ref_id uuid        NOT NULL, -- orders.id / scan_logs.id / claims.id
  occurred_at   timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_ref_id) -- idempotency: a retried webhook/insert never double-counts
);

CREATE INDEX IF NOT EXISTS idx_mlae_customer_location ON member_location_activity_events (customer_id, location_id);
CREATE INDEX IF NOT EXISTS idx_mlae_occurred_at        ON member_location_activity_events (occurred_at DESC);

ALTER TABLE member_location_activity_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role full access to member_location_activity_events"
  ON member_location_activity_events FOR ALL USING (auth.role() = 'service_role');

-- ── 1.4 member_location_rank_history ───────────────────────────────────────
-- Audit log for every Rank change — automatic promotions (changed_by=
-- 'system', reason=null) as well as manual admin corrections (changed_by=
-- 'admin', reason required at the app layer).

CREATE TABLE IF NOT EXISTS member_location_rank_history (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  relationship_id uuid       NOT NULL REFERENCES member_location_relationships(id) ON DELETE CASCADE,
  customer_id    uuid        NOT NULL,
  location_id    uuid        NOT NULL,
  previous_rank  text        NOT NULL,
  new_rank       text        NOT NULL,
  changed_by     text        NOT NULL CHECK (changed_by IN ('system', 'admin')),
  admin_id       uuid,   -- admin_users.id, set only when changed_by='admin'
  admin_email    text,   -- denormalized for display, same pattern as claims' denormalized snapshot fields
  reason         text,   -- required (enforced at the app layer) when changed_by='admin'
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mlrh_relationship_id ON member_location_rank_history (relationship_id);
CREATE INDEX IF NOT EXISTS idx_mlrh_created_at       ON member_location_rank_history (created_at DESC);

ALTER TABLE member_location_rank_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role full access to member_location_rank_history"
  ON member_location_rank_history FOR ALL USING (auth.role() = 'service_role');
