-- 283_selected_businesses.sql
-- Selected · Haarlem 30 · adding, editing and replacing businesses in Admin (client, 1 Jan 2027).
--
-- The client's 30 businesses stay in the code (lib/selected/haarlem30.nl.json). This table holds the Admin's changes only: an
-- edited business (its full record), a new business, or a removed one (status 'removed', hidden everywhere, its link stopped; it
-- can be restored). `replaced_by`: the business that took over its place. `version` guards against two people saving at once.
-- A new business gets its personal-offer row (lg_selected_offers) with the level chosen in Admin.
-- Service role only (RLS on, no policies). Needs 277 + 278. Rerunnable.

BEGIN;

CREATE TABLE IF NOT EXISTS lg_selected_businesses (
  slug         text PRIMARY KEY CHECK (slug ~ '^[0-9]{2,3}-[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 90),
  record       jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object' AND record ->> 'slug' = slug),
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  replaced_by  text CHECK (replaced_by IS NULL OR length(replaced_by) <= 90),
  version      integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by   text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 160),
  updated_by   text NOT NULL CHECK (length(updated_by) BETWEEN 1 AND 160),
  created_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE lg_selected_businesses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_businesses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON lg_selected_businesses TO service_role;

-- Save one business. p_version 0 = no row yet (a new business, or the first edit of one of the client's 30); otherwise the
-- version the editor started from. 'ok' + version, 'stale' (someone else saved first), 'exists' (a row appeared meanwhile) or
-- 'invalid'. Removing stops the business's current link (278's trigger takes a released offer with it). p_months: the personal
-- offer level for a business that has no offer row yet (3, 6, 9 or 12 months included).
CREATE OR REPLACE FUNCTION public.lg_selected_business_save(
  p_slug text, p_version integer, p_record jsonb, p_status text, p_replaced_by text, p_actor text, p_months integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  cur lg_selected_businesses%ROWTYPE;
  next_version integer;
BEGIN
  IF p_slug IS NULL OR p_record IS NULL OR p_record ->> 'slug' IS DISTINCT FROM p_slug OR p_status NOT IN ('active', 'removed')
     OR p_actor IS NULL OR length(btrim(p_actor)) NOT BETWEEN 1 AND 160 OR p_version IS NULL OR p_version < 0
     OR (p_months IS NOT NULL AND p_months NOT IN (3, 6, 9, 12)) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  -- Same lock as link issuing and offer changes for this business.
  PERFORM pg_advisory_xact_lock(hashtext('lg_selected'), hashtext(p_slug));

  SELECT * INTO cur FROM lg_selected_businesses WHERE slug = p_slug FOR UPDATE;
  IF p_version = 0 THEN
    IF FOUND THEN RETURN jsonb_build_object('status', 'exists'); END IF;
    INSERT INTO lg_selected_businesses (slug, record, status, replaced_by, created_by, updated_by)
      VALUES (p_slug, p_record, p_status, p_replaced_by, p_actor, p_actor);
    next_version := 1;
  ELSE
    IF NOT FOUND OR cur.version <> p_version THEN RETURN jsonb_build_object('status', 'stale'); END IF;
    next_version := cur.version + 1;
    UPDATE lg_selected_businesses
       SET record = p_record, status = p_status, replaced_by = p_replaced_by, version = next_version,
           updated_by = p_actor, updated_at = clock_timestamp()
     WHERE slug = p_slug;
  END IF;

  IF p_months IS NOT NULL THEN
    INSERT INTO lg_selected_offers (slug, months) VALUES (p_slug, p_months) ON CONFLICT (slug) DO NOTHING;
  END IF;
  IF p_status = 'removed' THEN
    UPDATE lg_selected_invitations SET revoked_at = clock_timestamp(), revoked_by = p_actor
     WHERE slug = p_slug AND revoked_at IS NULL;
  END IF;
  RETURN jsonb_build_object('status', 'ok', 'version', next_version);
END;
$$;

REVOKE ALL ON FUNCTION public.lg_selected_business_save(text, integer, jsonb, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_business_save(text, integer, jsonb, text, text, text, integer) TO service_role;

COMMIT;

-- Check: SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'lg_selected_businesses') AS businesses_table,
--               (SELECT count(*) FROM pg_proc WHERE proname = 'lg_selected_business_save') AS save_fn;
--   -- expect 1, 1
