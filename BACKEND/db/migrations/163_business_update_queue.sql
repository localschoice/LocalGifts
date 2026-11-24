-- Migration: 163_business_update_queue.sql
-- Review-doc item 5 ("Modern Email Templates") E16 "Business Update" —
-- direct user request: admin can correct a business's details from several
-- different admin surfaces (onboarding Review Detail, /admin/locations/:id,
-- /admin/give/gifts/:id) and the business should get exactly ONE email
-- summarising everything that changed, not one email per individual save.
--
-- Every admin-originated field edit enqueues a row here (see
-- services/businessUpdateQueue.service.js:enqueueBusinessUpdate). A
-- debounce-based digest job (jobs/lgBusinessUpdateDigest.js) finds every
-- partner whose MOST RECENT pending row is older than a quiet-period
-- window — i.e. the admin has stopped actively editing — sends one
-- combined email, then marks the whole batch `notified_at`. No new admin
-- "I'm done editing" button needed; the quiet period is the inferred
-- "done" signal.
CREATE TABLE IF NOT EXISTS business_update_queue (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id     uuid        NOT NULL REFERENCES partners(id),
  entity_type    text        NOT NULL CHECK (entity_type IN ('location', 'gift')),
  entity_id      uuid        NOT NULL,
  entity_label   text,
  -- { "<field>": { "label": "...", "before": ..., "after": ... }, ... } —
  -- already filtered + human-labeled at enqueue time (see
  -- businessUpdateQueue.service.js's own DISPLAYABLE_FIELD_LABELS), so the
  -- digest job never has to re-derive which raw DB columns are safe/
  -- meaningful to show a business owner.
  field_changes  jsonb       NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  notified_at    timestamptz
);

-- Supports both of businessUpdateQueue.service.js's own queries: finding
-- due partners (grouped/ordered by created_at) and pulling one partner's
-- full pending batch.
CREATE INDEX IF NOT EXISTS idx_business_update_queue_pending
  ON business_update_queue (partner_id, created_at)
  WHERE notified_at IS NULL;

-- Direct user catch (this table shipped without RLS initially) — same
-- "service-role only" posture migration 157's lg_payout_batches already
-- established for an admin/job-only table with no direct business- or
-- customer-facing access: every real read/write goes through
-- supabaseAdmin (service role) in services/businessUpdateQueue.service.js,
-- never a business- or customer-scoped client.
ALTER TABLE business_update_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to business_update_queue"
  ON business_update_queue FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
