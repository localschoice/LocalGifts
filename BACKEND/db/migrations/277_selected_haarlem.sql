-- 277_selected_haarlem.sql
-- LocalGifts Selected · Haarlem 30 (client package, 28 Dec 2026): one personal invitation link per prospect business at
-- business.localgifts.nl/selected/{token}, one stored reply per submission (idempotent per request key) and one Partnerteam
-- notification per stored reply.
--
-- Based on the client's proposed supabase/001_selected.sql, adapted to this project: the tables live in public (like every other
-- table here) with RLS on and no policies, and every privilege is revoked from anon/authenticated, so only the backend's service
-- role can read or write them. Only a SHA-256 digest of each link is stored, never the link itself.
-- A reply is never an account, listing, order, payment or subscription: nothing here touches partners, locations or gifts.

BEGIN;

CREATE TABLE IF NOT EXISTS lg_selected_invitations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash  text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  slug        text NOT NULL CHECK (length(slug) BETWEEN 1 AND 160),
  revision    text NOT NULL CHECK (length(revision) BETWEEN 1 AND 128),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  is_test     boolean NOT NULL DEFAULT false,
  issued_by   text,
  revoked_by  text,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- At most one usable link per business: issuing a new one revokes the previous one (in lg_selected_issue).
CREATE UNIQUE INDEX IF NOT EXISTS lg_selected_one_link ON lg_selected_invitations (slug) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS lg_selected_invitations_slug ON lg_selected_invitations (slug, created_at DESC);

CREATE TABLE IF NOT EXISTS lg_selected_responses (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id  uuid NOT NULL REFERENCES lg_selected_invitations(id) ON DELETE CASCADE,
  revision       text NOT NULL,
  request_id     text NOT NULL CHECK (length(request_id) BETWEEN 1 AND 160),
  payload        jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status         text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  staff_note     text CHECK (staff_note IS NULL OR length(staff_note) <= 2000),
  updated_by     text,
  updated_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (invitation_id, request_id)
);
CREATE INDEX IF NOT EXISTS lg_selected_responses_created ON lg_selected_responses (created_at DESC);

CREATE TABLE IF NOT EXISTS lg_selected_outbox (
  response_id   uuid PRIMARY KEY REFERENCES lg_selected_responses(id) ON DELETE CASCADE,
  topic         text NOT NULL DEFAULT 'partnerteam.response_received',
  attempts      integer NOT NULL DEFAULT 0,
  available_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_until   timestamptz,
  sent_at       timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS lg_selected_pending ON lg_selected_outbox (available_at) WHERE sent_at IS NULL;

ALTER TABLE lg_selected_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_selected_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_selected_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_invitations, lg_selected_responses, lg_selected_outbox FROM PUBLIC, anon, authenticated;

-- Issue a link for one business; revokes its previous link in the same transaction.
CREATE OR REPLACE FUNCTION public.lg_selected_issue(
  p_token_hash text, p_slug text, p_revision text, p_expires_at timestamptz, p_is_test boolean, p_issued_by text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE new_id uuid;
BEGIN
  -- Serialise replacements for one business, also when it has no link yet.
  PERFORM pg_advisory_xact_lock(hashtext('lg_selected'), hashtext(p_slug));
  UPDATE lg_selected_invitations SET revoked_at = clock_timestamp(), revoked_by = p_issued_by
    WHERE slug = p_slug AND revoked_at IS NULL;
  INSERT INTO lg_selected_invitations (token_hash, slug, revision, expires_at, is_test, issued_by)
    VALUES (p_token_hash, p_slug, p_revision, p_expires_at, coalesce(p_is_test, false), p_issued_by)
    RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

-- The usable link for a digest, or null when unknown, revoked or expired.
CREATE OR REPLACE FUNCTION public.lg_selected_resolve(p_token_hash text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT jsonb_build_object('id', id, 'slug', slug, 'revision', revision, 'expiresAt', expires_at)
    FROM lg_selected_invitations
    WHERE token_hash = p_token_hash AND revoked_at IS NULL AND expires_at > clock_timestamp();
$$;

-- Store one reply and its one notification together. The same request key with the same payload returns the original reply
-- ('duplicate'); a different payload under that key is a 'conflict'. The link is rechecked inside the transaction.
CREATE OR REPLACE FUNCTION public.lg_selected_submit(
  p_token_hash text, p_revision text, p_request_id text, p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  link lg_selected_invitations%ROWTYPE;
  previous lg_selected_responses%ROWTYPE;
  saved_id uuid;
BEGIN
  SELECT * INTO link FROM lg_selected_invitations WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR link.revoked_at IS NOT NULL OR link.expires_at <= clock_timestamp()
     OR link.revision IS DISTINCT FROM p_revision THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT * INTO previous FROM lg_selected_responses WHERE invitation_id = link.id AND request_id = p_request_id;
  IF FOUND THEN
    IF previous.payload = p_payload THEN
      RETURN jsonb_build_object('status', 'duplicate', 'id', previous.id);
    END IF;
    RETURN jsonb_build_object('status', 'conflict');
  END IF;

  INSERT INTO lg_selected_responses (invitation_id, revision, request_id, payload)
    VALUES (link.id, link.revision, p_request_id, p_payload) RETURNING id INTO saved_id;
  INSERT INTO lg_selected_outbox (response_id) VALUES (saved_id);
  RETURN jsonb_build_object('status', 'saved', 'id', saved_id);
END;
$$;

-- Notification worker: lease up to p_limit due notifications (row locks, SKIP LOCKED) so two runs never send the same one.
CREATE OR REPLACE FUNCTION public.lg_selected_claim_outbox(p_limit integer, p_lease_seconds integer)
RETURNS SETOF lg_selected_outbox LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  UPDATE lg_selected_outbox o
     SET attempts = o.attempts + 1, lease_until = clock_timestamp() + make_interval(secs => p_lease_seconds)
   WHERE o.response_id IN (
     SELECT response_id FROM lg_selected_outbox
      WHERE sent_at IS NULL AND available_at <= clock_timestamp()
        AND (lease_until IS NULL OR lease_until < clock_timestamp())
      ORDER BY available_at
      LIMIT greatest(1, least(p_limit, 50))
      FOR UPDATE SKIP LOCKED)
  RETURNING o.*;
$$;

REVOKE ALL ON FUNCTION public.lg_selected_issue(text, text, text, timestamptz, boolean, text),
  public.lg_selected_resolve(text), public.lg_selected_submit(text, text, text, jsonb),
  public.lg_selected_claim_outbox(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_issue(text, text, text, timestamptz, boolean, text),
  public.lg_selected_resolve(text), public.lg_selected_submit(text, text, text, jsonb),
  public.lg_selected_claim_outbox(integer, integer) TO service_role;

COMMIT;

-- Check: SELECT count(*) AS selected_tables FROM information_schema.tables
--   WHERE table_schema = 'public' AND table_name LIKE 'lg_selected_%';   -- expect 3
