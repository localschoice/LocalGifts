-- ============================================================
-- Migration: 203_lg_menu_photos_and_revisions
-- A4 v2.1 (Menu & Prices): Photo Menu and the reviewed Structured Menu.
--
-- Photo Menu. `location_menu_photos` holds category/order per photo. New uploads go to the PRIVATE bucket `location-menu-photos`: nothing
-- is reachable without a signed link, and the API only signs links for a LIVE business. Photos that already exist in `locations.menu.images`
-- (public bucket `location-menus`, Admin uploads) are copied in below as `legacy_url` rows so they stay on the Store Page unchanged.
-- `locations.menu.images` itself is left alone: Locals Choice reads it.
--
-- Structured Menu. One row per revision in `lg_menu_revisions`; `content` is the whole menu as JSON:
--   {"categories":[{"id","name","items":[{"id","name","description","price_cents"}]}]}
-- A DRAFT is editable. Everything after is frozen by trigger: content, submitter and review fields cannot change, invalid status jumps are
-- refused and a reviewed revision cannot be deleted, whatever the application does. `locations.last_published_menu_revision_id` is the one
-- pointer the public page reads, so a new draft, an open review or requested changes cannot touch what the public sees.
--
-- Status flow: DRAFT -> IN_REVIEW -> CHANGES_REQUIRED (terminal; a new DRAFT is started from it)
--                                 -> APPROVED -> PUBLISHED
-- Approval and publication are separate: lg_menu_review_decide() publishes in the same transaction only when the business is LIVE. An
-- approved revision of a non-LIVE business waits, and the triggers on partners/locations publish it the moment the business becomes LIVE.
-- Nothing here ever changes a business's own status, and this has no link to onboarding/W05 review.
--
-- Existing menus. `lg_menu_items` was public the moment it was saved. To keep those menus up, each LIVE location's active items become one
-- PUBLISHED revision (source 'legacy_migration'); a non-LIVE location's become a private DRAFT. `lg_menu_items` is not dropped or changed.
-- Inactive items are not copied (they were not public); they stay in lg_menu_items. Run again: locations with a revision are skipped.
--
-- RLS on, no policies, no grants for anon/authenticated (see migration 200).
-- Safe to re-run. Apply AFTER 202 and BEFORE the backend release.
-- ============================================================

BEGIN;

-- ── Photo Menu ───────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('location-menu-photos', 'location-menu-photos', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']::text[])
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE TABLE IF NOT EXISTS location_menu_photos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id  uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  category     text NOT NULL DEFAULT '',
  storage_path text,  -- object in the private bucket
  legacy_url   text,  -- already-public URL from locations.menu.images
  mime_type    text,
  size_bytes   integer,
  width        integer,
  height       integer,
  alt_text     text,
  sort_order   integer NOT NULL DEFAULT 0,
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT location_menu_photos_one_source CHECK ((storage_path IS NULL) <> (legacy_url IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_location_menu_photos_location ON location_menu_photos (location_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS uq_location_menu_photos_legacy ON location_menu_photos (location_id, legacy_url) WHERE legacy_url IS NOT NULL;

ALTER TABLE location_menu_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON location_menu_photos FROM PUBLIC, anon, authenticated;
GRANT ALL ON location_menu_photos TO service_role;

INSERT INTO location_menu_photos (location_id, legacy_url, sort_order)
SELECT l.id, img.url, (img.ord * 10)::integer
FROM locations l
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(l.menu -> 'images') = 'array' THEN l.menu -> 'images' ELSE '[]'::jsonb END
) WITH ORDINALITY AS img(url, ord)
WHERE length(trim(img.url)) > 0
ON CONFLICT DO NOTHING;

-- ── Structured Menu ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS lg_menu_revisions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id          uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  revision_number      integer NOT NULL,
  status               text NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUIRED', 'APPROVED', 'PUBLISHED')),
  content              jsonb NOT NULL DEFAULT '{"categories":[]}'::jsonb,
  content_hash         text,
  source               text NOT NULL DEFAULT 'merchant' CHECK (source IN ('merchant', 'legacy_migration')),
  based_on_revision_id uuid REFERENCES lg_menu_revisions(id) ON DELETE SET NULL,
  created_by           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  confirmed_complete   boolean NOT NULL DEFAULT false,
  submitted_at         timestamptz,
  submitted_by         uuid,
  reviewed_at          timestamptz,
  reviewed_by          uuid REFERENCES admin_users(id),
  decision             text CHECK (decision IN ('APPROVED', 'CHANGES_REQUIRED')),
  feedback             text,
  approved_at          timestamptz,
  published_at         timestamptz,
  superseded_at        timestamptz,
  UNIQUE (location_id, revision_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_menu_revisions_one_draft ON lg_menu_revisions (location_id) WHERE status = 'DRAFT';
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_menu_revisions_one_in_review ON lg_menu_revisions (location_id) WHERE status = 'IN_REVIEW';
CREATE INDEX IF NOT EXISTS idx_lg_menu_revisions_queue ON lg_menu_revisions (status, submitted_at DESC);

ALTER TABLE locations ADD COLUMN IF NOT EXISTS last_published_menu_revision_id uuid REFERENCES lg_menu_revisions(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS lg_menu_revision_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid NOT NULL REFERENCES lg_menu_revisions(id) ON DELETE CASCADE,
  location_id uuid NOT NULL,
  action      text NOT NULL,
  from_status text,
  to_status   text,
  actor_type  text NOT NULL CHECK (actor_type IN ('business', 'admin', 'system')),
  actor_id    uuid,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lg_menu_revision_events_revision ON lg_menu_revision_events (revision_id, created_at);

ALTER TABLE lg_menu_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_menu_revision_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_menu_revisions, lg_menu_revision_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON lg_menu_revisions, lg_menu_revision_events TO service_role;

-- Freezes every revision that has left DRAFT and allows only the real status moves.
CREATE OR REPLACE FUNCTION lg_menu_revisions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- pg_trigger_depth() > 1 = a cascade from deleting the location itself, which must keep working.
    IF OLD.status <> 'DRAFT' AND pg_trigger_depth() <= 1 THEN
      RAISE EXCEPTION 'menu_revision_immutable';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.id <> OLD.id OR NEW.location_id <> OLD.location_id OR NEW.revision_number <> OLD.revision_number THEN
    RAISE EXCEPTION 'menu_revision_immutable';
  END IF;

  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'DRAFT' AND NEW.status = 'IN_REVIEW')
    OR (OLD.status = 'IN_REVIEW' AND NEW.status IN ('CHANGES_REQUIRED', 'APPROVED'))
    OR (OLD.status = 'APPROVED' AND NEW.status = 'PUBLISHED')
  ) THEN
    RAISE EXCEPTION 'menu_revision_invalid_transition';
  END IF;

  IF OLD.status = 'DRAFT' AND NEW.status = 'DRAFT' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.content IS DISTINCT FROM OLD.content THEN
    RAISE EXCEPTION 'menu_revision_immutable';
  END IF;

  IF OLD.status <> 'DRAFT' AND (
       NEW.content_hash IS DISTINCT FROM OLD.content_hash
    OR NEW.confirmed_complete IS DISTINCT FROM OLD.confirmed_complete
    OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
    OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
  ) THEN
    RAISE EXCEPTION 'menu_revision_immutable';
  END IF;

  IF OLD.status NOT IN ('DRAFT', 'IN_REVIEW') AND (
       NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
    OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.decision IS DISTINCT FROM OLD.decision
    OR NEW.feedback IS DISTINCT FROM OLD.feedback
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
  ) THEN
    RAISE EXCEPTION 'menu_revision_immutable';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lg_menu_revisions_guard ON lg_menu_revisions;
CREATE TRIGGER trg_lg_menu_revisions_guard
  BEFORE UPDATE OR DELETE ON lg_menu_revisions
  FOR EACH ROW EXECUTE FUNCTION lg_menu_revisions_guard();

CREATE OR REPLACE FUNCTION lg_menu_revision_events_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'menu_revision_event_immutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_lg_menu_revision_events_guard ON lg_menu_revision_events;
CREATE TRIGGER trg_lg_menu_revision_events_guard
  BEFORE UPDATE OR DELETE ON lg_menu_revision_events
  FOR EACH ROW EXECUTE FUNCTION lg_menu_revision_events_guard();

-- The one definition of LIVE in SQL. Same rule as lib/businessLive.js. A location with no partner is an Admin-managed location: there
-- `active` alone decides, as it always has.
CREATE OR REPLACE FUNCTION lg_location_is_live(p_location_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE((
    SELECT l.active
       AND COALESCE(l.availability_state, 'live') <> 'not_redeemable'
       AND (l.partner_id IS NULL OR (p.onboarding_status = 'live' AND p.active))
    FROM locations l
    LEFT JOIN partners p ON p.id = l.partner_id
    WHERE l.id = p_location_id
  ), false);
$$;

-- Publishes one APPROVED revision: moves the public pointer and marks the previous public revision as replaced, in one step.
CREATE OR REPLACE FUNCTION lg_menu_publish_revision(p_revision_id uuid, p_actor_type text, p_actor_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  r lg_menu_revisions%ROWTYPE;
  previous_id uuid;
BEGIN
  SELECT * INTO r FROM lg_menu_revisions WHERE id = p_revision_id FOR UPDATE;
  IF NOT FOUND OR r.status <> 'APPROVED' THEN RAISE EXCEPTION 'revision_not_approved'; END IF;

  SELECT last_published_menu_revision_id INTO previous_id FROM locations WHERE id = r.location_id FOR UPDATE;

  UPDATE lg_menu_revisions SET status = 'PUBLISHED', published_at = now() WHERE id = r.id;
  UPDATE locations SET last_published_menu_revision_id = r.id WHERE id = r.location_id;
  IF previous_id IS NOT NULL AND previous_id <> r.id THEN
    UPDATE lg_menu_revisions SET superseded_at = now() WHERE id = previous_id;
  END IF;

  INSERT INTO lg_menu_revision_events (revision_id, location_id, action, from_status, to_status, actor_type, actor_id)
  VALUES (r.id, r.location_id, 'published', 'APPROVED', 'PUBLISHED', p_actor_type, p_actor_id);
END;
$$;

-- The Admin decision: locks the exact revision, refuses anything but a frozen IN_REVIEW revision matching what the Admin saw, records the
-- decision and (approve + LIVE) publishes, all in one transaction.
CREATE OR REPLACE FUNCTION lg_menu_review_decide(
  p_revision_id uuid, p_admin_id uuid, p_decision text, p_feedback text, p_expected_hash text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  r lg_menu_revisions%ROWTYPE;
  clean_feedback text := NULLIF(trim(COALESCE(p_feedback, '')), '');
  live boolean;
BEGIN
  IF p_decision NOT IN ('APPROVED', 'CHANGES_REQUIRED') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  IF p_decision = 'CHANGES_REQUIRED' AND clean_feedback IS NULL THEN RAISE EXCEPTION 'feedback_required'; END IF;

  SELECT * INTO r FROM lg_menu_revisions WHERE id = p_revision_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'revision_not_found'; END IF;
  IF r.status <> 'IN_REVIEW' THEN RAISE EXCEPTION 'revision_not_in_review'; END IF;
  IF p_expected_hash IS NULL OR r.content_hash IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'revision_hash_mismatch'; END IF;

  UPDATE lg_menu_revisions
  SET status = p_decision, decision = p_decision, feedback = clean_feedback, reviewed_at = now(), reviewed_by = p_admin_id,
      approved_at = CASE WHEN p_decision = 'APPROVED' THEN now() END
  WHERE id = r.id;

  INSERT INTO lg_menu_revision_events (revision_id, location_id, action, from_status, to_status, actor_type, actor_id, note)
  VALUES (r.id, r.location_id, lower(p_decision), 'IN_REVIEW', p_decision, 'admin', p_admin_id, clean_feedback);

  live := lg_location_is_live(r.location_id);

  IF p_decision = 'APPROVED' THEN
    -- Only the newest approval can go public: an older one still waiting is replaced.
    UPDATE lg_menu_revisions SET superseded_at = now()
    WHERE location_id = r.location_id AND status = 'APPROVED' AND id <> r.id AND superseded_at IS NULL;
    IF live THEN PERFORM lg_menu_publish_revision(r.id, 'admin', p_admin_id); END IF;
  END IF;

  RETURN jsonb_build_object(
    'revision_id', r.id,
    'status', (SELECT status FROM lg_menu_revisions WHERE id = r.id),
    'business_live', live
  );
END;
$$;

-- A waiting approval goes public when its business becomes LIVE. Runs from the triggers below, so go-live needs no change.
CREATE OR REPLACE FUNCTION lg_menu_publish_waiting(p_location_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  waiting uuid;
BEGIN
  IF NOT lg_location_is_live(p_location_id) THEN RETURN; END IF;
  SELECT id INTO waiting FROM lg_menu_revisions
  WHERE location_id = p_location_id AND status = 'APPROVED' AND superseded_at IS NULL
  ORDER BY approved_at DESC LIMIT 1;
  IF waiting IS NOT NULL THEN PERFORM lg_menu_publish_revision(waiting, 'system', NULL); END IF;
END;
$$;

CREATE OR REPLACE FUNCTION lg_menu_on_location_live() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM lg_menu_publish_waiting(NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION lg_menu_on_partner_live() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  loc uuid;
BEGIN
  FOR loc IN SELECT id FROM locations WHERE partner_id = NEW.id LOOP
    PERFORM lg_menu_publish_waiting(loc);
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lg_menu_location_live ON locations;
CREATE TRIGGER trg_lg_menu_location_live
  AFTER UPDATE OF active, availability_state ON locations
  FOR EACH ROW WHEN (NEW.active) EXECUTE FUNCTION lg_menu_on_location_live();

DROP TRIGGER IF EXISTS trg_lg_menu_partner_live ON partners;
CREATE TRIGGER trg_lg_menu_partner_live
  AFTER UPDATE OF onboarding_status, active ON partners
  FOR EACH ROW WHEN (NEW.onboarding_status = 'live' AND NEW.active) EXECUTE FUNCTION lg_menu_on_partner_live();

REVOKE EXECUTE ON FUNCTION lg_location_is_live(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_publish_revision(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_review_decide(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_publish_waiting(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_revisions_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_revision_events_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_on_location_live() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION lg_menu_on_partner_live() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lg_location_is_live(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION lg_menu_review_decide(uuid, uuid, text, text, text) TO service_role;

-- ── Existing menus (lg_menu_items) ───────────────────────────

WITH grouped AS (
  SELECT
    i.location_id,
    COALESCE(NULLIF(trim(i.category), ''), 'other') AS category,
    min(i.sort_order) AS category_order,
    jsonb_agg(
      jsonb_strip_nulls(jsonb_build_object(
        'id', i.id::text,
        'name', COALESCE(NULLIF(trim(i.name_nl), ''), i.name_en),
        'name_en', NULLIF(trim(i.name_en), ''),
        'description', NULLIF(trim(COALESCE(i.description_nl, '')), ''),
        'description_en', NULLIF(trim(COALESCE(i.description_en, '')), ''),
        'price_cents', round(i.price * 100)::integer,
        'image_url', i.image_url
      )) ORDER BY i.sort_order, i.created_at
    ) AS items
  FROM lg_menu_items i
  WHERE i.active = true
  GROUP BY i.location_id, 2
),
menus AS (
  SELECT
    g.location_id,
    jsonb_build_object('categories', jsonb_agg(
      jsonb_build_object(
        'id', gen_random_uuid()::text,
        -- Old fixed values were lowercase keys; PlaceMenuTab showed them capitalised.
        'name', CASE WHEN g.category IN ('coffee', 'breakfast', 'lunch', 'drinks', 'sweets', 'other') THEN initcap(g.category) ELSE g.category END,
        'items', g.items
      ) ORDER BY g.category_order, g.category
    )) AS content
  FROM grouped g
  GROUP BY g.location_id
),
inserted AS (
  INSERT INTO lg_menu_revisions (location_id, revision_number, status, content, source, confirmed_complete, approved_at, published_at)
  SELECT
    m.location_id, 1,
    CASE WHEN lg_location_is_live(m.location_id) THEN 'PUBLISHED' ELSE 'DRAFT' END,
    m.content, 'legacy_migration', false,
    CASE WHEN lg_location_is_live(m.location_id) THEN now() END,
    CASE WHEN lg_location_is_live(m.location_id) THEN now() END
  FROM menus m
  WHERE NOT EXISTS (SELECT 1 FROM lg_menu_revisions r WHERE r.location_id = m.location_id)
  RETURNING id, location_id, status
),
pointed AS (
  UPDATE locations l SET last_published_menu_revision_id = ins.id
  FROM inserted ins
  WHERE l.id = ins.location_id AND ins.status = 'PUBLISHED'
  RETURNING l.id
)
INSERT INTO lg_menu_revision_events (revision_id, location_id, action, to_status, actor_type, note)
SELECT ins.id, ins.location_id, 'legacy_migration', ins.status, 'system', 'Migrated from lg_menu_items (migration 203).'
FROM inserted ins;

COMMIT;

NOTIFY pgrst, 'reload schema';
