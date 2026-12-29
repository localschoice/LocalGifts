-- 279_selected_staff_contacts.sql
-- Selected · Haarlem 30 (client reply, 29 Dec 2026):
--  1. Staff access per business: an Admin account with selected_access = 'assigned' sees and manages only the businesses assigned
--     to it in lg_selected_assignments. 'all' (the default, so existing accounts keep working) sees all 30 and manages the team.
--  2. Replies recorded by staff (phone call, email, visit, other) in lg_selected_contacts, next to the replies sent online.
--  3. Retention: prospect contact details (name, email, phone, call time, comment, staff notes) are erased 90 days after the last
--     meaningful interaction with that business (an online reply, a recorded contact at the time it took place, the offer
--     conversation or an "Ik heb interesse"), or sooner by hand. The business row, the chosen ideas and the offer level stay.
--     Runs daily (cron lg-selected-retention).
-- Needs 277 and 278. Rerunnable.

BEGIN;

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS selected_access text NOT NULL DEFAULT 'all' CHECK (selected_access IN ('all', 'assigned'));

CREATE TABLE IF NOT EXISTS lg_selected_assignments (
  slug         text NOT NULL CHECK (length(slug) BETWEEN 1 AND 160),
  admin_id     uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  assigned_by  text,
  assigned_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (slug, admin_id)
);
CREATE INDEX IF NOT EXISTS lg_selected_assignments_admin ON lg_selected_assignments (admin_id);

CREATE TABLE IF NOT EXISTS lg_selected_contacts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text NOT NULL CHECK (length(slug) BETWEEN 1 AND 160),
  channel        text NOT NULL CHECK (channel IN ('phone', 'email', 'visit', 'other')),
  outcome        text NOT NULL CHECK (outcome IN ('interested', 'callback', 'more_info', 'not_now', 'declined', 'other')),
  contact_name   text CHECK (contact_name IS NULL OR length(contact_name) <= 80),
  contact_phone  text CHECK (contact_phone IS NULL OR length(contact_phone) <= 30),
  contact_email  text CHECK (contact_email IS NULL OR length(contact_email) <= 254),
  note           text CHECK (note IS NULL OR length(note) <= 2000),
  occurred_at    timestamptz NOT NULL,
  is_test        boolean NOT NULL DEFAULT false,
  recorded_by    text NOT NULL,
  erased_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS lg_selected_contacts_slug ON lg_selected_contacts (slug, occurred_at DESC);

ALTER TABLE lg_selected_responses ADD COLUMN IF NOT EXISTS erased_at timestamptz;

ALTER TABLE lg_selected_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_selected_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_assignments, lg_selected_contacts FROM PUBLIC, anon, authenticated;

-- Last meaningful interaction per business (null when there never was one). Staff edits (status, notes, offer level) and the
-- moment a past call is typed in do not count: only contact with the business itself.
CREATE OR REPLACE FUNCTION public.lg_selected_last_interaction(p_slug text)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT max(t) FROM (
    SELECT r.created_at AS t
      FROM lg_selected_responses r JOIN lg_selected_invitations i ON i.id = r.invitation_id WHERE i.slug = p_slug
    UNION ALL SELECT c.occurred_at FROM lg_selected_contacts c WHERE c.slug = p_slug
    UNION ALL SELECT o.talked_at FROM lg_selected_offers o WHERE o.slug = p_slug
    UNION ALL SELECT o.requested_at FROM lg_selected_offers o WHERE o.slug = p_slug
  ) x;
$$;

-- Erase contact details of one business now (p_slug) or of every business inactive for p_days (p_slug null).
-- Returns {businesses, replies, contacts}: how many businesses / rows were erased.
CREATE OR REPLACE FUNCTION public.lg_selected_erase_contacts(p_slug text, p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  slugs text[];
  n_replies integer := 0;
  n_contacts integer := 0;
BEGIN
  IF p_slug IS NOT NULL THEN
    slugs := ARRAY[p_slug];
  ELSE
    IF p_days IS NULL OR p_days < 1 THEN RAISE EXCEPTION 'invalid_days'; END IF;
    SELECT coalesce(array_agg(s), '{}') INTO slugs FROM (
      SELECT DISTINCT i.slug AS s FROM lg_selected_responses r JOIN lg_selected_invitations i ON i.id = r.invitation_id
        WHERE r.erased_at IS NULL
      UNION SELECT c.slug FROM lg_selected_contacts c WHERE c.erased_at IS NULL
    ) pending
    WHERE lg_selected_last_interaction(s) < clock_timestamp() - make_interval(days => p_days);
  END IF;

  UPDATE lg_selected_responses r
     SET payload = r.payload || jsonb_build_object('name', '', 'email', '', 'phone', '', 'time', '', 'comment', ''),
         staff_note = NULL, erased_at = clock_timestamp()
    FROM lg_selected_invitations i
   WHERE i.id = r.invitation_id AND i.slug = ANY (slugs) AND r.erased_at IS NULL;
  GET DIAGNOSTICS n_replies = ROW_COUNT;

  UPDATE lg_selected_contacts
     SET contact_name = NULL, contact_phone = NULL, contact_email = NULL, note = NULL, erased_at = clock_timestamp()
   WHERE slug = ANY (slugs) AND erased_at IS NULL;
  GET DIAGNOSTICS n_contacts = ROW_COUNT;

  RETURN jsonb_build_object('businesses', cardinality(slugs), 'replies', n_replies, 'contacts', n_contacts);
END;
$$;

REVOKE ALL ON FUNCTION public.lg_selected_last_interaction(text), public.lg_selected_erase_contacts(text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_last_interaction(text), public.lg_selected_erase_contacts(text, integer)
  TO service_role;

COMMIT;

-- Check: SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'
--   AND table_name IN ('lg_selected_assignments', 'lg_selected_contacts')) AS new_tables,
--   (SELECT count(*) FROM admin_users WHERE selected_access = 'all') AS admins_all_access;   -- expect 2, and every admin
