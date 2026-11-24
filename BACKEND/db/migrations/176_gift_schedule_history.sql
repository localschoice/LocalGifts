-- ─────────────────────────────────────────────────────────────────────────
-- 176_gift_schedule_history.sql — Definition of Done audit (spec v3.1 §18
-- DEL-02): rescheduleGivenGift() (services/lg.customer.service.js) was
-- overwriting gift_instances.scheduled_at in place with no record of the
-- previous value or who/when changed it — the old timestamp was simply
-- lost. Same "append-only history, not an overwrite-in-place column" fix
-- already applied to delivery corrections (127_gift_delivery_attempts.sql);
-- this is the same pattern for reschedule events.
-- ─────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_schedule_history (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id   uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  previous_scheduled_at timestamptz,
  new_scheduled_at   timestamptz NOT NULL,
  changed_by         uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_schedule_history_instance
  ON gift_schedule_history(gift_instance_id, created_at DESC);

ALTER TABLE gift_schedule_history ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies — written/read only via the service_role
-- connection, same posture as gift_delivery_attempts/gift_instances.
