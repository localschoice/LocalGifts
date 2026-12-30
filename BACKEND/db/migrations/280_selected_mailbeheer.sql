-- 280_selected_mailbeheer.sql
-- Selected · Haarlem 30 · Mailbeheer (client package, 30 Dec 2026): per business one editable draft of the invitation email, both
-- gifts and the page texts; staff preview it and send that exact version to one recipient from Admin.
--
-- One row per (slug, version). The newest row is the business's current state: 'draft' (editable), 'sending' (claimed, the email
-- is on its way), 'sent' (provider accepted and the personal link is active), 'failed' (definitely not accepted, can be resent
-- after a check) or 'unknown' (no clear answer from the provider, or the link could not be activated: check before anything else).
-- A version can be claimed once, so a double click never sends twice. Saving after a send starts a new version.
-- `snapshot` is the invitation record exactly as sent, kept as text because the personal link's revision is the SHA-256 of that
-- exact JSON text (jsonb would reorder the keys). The personal link (lg_selected_invitations, 277) is issued only after the
-- provider accepted the email, so a failed send never retires the link a business already has.
-- Based on the package's supabase/005_maildesk.sql, adapted to this project (public schema, RLS on, service role only).
-- Needs 277. Rerunnable.

BEGIN;

CREATE TABLE IF NOT EXISTS lg_selected_mail (
  slug           text NOT NULL CHECK (length(slug) BETWEEN 1 AND 160),
  version        integer NOT NULL CHECK (version >= 1),
  "values"       jsonb NOT NULL CHECK (jsonb_typeof("values") = 'object'),
  status         text NOT NULL CHECK (status IN ('draft', 'sending', 'sent', 'failed', 'unknown')),
  saved_by       text,
  saved_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  reference      text,
  recipient      text CHECK (recipient IS NULL OR length(recipient) <= 254),
  is_test        boolean NOT NULL DEFAULT false,
  token_hash     text CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
  revision       text CHECK (revision IS NULL OR revision ~ '^[0-9a-f]{64}$'),
  snapshot       text CHECK (snapshot IS NULL OR json_typeof(snapshot::json) = 'object'),
  expires_at     timestamptz,
  sent_by        text,
  claimed_at     timestamptz,
  accepted_at    timestamptz,
  provider_id    text,
  error          text CHECK (error IS NULL OR length(error) <= 300),
  finished_at    timestamptz,
  PRIMARY KEY (slug, version),
  CHECK (status = 'draft' OR (reference IS NOT NULL AND recipient IS NOT NULL AND token_hash IS NOT NULL
         AND revision IS NOT NULL AND snapshot IS NOT NULL AND expires_at IS NOT NULL AND claimed_at IS NOT NULL)),
  CHECK (status <> 'sent' OR accepted_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS lg_selected_mail_revision ON lg_selected_mail (slug, revision) WHERE accepted_at IS NOT NULL;

ALTER TABLE lg_selected_mail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_mail FROM PUBLIC, anon, authenticated;

-- Save a draft. p_version is the version the staff member opened (0 = nothing saved yet). Returns {status: ok|stale|busy, version}.
CREATE OR REPLACE FUNCTION public.lg_selected_mail_save(p_slug text, p_version integer, p_values jsonb, p_actor text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE cur lg_selected_mail%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('lg_selected_mail'), hashtext(p_slug));
  SELECT * INTO cur FROM lg_selected_mail WHERE slug = p_slug ORDER BY version DESC LIMIT 1;
  IF coalesce(cur.version, 0) <> p_version THEN RETURN jsonb_build_object('status', 'stale'); END IF;
  IF cur.status IN ('sending', 'unknown') THEN RETURN jsonb_build_object('status', 'busy'); END IF;
  IF cur.status = 'draft' THEN
    UPDATE lg_selected_mail SET version = p_version + 1, "values" = p_values, saved_by = p_actor, saved_at = clock_timestamp()
     WHERE slug = p_slug AND version = p_version;
  ELSE
    INSERT INTO lg_selected_mail (slug, version, "values", status, saved_by) VALUES (p_slug, p_version + 1, p_values, 'draft', p_actor);
  END IF;
  RETURN jsonb_build_object('status', 'ok', 'version', p_version + 1);
END;
$$;

-- Claim the exact version for one send (draft or failed only). Returns {status: ok|stale|busy}.
CREATE OR REPLACE FUNCTION public.lg_selected_mail_claim(
  p_slug text, p_version integer, p_values jsonb, p_reference text, p_recipient text, p_is_test boolean, p_token_hash text,
  p_revision text, p_snapshot text, p_expires_at timestamptz, p_actor text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE cur lg_selected_mail%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('lg_selected_mail'), hashtext(p_slug));
  SELECT * INTO cur FROM lg_selected_mail WHERE slug = p_slug ORDER BY version DESC LIMIT 1;
  IF NOT FOUND OR cur.version <> p_version THEN RETURN jsonb_build_object('status', 'stale'); END IF;
  IF cur.status NOT IN ('draft', 'failed') THEN RETURN jsonb_build_object('status', 'busy'); END IF;
  UPDATE lg_selected_mail SET status = 'sending', "values" = p_values, reference = p_reference, recipient = p_recipient,
         is_test = coalesce(p_is_test, false), token_hash = p_token_hash, revision = p_revision, snapshot = p_snapshot,
         expires_at = p_expires_at, sent_by = p_actor, claimed_at = clock_timestamp(), accepted_at = NULL, provider_id = NULL,
         error = NULL, finished_at = NULL
   WHERE slug = p_slug AND version = p_version;
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

-- Record the provider's answer for a claimed send. 'accepted' stores the acceptance (status stays 'sending' until the link is
-- active); 'sent' / 'failed' / 'unknown' finish it. Only the claim with the same reference can be updated.
CREATE OR REPLACE FUNCTION public.lg_selected_mail_finish(
  p_slug text, p_version integer, p_reference text, p_status text, p_provider_id text, p_error text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE cur lg_selected_mail%ROWTYPE;
BEGIN
  IF p_status NOT IN ('accepted', 'sent', 'failed', 'unknown') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  SELECT * INTO cur FROM lg_selected_mail WHERE slug = p_slug AND version = p_version FOR UPDATE;
  IF NOT FOUND OR cur.reference IS DISTINCT FROM p_reference OR cur.status NOT IN ('sending', 'unknown') THEN
    RETURN jsonb_build_object('status', 'stale');
  END IF;
  IF p_status = 'failed' AND cur.accepted_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already_accepted'); END IF;
  IF p_status = 'sent' AND cur.accepted_at IS NULL THEN RETURN jsonb_build_object('status', 'not_accepted'); END IF;
  UPDATE lg_selected_mail
     SET accepted_at = CASE WHEN p_status = 'accepted' THEN coalesce(accepted_at, clock_timestamp()) ELSE accepted_at END,
         status = CASE WHEN p_status = 'accepted' THEN status ELSE p_status END,
         provider_id = coalesce(p_provider_id, provider_id),
         error = left(p_error, 300),
         finished_at = CASE WHEN p_status = 'accepted' THEN finished_at ELSE clock_timestamp() END
   WHERE slug = p_slug AND version = p_version;
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

REVOKE ALL ON FUNCTION public.lg_selected_mail_save(text, integer, jsonb, text),
  public.lg_selected_mail_claim(text, integer, jsonb, text, text, boolean, text, text, text, timestamptz, text),
  public.lg_selected_mail_finish(text, integer, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_mail_save(text, integer, jsonb, text),
  public.lg_selected_mail_claim(text, integer, jsonb, text, text, boolean, text, text, text, timestamptz, text),
  public.lg_selected_mail_finish(text, integer, text, text, text, text) TO service_role;

COMMIT;

-- Check: SELECT count(*) AS mail_table FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'lg_selected_mail';
--   -- expect 1
