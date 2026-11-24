-- Migration: 116_location_loved_by_locals_count.sql
-- Backs the "Loved by locals" ranking preference (115_customer_preferences_
-- ranking.sql) with a real, if rough, popularity signal: how many customers
-- have reached a strong Member x Location relationship at this location.
--
-- Source is Module D's member_location_relationships (113_member_location_
-- relationships.sql) — admin-only, per-(customer, location) loyalty data
-- driven by verified activity (orders/check-ins/redemptions). This column is
-- the ONLY thing derived from it that customer-facing code (matching.service.js)
-- may read — it is an anonymized aggregate count, never an individual
-- member's rank/engagement, respecting the "never expose customer-facing"
-- boundary on the underlying table (see engagement.service.js header).
--
-- CAVEAT: Module D's rank thresholds (computeRank() in engagement.service.js)
-- are explicitly marked placeholder pending client sign-off. This count will
-- shift whenever those thresholds change — that's expected, not a bug here.

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS loved_by_locals_count int NOT NULL DEFAULT 0;

-- Kept fresh by a trigger rather than a nightly job — member_location_
-- relationships.rank already changes synchronously (recordValidActivity on
-- new activity; setRelationshipRankManually on admin correction), so this
-- can just piggyback on those same writes instead of adding a new cron sweep.

CREATE OR REPLACE FUNCTION sync_location_loved_by_locals_count()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.locations
  SET loved_by_locals_count = (
    SELECT COUNT(*) FROM public.member_location_relationships
    WHERE location_id = NEW.location_id
      AND rank IN ('regular', 'top_local')
  )
  WHERE id = NEW.location_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS mlr_sync_loved_by_locals_count ON public.member_location_relationships;

CREATE TRIGGER mlr_sync_loved_by_locals_count
AFTER INSERT OR UPDATE OF rank ON public.member_location_relationships
FOR EACH ROW EXECUTE FUNCTION sync_location_loved_by_locals_count();

-- One-time backfill for any relationships that already existed before this
-- migration ran.
UPDATE public.locations l
SET loved_by_locals_count = sub.cnt
FROM (
  SELECT location_id, COUNT(*) AS cnt
  FROM public.member_location_relationships
  WHERE rank IN ('regular', 'top_local')
  GROUP BY location_id
) sub
WHERE l.id = sub.location_id;
