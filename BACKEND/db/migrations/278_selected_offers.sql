-- 278_selected_offers.sql
-- Selected · Haarlem 30 (client update, 28 Dec 2026): one personal platform offer per business, separate from the campaign gifts.
-- Four internal levels (months included at no charge in year one: 12 / 9 / 6 / 3), first-year total = (12 - months) x EUR 8.25,
-- EUR 99 per year on renewal, excluding VAT, no automatic renewal. Every offer starts hidden. Staff record the conversation, then
-- release the offer to the CURRENT active link. Editing, hiding, replacing or revoking the link hides it again. "Ik heb interesse"
-- stores one reply with the shown price snapshot and one Partnerteam notification. Nothing here bills, subscribes or publishes.
-- Needs 277. Rerunnable.

BEGIN;

CREATE TABLE IF NOT EXISTS lg_selected_offers (
  slug           text PRIMARY KEY CHECK (length(slug) BETWEEN 1 AND 160),
  months         integer NOT NULL CHECK (months IN (3, 6, 9, 12)),
  version        integer NOT NULL DEFAULT 1 CHECK (version > 0),
  talked_at      timestamptz,
  talked_by      text,
  published_for  uuid,
  published_at   timestamptz,
  requested_at   timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (published_for IS NULL OR talked_at IS NOT NULL),
  CHECK (requested_at IS NULL OR published_for IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS lg_selected_offer_history (
  slug       text NOT NULL REFERENCES lg_selected_offers(slug) ON DELETE CASCADE,
  version    integer NOT NULL,
  operation  text NOT NULL CHECK (operation IN ('edit', 'talk', 'publish', 'hide', 'revoke')),
  months     integer NOT NULL,
  actor      text NOT NULL,
  at         timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (slug, version)
);

ALTER TABLE lg_selected_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_selected_offer_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_offers, lg_selected_offer_history FROM PUBLIC, anon, authenticated;

-- Client's starting distribution (10 x 12, 10 x 9, 5 x 6, 5 x 3). Applied once: staff decisions are never overwritten.
INSERT INTO lg_selected_offers (slug, months) VALUES
  ('01-toujours', 9), ('02-hofje-zonder-zorgen', 9), ('03-jopenkerk', 12), ('04-novecento', 3), ('05-sukiya', 9),
  ('06-restaurant-de-molenplas', 12), ('07-deplanu', 6), ('08-haarlemsche-snackbar', 3), ('09-olala-chocola', 12),
  ('10-mamaloves', 12), ('11-van-der-pigge', 9), ('12-game-time', 3), ('13-bakkerij-vink', 9), ('14-toko-exotica', 9),
  ('15-haarlemse-klei', 12), ('16-smidtje-canal-cruises', 12), ('17-ultimate-vr', 9), ('18-barbier-rogier-haarlem', 6),
  ('19-idealeye', 12), ('20-skinproof-by-irene', 9), ('21-grietjes-bloemen-en-planten', 12), ('22-thaimassage-chailai', 12),
  ('23-boulderhal-de-fabriek', 9), ('24-kleine-helden', 9), ('25-alexanderhoeve-schalkwijk', 6), ('26-midgetgolfparadijs', 6),
  ('27-vinylfreaks', 12), ('28-dierenspeciaalzaak-hoeben', 3), ('29-houtbewerkingscursus-nl', 6), ('30-dc-wash', 3)
ON CONFLICT (slug) DO NOTHING;

-- The only offer fields an owner ever receives. Amounts in cents, computed here, never taken from a request.
CREATE OR REPLACE FUNCTION public.lg_selected_offer_terms(m integer, v integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('months', m, 'firstYearCents', (12 - m) * 825, 'annualCents', 9900, 'version', v);
$$;

-- Staff actions. p_link_id (publish only) is the active link the service checked against the current invitation text.
-- Returns {status: ok | stale | invalid | unknown | already_talked | not_talked | already_visible | not_visible | no_link}.
CREATE OR REPLACE FUNCTION public.lg_selected_offer_change(
  p_slug text, p_op text, p_version integer, p_months integer, p_actor text, p_link_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  item lg_selected_offers%ROWTYPE;
  link lg_selected_invitations%ROWTYPE;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_actor IS NULL OR length(btrim(p_actor)) NOT BETWEEN 1 AND 160
     OR p_op IS NULL OR p_op NOT IN ('edit', 'talk', 'publish', 'hide')
     OR (p_op = 'edit' AND (p_months IS NULL OR p_months NOT IN (3, 6, 9, 12)))
     OR (p_op <> 'edit' AND p_months IS NOT NULL)
     OR (p_op = 'publish' AND p_link_id IS NULL) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  -- Same lock order as link issuing and interest: invitation first, then offer.
  IF p_op = 'publish' THEN
    PERFORM pg_advisory_xact_lock(hashtext('lg_selected'), hashtext(p_slug));
    SELECT * INTO link FROM lg_selected_invitations WHERE id = p_link_id FOR UPDATE;
  END IF;
  SELECT * INTO item FROM lg_selected_offers WHERE slug = p_slug FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'unknown'); END IF;
  IF item.version IS DISTINCT FROM p_version THEN RETURN jsonb_build_object('status', 'stale'); END IF;

  IF p_op = 'edit' THEN
    item.months := p_months; item.published_for := NULL; item.published_at := NULL;
  ELSIF p_op = 'talk' THEN
    IF item.talked_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already_talked'); END IF;
    item.talked_at := stamp; item.talked_by := p_actor;
  ELSIF p_op = 'publish' THEN
    IF item.talked_at IS NULL THEN RETURN jsonb_build_object('status', 'not_talked'); END IF;
    IF link.id IS NULL OR link.slug <> p_slug OR link.revoked_at IS NOT NULL OR link.expires_at <= stamp THEN
      RETURN jsonb_build_object('status', 'no_link');
    END IF;
    IF item.published_for = link.id THEN RETURN jsonb_build_object('status', 'already_visible'); END IF;
    item.published_for := link.id; item.published_at := stamp;
  ELSE
    IF item.published_for IS NULL THEN RETURN jsonb_build_object('status', 'not_visible'); END IF;
    item.published_for := NULL; item.published_at := NULL;
  END IF;

  UPDATE lg_selected_offers SET months = item.months, talked_at = item.talked_at, talked_by = item.talked_by,
    published_for = item.published_for, published_at = item.published_at, requested_at = NULL,
    version = version + 1, updated_at = stamp
  WHERE slug = p_slug;
  INSERT INTO lg_selected_offer_history (slug, version, operation, months, actor, at)
    VALUES (p_slug, p_version + 1, p_op, item.months, p_actor, stamp);
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

-- Owner view: the terms only when released to exactly this active link (and text revision), else null.
CREATE OR REPLACE FUNCTION public.lg_selected_offer_view(p_token_hash text, p_revision text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT lg_selected_offer_terms(o.months, o.version) || jsonb_build_object('requested', o.requested_at IS NOT NULL)
    FROM lg_selected_invitations i
    JOIN lg_selected_offers o ON o.slug = i.slug AND o.published_for = i.id AND o.talked_at IS NOT NULL
   WHERE i.token_hash = p_token_hash AND i.revision = p_revision
     AND i.revoked_at IS NULL AND i.expires_at > clock_timestamp();
$$;

-- "Ik heb interesse". Returns {status: saved | duplicate | conflict | inactive, id}. The stored snapshot is built here.
CREATE OR REPLACE FUNCTION public.lg_selected_offer_interest(
  p_token_hash text, p_revision text, p_request_id text, p_version integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  link lg_selected_invitations%ROWTYPE;
  item lg_selected_offers%ROWTYPE;
  previous lg_selected_responses%ROWTYPE;
  saved_id uuid;
BEGIN
  SELECT * INTO link FROM lg_selected_invitations WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR link.revoked_at IS NOT NULL OR link.expires_at <= clock_timestamp()
     OR link.revision IS DISTINCT FROM p_revision THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;
  SELECT * INTO item FROM lg_selected_offers WHERE slug = link.slug FOR UPDATE;
  IF NOT FOUND OR item.published_for IS DISTINCT FROM link.id OR item.talked_at IS NULL
     OR item.version IS DISTINCT FROM p_version THEN
    RETURN jsonb_build_object('status', 'conflict');
  END IF;
  SELECT * INTO previous FROM lg_selected_responses WHERE invitation_id = link.id AND request_id = p_request_id;
  IF FOUND THEN
    IF previous.payload->>'kind' = 'interest' AND (previous.payload->'offer'->>'version')::integer = p_version THEN
      RETURN jsonb_build_object('status', 'duplicate', 'id', previous.id);
    END IF;
    RETURN jsonb_build_object('status', 'conflict');
  END IF;
  IF item.requested_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'duplicate'); END IF;
  INSERT INTO lg_selected_responses (invitation_id, revision, request_id, payload)
    VALUES (link.id, link.revision, p_request_id,
            jsonb_build_object('kind', 'interest', 'offer', lg_selected_offer_terms(item.months, item.version)))
    RETURNING id INTO saved_id;
  INSERT INTO lg_selected_outbox (response_id) VALUES (saved_id);
  UPDATE lg_selected_offers SET requested_at = clock_timestamp() WHERE slug = item.slug;
  RETURN jsonb_build_object('status', 'saved', 'id', saved_id);
END;
$$;

-- A revoked, replaced or deleted link takes its released offer with it. A new link needs a new release.
CREATE OR REPLACE FUNCTION public.lg_selected_offer_unlink() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE item lg_selected_offers%ROWTYPE;
BEGIN
  UPDATE lg_selected_offers SET published_for = NULL, published_at = NULL, requested_at = NULL,
    version = version + 1, updated_at = clock_timestamp()
   WHERE published_for = OLD.id RETURNING * INTO item;
  IF FOUND THEN
    INSERT INTO lg_selected_offer_history (slug, version, operation, months, actor)
      VALUES (item.slug, item.version, 'revoke', item.months, 'system');
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS lg_selected_offer_on_revoke ON lg_selected_invitations;
CREATE TRIGGER lg_selected_offer_on_revoke AFTER UPDATE OF revoked_at ON lg_selected_invitations
  FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION public.lg_selected_offer_unlink();
DROP TRIGGER IF EXISTS lg_selected_offer_on_delete ON lg_selected_invitations;
CREATE TRIGGER lg_selected_offer_on_delete AFTER DELETE ON lg_selected_invitations
  FOR EACH ROW EXECUTE FUNCTION public.lg_selected_offer_unlink();

REVOKE ALL ON FUNCTION public.lg_selected_offer_terms(integer, integer),
  public.lg_selected_offer_change(text, text, integer, integer, text, uuid),
  public.lg_selected_offer_view(text, text),
  public.lg_selected_offer_interest(text, text, text, integer),
  public.lg_selected_offer_unlink() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_selected_offer_terms(integer, integer),
  public.lg_selected_offer_change(text, text, integer, integer, text, uuid),
  public.lg_selected_offer_view(text, text),
  public.lg_selected_offer_interest(text, text, text, integer) TO service_role;

COMMIT;
