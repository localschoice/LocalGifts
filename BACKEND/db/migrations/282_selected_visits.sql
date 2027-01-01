-- 282_selected_visits.sql
-- Selected · Haarlem 30 · visits to the personal page (client, 1 Jan 2027): first visit, last visit and total visits per business.
--
-- One row per visit: a browser tab that showed the page. The page sends a small signal once it is actually on screen, so mail
-- scanners that open links automatically are not counted, and the Admin's own previews never are. Reloads in the same tab within
-- 30 minutes stay one visit (the tab keeps the same visit id). Nothing personal is stored: no IP address, no device details.
-- At most 30 new visits per link per hour are counted, so a misbehaving script cannot inflate the numbers.
-- Rows go with their link (ON DELETE CASCADE), so deleting test data also removes test visits. Service role only. Needs 277.
-- Rerunnable.

BEGIN;

CREATE TABLE IF NOT EXISTS lg_selected_visits (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id  uuid NOT NULL REFERENCES lg_selected_invitations (id) ON DELETE CASCADE,
  visit_key      text NOT NULL CHECK (visit_key ~ '^[a-zA-Z0-9_-]{16,100}$'),
  first_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (invitation_id, visit_key)
);
CREATE INDEX IF NOT EXISTS lg_selected_visits_invitation ON lg_selected_visits (invitation_id, first_at DESC);

ALTER TABLE lg_selected_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_visits FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON lg_selected_visits TO service_role;

-- Records one visit for an active link. 'counted' (new visit), 'seen' (same tab again: only last_at moves), 'limited' (hourly
-- cap reached) or 'inactive' (unknown, revoked or expired link).
CREATE OR REPLACE FUNCTION public.lg_selected_note_visit(p_token_hash text, p_visit_key text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  link_id uuid;
  recent integer;
BEGIN
  IF p_visit_key IS NULL OR p_visit_key !~ '^[a-zA-Z0-9_-]{16,100}$' THEN
    RETURN 'inactive';
  END IF;
  SELECT id INTO link_id FROM lg_selected_invitations
   WHERE token_hash = p_token_hash AND revoked_at IS NULL AND expires_at > clock_timestamp();
  IF NOT FOUND THEN
    RETURN 'inactive';
  END IF;

  UPDATE lg_selected_visits SET last_at = clock_timestamp() WHERE invitation_id = link_id AND visit_key = p_visit_key;
  IF FOUND THEN
    RETURN 'seen';
  END IF;

  SELECT count(*) INTO recent FROM lg_selected_visits
   WHERE invitation_id = link_id AND first_at > clock_timestamp() - interval '1 hour';
  IF recent >= 30 THEN
    RETURN 'limited';
  END IF;

  INSERT INTO lg_selected_visits (invitation_id, visit_key) VALUES (link_id, p_visit_key)
    ON CONFLICT (invitation_id, visit_key) DO UPDATE SET last_at = clock_timestamp();
  RETURN 'counted';
END;
$$;

REVOKE ALL ON FUNCTION public.lg_selected_note_visit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_note_visit(text, text) TO service_role;

COMMIT;

-- Check: SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'lg_selected_visits') AS visits_table,
--               (SELECT count(*) FROM pg_proc WHERE proname = 'lg_selected_note_visit') AS visit_fn;
--   -- expect 1, 1
