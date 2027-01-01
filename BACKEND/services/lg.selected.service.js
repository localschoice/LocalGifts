/**
 * services/lg.selected.service.js
 *
 * LocalGifts Selected · Haarlem 30 (client package, 28 Dec 2026). Each of the 30 prospect businesses gets one personal link,
 * business.localgifts.nl/selected/{token}, that opens its invitation without an account. A reply (ideas with optional price and
 * times, or a callback request) is stored once per request key, with exactly one Partnerteam notification (migration 277).
 *
 * Only the SHA-256 digest of a link is stored. A link stops working when it expires, is replaced or revoked, or when the record's
 * text changes (the revision is a digest of the record). A reply is never an account, listing, order, payment or subscription.
 *
 * Personal offers (client update 28 Dec 2026, migration 278): four internal levels per business, hidden until staff record the
 * conversation and release the offer to the current link. The owner then sees only their own terms on the same link and can send a
 * non-binding "Ik heb interesse" (stored with the shown price, one Partnerteam notification). Nothing here bills or subscribes.
 */
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { SELECTED_RECORDS, bySlug, digest, revision, renderPage, unavailablePage } from '../lib/selected/render.js';
import { validate } from '../lib/selected/validate.js';
import { checkRateLimit, recordFailure } from './rateLimit.service.js';
import { sendLgSelectedReplyEmail } from '../lib/email.js';
import { defaultMailValues, materializeMail } from '../lib/selected/mailFields.js';
import { textsForInvitation } from '../lib/selected/pageTexts.js';
import { getSelectedPageTexts } from './siteContent.service.js';
import { noteVisit } from './lg.selected.visits.service.js';

export const SELECTED_DEFAULT_DAYS = 60;
export const SELECTED_MAX_DAYS = 180;
export const PARTNERTEAM_EMAIL = 'info@localgifts.nl';
// Test links never mail the Partnerteam inbox: their notices go to a test mailbox (Resend's delivery sink unless set).
export const TEST_NOTIFY_EMAIL = 'delivered@resend.dev';
export const RETENTION_DAYS = 90;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{16,100}$/;
// One invitation can store at most this many replies per hour (a stuck retry loop or abuse); the page asks to try later.
const MAX_REPLIES_PER_HOUR = 20;
// Unknown / retired links per IP: 20 free, then a growing pause (same table as the login brake).
const BAD_LINK_OPTS = { freeAttempts: 20, baseCooldownSeconds: 30, maxCooldownSeconds: 15 * 60 };

const selectedOrigin = () => (process.env.SELECTED_ORIGIN || process.env.LG_BUSINESS_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
const adminOrigin = () => (process.env.ADMIN_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
export const linkFor = (token) => `${selectedOrigin()}/selected/${token}`;

// Internal level names (staff only). Months included at no charge in year one; the owner never sees the level name.
export const OFFER_LEVELS = [
  { months: 12, label: 'Founding Partner' },
  { months: 9, label: 'Premium Selected' },
  { months: 6, label: 'Plus Selected' },
  { months: 3, label: 'Selected' },
];
export const OFFER_ANNUAL_CENTS = 9900;
export const offerFirstYearCents = (months) => (12 - months) * 825;
const levelFor = (months) => OFFER_LEVELS.find((l) => l.months === months)?.label ?? null;

/** The only offer fields an owner page may receive, checked again here whatever the database returns. */
export function publicTerms(value) {
  if (value == null) return null;
  const { months, firstYearCents, annualCents, version, requested } = value;
  if (!levelFor(months) || !Number.isSafeInteger(version) || version < 1 || firstYearCents !== offerFirstYearCents(months)
    || annualCents !== OFFER_ANNUAL_CENTS || typeof requested !== 'boolean') throw new Error('invalid_offer_terms');
  return { months, firstYearCents, annualCents, version, requested };
}

async function offerForLink(tokenHash, rev) {
  try {
    const { data, error } = await supabaseAdmin.rpc('lg_selected_offer_view', { p_token_hash: tokenHash, p_revision: rev });
    if (error) throw error;
    return publicTerms(data);
  } catch (err) {
    // Never block the invitation itself; without a confirmed release the owner simply sees no offer.
    console.error('[selected] offer not loaded:', err.message);
    return null;
  }
}

const draftIdFor = (tokenHash, rev) => digest(`draft/${tokenHash}/${rev}`).slice(0, 32);

// ─── Mailbeheer snapshots (client package 30 Dec 2026, migration 280) ─────────────
// A link sent from Mailbeheer carries the edited texts: its revision is the digest of the exact record sent with it (stored as
// text). The page and replies use that record; a link for the unedited record uses the static record, as before.
// Before migration 280 the table is missing and only static records resolve.

function parseSnapshot(slug, rev, text) {
  try {
    if (digest(text) !== rev) return null;
    const z = JSON.parse(text);
    return z?.slug === slug && z?.business?.name === bySlug.get(slug)?.business.name ? z : null;
  } catch { return null; }
}

async function snapshotRecord(slug, rev) {
  const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('snapshot')
    .eq('slug', slug).eq('revision', rev).not('accepted_at', 'is', null).limit(1);
  if (error) { console.error('[selected] mail snapshot not loaded:', error.message); return null; }
  return data?.[0]?.snapshot ? parseSnapshot(slug, rev, data[0].snapshot) : null;
}

/** The invitation record a link was issued for: the static record, or the Mailbeheer snapshot sent with it (else null). */
export async function recordForLink(link) {
  const base = link && bySlug.get(link.slug);
  if (!base) return null;
  if (revision(base) === link.revision) return base;
  return snapshotRecord(link.slug, link.revision);
}

/** Sent snapshot revisions per business, newest first: Map slug -> [{ revision, accepted_at }]. */
async function sentRevisions() {
  const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('slug, revision, accepted_at')
    .not('accepted_at', 'is', null).order('accepted_at', { ascending: false });
  if (error) return new Map();
  const map = new Map();
  for (const r of data || []) { if (!map.has(r.slug)) map.set(r.slug, []); map.get(r.slug).push(r); }
  return map;
}

/** A saved Mailbeheer draft as the record it would send (for the staff page preview), or null. */
async function mailDraftRecord(slug, version) {
  const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('values').eq('slug', slug).eq('version', version).maybeSingle();
  if (error || !data) return null;
  try {
    const spec = defaultMailValues(slug);
    const values = Object.fromEntries(Object.keys(spec).map((k) => [k, typeof data.values?.[k] === 'string' ? data.values[k] : spec[k]]));
    return materializeMail(slug, values);
  } catch { return null; }
}

async function resolveLink(tokenHash) {
  const { data, error } = await supabaseAdmin.rpc('lg_selected_resolve', { p_token_hash: tokenHash });
  if (error) throw error;
  return data || null;
}

async function badLinkLocked(ip) {
  try { return (await checkRateLimit(`selected:bad_link:ip:${ip || 'unknown'}`)).locked; } catch { return false; }
}
async function noteBadLink(ip) {
  try { await recordFailure(`selected:bad_link:ip:${ip || 'unknown'}`, BAD_LINK_OPTS); } catch { /* fail open */ }
}

/** GET /selected/:token. Returns { status, html }. */
export async function pageForToken(token, { ip } = {}) {
  if (!TOKEN_RE.test(String(token || ''))) return { status: 410, html: unavailablePage() };
  if (await badLinkLocked(ip)) return { status: 429, html: unavailablePage(true) };
  const tokenHash = digest(token);
  let link;
  try { link = await resolveLink(tokenHash); } catch { return { status: 503, html: unavailablePage(true) }; }
  let record;
  try { record = await recordForLink(link); } catch { return { status: 503, html: unavailablePage(true) }; }
  if (!record) {
    await noteBadLink(ip);
    return { status: 410, html: unavailablePage() };
  }
  const [offer, texts] = await Promise.all([offerForLink(tokenHash, link.revision), getSelectedPageTexts()]);
  return { status: 200, html: renderPage(record, { direct: true, draftId: draftIdFor(tokenHash, link.revision), offer, texts: textsForInvitation(texts, record.invitation) }) };
}

/**
 * POST /selected/:token. Returns { status, body }: 201 saved, 200 same request replayed, 409 conflicting retry, 410 link unavailable,
 * 422 invalid input, 400 bad request, 429 too many, 503 not confirmed (the page keeps the draft and offers a retry).
 */
export async function submitForToken(token, { requestId, body, ip } = {}) {
  const gone = { status: 410, body: { message: 'Deze uitnodiging is niet meer beschikbaar.' } };
  if (!TOKEN_RE.test(String(token || ''))) return gone;
  if (!REQUEST_ID_RE.test(String(requestId || ''))) return { status: 400, body: { message: 'Ongeldige aanvraagcode.' } };
  if (await badLinkLocked(ip)) return { status: 429, body: { message: 'Probeer het over een paar minuten opnieuw.' } };
  const tokenHash = digest(token);
  // Visit signal from the page once it is on screen (migration 282): { kind: 'visit' }, the tab's visit key as the request key.
  if (body?.kind === 'visit') {
    if (Object.keys(body).length !== 1) return { status: 400, body: { message: 'Ongeldig verzoek.' } };
    const outcome = await noteVisit(tokenHash, requestId);
    if (outcome === 'inactive') { await noteBadLink(ip); return gone; }
    return { status: 200, body: { ok: true } };
  }
  try {
    const link = await resolveLink(tokenHash);
    const record = await recordForLink(link);
    if (!record) { await noteBadLink(ip); return gone; }

    const isInterest = body?.kind === 'interest';
    let payload;
    if (isInterest) {
      if (Object.keys(body).length !== 2 || !Number.isSafeInteger(body.version) || body.version < 1) {
        return { status: 422, body: { message: 'Controleer het aanbod en probeer het opnieuw.' } };
      }
    } else {
      try { payload = validate(body, record); } catch (err) { return { status: 422, body: { message: err.message } }; }
    }

    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supabaseAdmin.from('lg_selected_responses').select('id', { count: 'exact', head: true })
      .eq('invitation_id', link.id).gte('created_at', since);
    if ((count ?? 0) >= MAX_REPLIES_PER_HOUR) return { status: 429, body: { message: 'Probeer het over een uur opnieuw of bel het Partnerteam.' } };

    if (isInterest) {
      const { data: result, error } = await supabaseAdmin.rpc('lg_selected_offer_interest', {
        p_token_hash: tokenHash, p_revision: link.revision, p_request_id: requestId, p_version: body.version,
      });
      if (error) throw error;
      if (result?.status === 'inactive') return gone;
      if (result?.status === 'conflict') return { status: 409, body: { message: 'Dit aanbod is niet meer actueel. Open de uitnodiging opnieuw.' } };
      if (result?.status === 'saved') return { status: 201, body: { saved: true } };
      if (result?.status === 'duplicate') return { status: 200, body: { saved: true } };
      throw new Error('unexpected_outcome');
    }

    const { data: result, error } = await supabaseAdmin.rpc('lg_selected_submit', {
      p_token_hash: tokenHash, p_revision: link.revision, p_request_id: requestId, p_payload: payload,
    });
    if (error) throw error;
    if (result?.status === 'inactive') return gone;
    if (result?.status === 'conflict') return { status: 409, body: { message: 'Dit verzoek is al met andere gegevens opgeslagen. Neem contact op met het Partnerteam.' } };
    if (result?.status === 'saved') return { status: 201, body: { saved: true } };
    if (result?.status === 'duplicate') return { status: 200, body: { saved: true } };
    throw new Error('unexpected_outcome');
  } catch (err) {
    console.error('[selected] submit not confirmed:', err.message);
    return { status: 503, body: { message: 'Nog geen bevestiging. Probeer het opnieuw.' } };
  }
}

// ─── Admin ─────────────────────────────────────────────────────────────────────

/** All 30 businesses with their current link state and reply counts (newest link first). */
export async function listInvitations({ access } = {}) {
  const { data: links, error } = await supabaseAdmin.from('lg_selected_invitations')
    .select('id, slug, revision, expires_at, revoked_at, is_test, issued_by, created_at').order('created_at', { ascending: false });
  if (error) throw error;
  const { data: replies, error: rErr } = await supabaseAdmin.from('lg_selected_responses').select('*');
  if (rErr) throw rErr;
  const offers = await loadOffers();
  const contacts = await listContacts({ access });
  const sent = await sentRevisions();
  const now = Date.now();
  const byInvitation = new Map();
  for (const r of replies || []) {
    const c = byInvitation.get(r.invitation_id) || { total: 0, new: 0, last: 0, pending: false };
    c.total += 1; if (r.status === 'new') c.new += 1;
    c.last = Math.max(c.last, Date.parse(r.created_at) || 0);
    if (!r.erased_at) c.pending = true;
    byInvitation.set(r.invitation_id, c);
  }
  return SELECTED_RECORDS.filter((z) => canSee(access, z.slug)).map((z) => {
    const own = (links || []).filter((l) => l.slug === z.slug);
    const current = own.find((l) => !l.revoked_at) || null;
    const known = new Set([revision(z), ...(sent.get(z.slug) || []).map((r) => r.revision)]);
    const state = !current ? 'none'
      : !known.has(current.revision) ? 'outdated'
        : Date.parse(current.expires_at) <= now ? 'expired' : 'active';
    const counts = own.reduce((a, l) => {
      const c = byInvitation.get(l.id);
      if (c) { a.total += c.total; a.new += c.new; a.last = Math.max(a.last, c.last); a.pending ||= c.pending; }
      return a;
    }, { total: 0, new: 0, last: 0, pending: false });
    const mine = contacts.filter((c) => c.slug === z.slug);
    const o = offers.get(z.slug);
    // Same rule as lg_selected_last_interaction (migration 279): contact with the business itself, not staff edits.
    const last = Math.max(counts.last, ...mine.map((c) => Date.parse(c.occurred_at) || 0),
      Date.parse(o?.talked_at) || 0, Date.parse(o?.requested_at) || 0);
    const holdsContacts = counts.pending || mine.some((c) => !c.erased_at);
    return {
      slug: z.slug,
      candidate_id: z.candidateId,
      name: z.business.name,
      category: z.business.category,
      area: z.business.area,
      campaign: z.campaign?.name ?? null,
      gifts: z.proposals.map((p) => p.gift.name),
      link: current ? { id: current.id, state, expires_at: current.expires_at, is_test: current.is_test, issued_by: current.issued_by, created_at: current.created_at } : null,
      replies: { total: counts.total, new: counts.new },
      contacts: mine.length,
      last_interaction_at: last > 0 ? new Date(last).toISOString() : null,
      // Contact details are erased on the first daily run after this moment (null: nothing personal stored).
      erase_after: holdsContacts && last > 0 ? new Date(last + RETENTION_DAYS * 86400_000).toISOString() : null,
      offer: offerRow(offers.get(z.slug), current && state === 'active' ? current.id : null),
    };
  });
}

// Offers are read separately so the list keeps working before migration 278 is applied (offer: null).
async function loadOffers() {
  const { data, error } = await supabaseAdmin.from('lg_selected_offers')
    .select('slug, months, version, talked_at, talked_by, published_for, published_at, requested_at, updated_at');
  if (error) { console.error('[selected] offers not loaded:', error.message); return new Map(); }
  return new Map((data || []).map((o) => [o.slug, o]));
}

function offerRow(o, activeLinkId) {
  if (!o) return null;
  return {
    months: o.months,
    level: levelFor(o.months),
    first_year_cents: offerFirstYearCents(o.months),
    annual_cents: OFFER_ANNUAL_CENTS,
    version: o.version,
    talked_at: o.talked_at,
    talked_by: o.talked_by,
    visible: !!o.published_for && o.published_for === activeLinkId,
    published_at: o.published_for ? o.published_at : null,
    requested_at: o.requested_at,
    updated_at: o.updated_at,
  };
}

const OFFER_ERRORS = {
  stale: [409, 'offer_changed'],
  invalid: [400, 'invalid_offer_action'],
  unknown: [404, 'unknown_business'],
  already_talked: [409, 'already_talked'],
  not_talked: [409, 'conversation_required'],
  already_visible: [409, 'already_visible'],
  not_visible: [409, 'already_hidden'],
  no_link: [409, 'active_link_required'],
};

/**
 * Staff offer steps: edit (months 3/6/9/12; hides a visible offer), talk (record the completed conversation, once), publish (show
 * the offer on the current active link; needs the conversation), hide. `version` must be the version the staff member saw.
 */
export async function changeOffer({ slug, op, version, months, admin, access }) {
  const record = bySlug.get(slug);
  if (!record) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  if (!['edit', 'talk', 'publish', 'hide'].includes(op) || !Number.isSafeInteger(version) || version < 1
    || (op === 'edit' ? !levelFor(months) : months != null)) return { ok: false, status: 400, error: 'invalid_offer_action' };
  const actor = admin?.email || admin?.id;
  if (!actor) return { ok: false, status: 403, error: 'staff_required' };
  let linkId = null;
  if (op === 'publish') {
    const { data: link, error } = await supabaseAdmin.from('lg_selected_invitations')
      .select('id, revision, expires_at').eq('slug', slug).is('revoked_at', null).maybeSingle();
    if (error) throw error;
    if (!link || !(await recordForLink({ slug, revision: link.revision })) || Date.parse(link.expires_at) <= Date.now()) {
      return { ok: false, status: 409, error: 'active_link_required' };
    }
    linkId = link.id;
  }
  const { data, error } = await supabaseAdmin.rpc('lg_selected_offer_change', {
    p_slug: slug, p_op: op, p_version: version, p_months: op === 'edit' ? months : null, p_actor: String(actor).slice(0, 160), p_link_id: linkId,
  });
  if (error) throw error;
  if (data?.status !== 'ok') {
    const [status, code] = OFFER_ERRORS[data?.status] || [500, 'offer_not_saved'];
    return { ok: false, status, error: code };
  }
  const row = (await listInvitations({ access })).find((z) => z.slug === slug);
  return { ok: true, offer: row?.offer ?? null };
}

/** The last staff steps for one business's offer (newest first). */
export async function offerHistory(slug, { access } = {}) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const { data, error } = await supabaseAdmin.from('lg_selected_offer_history')
    .select('version, operation, months, actor, at').eq('slug', slug).order('version', { ascending: false }).limit(30);
  if (error) throw error;
  return { ok: true, history: (data || []).map((h) => ({ ...h, level: levelFor(h.months) })) };
}

/**
 * Issue (or replace) the link for one business. The full link is returned once and never stored; issuing again revokes the
 * previous link. `replace` must be true when a usable link already exists, so a link that was already sent is never retired by a
 * stray click.
 */
export async function issueInvitation({ slug, days = SELECTED_DEFAULT_DAYS, isTest = false, replace = false, admin, access }) {
  const record = bySlug.get(slug);
  if (!record) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const d = Number(days);
  if (!Number.isInteger(d) || d < 1 || d > SELECTED_MAX_DAYS) return { ok: false, status: 400, error: 'invalid_days' };
  const { data: current, error: cErr } = await supabaseAdmin.from('lg_selected_invitations')
    .select('id').eq('slug', slug).is('revoked_at', null).maybeSingle();
  if (cErr) throw cErr;
  if (current && replace !== true) return { ok: false, status: 409, error: 'replace_confirmation_required' };

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + d * 86400_000).toISOString();
  const { data: id, error } = await supabaseAdmin.rpc('lg_selected_issue', {
    p_token_hash: digest(token), p_slug: slug, p_revision: revision(record), p_expires_at: expiresAt,
    p_is_test: isTest === true, p_issued_by: admin?.email ?? null,
  });
  if (error) throw error;
  return { ok: true, id, url: linkFor(token), expires_at: expiresAt, is_test: isTest === true, replaced: !!current };
}

export async function revokeInvitation({ id, admin, access }) {
  if (access && !access.all) {
    const { data: link, error: lErr } = await supabaseAdmin.from('lg_selected_invitations').select('slug').eq('id', id).maybeSingle();
    if (lErr) throw lErr;
    if (!link) return { ok: false, status: 404, error: 'not_active' };
    if (!canSee(access, link.slug)) return ACCESS_ERROR;
  }
  const { data, error } = await supabaseAdmin.from('lg_selected_invitations')
    .update({ revoked_at: new Date().toISOString(), revoked_by: admin?.email ?? null })
    .eq('id', id).is('revoked_at', null).select('id');
  if (error) throw error;
  return data?.length ? { ok: true } : { ok: false, status: 404, error: 'not_active' };
}

/**
 * Staff preview: the same page with submission off; no link is issued or rotated. With `offer`, the owner's offer page with the
 * saved level (released or not), the interest button disabled.
 */
export async function previewHtml(slug, { offer = false, mailVersion = null } = {}) {
  const record = mailVersion ? await mailDraftRecord(slug, mailVersion) : bySlug.get(slug);
  if (!record) return null;
  let terms = null;
  if (offer) {
    const { data, error } = await supabaseAdmin.from('lg_selected_offers').select('months, version').eq('slug', slug).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    terms = publicTerms({ months: data.months, firstYearCents: offerFirstYearCents(data.months), annualCents: OFFER_ANNUAL_CENTS, version: data.version, requested: false });
  }
  const texts = textsForInvitation(await getSelectedPageTexts(), record.invitation);
  return renderPage(record, { direct: true, preview: true, draftId: `preview-${slug}`, offer: terms, texts });
}

// Admin opens the preview on the app address (the Admin site's own security rules would block the page's files), through a signed
// link that names one business and expires after PREVIEW_MINUTES. It can only show the preview, never submit.
const PREVIEW_MINUTES = 15;
const previewSecret = () => `selected-preview:${process.env.JWT_SECRET || ''}`;
const sign = (body) => createHmac('sha256', previewSecret()).update(body).digest('base64url');

export function previewLinkFor(slug, { offer = false, mailVersion = null } = {}) {
  if (!bySlug.has(slug) || !process.env.JWT_SECRET) return null;
  const claim = { s: slug, e: Date.now() + PREVIEW_MINUTES * 60_000, ...(offer ? { o: 1 } : {}),
    ...(Number.isSafeInteger(mailVersion) && mailVersion > 0 ? { m: mailVersion } : {}) };
  const body = Buffer.from(JSON.stringify(claim)).toString('base64url');
  return `${selectedOrigin()}/selected/preview/${body}.${sign(body)}${offer ? '#aanbod' : ''}`;
}

export async function previewForSignedLink(sig) {
  const [body, mac] = String(sig || '').split('.');
  if (!body || !mac || !process.env.JWT_SECRET) return null;
  const want = Buffer.from(sign(body)); const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let claim;
  try { claim = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof claim?.s !== 'string' || !(claim.e > Date.now())) return null;
  return previewHtml(claim.s, { offer: claim.o === 1, mailVersion: Number.isSafeInteger(claim.m) ? claim.m : null });
}

export async function listReplies({ slug, access } = {}) {
  let q = supabaseAdmin.from('lg_selected_responses')
    .select('*, invitation:lg_selected_invitations!inner(id, slug, is_test, revision)')
    .order('created_at', { ascending: false }).limit(500);
  if (slug) q = q.eq('invitation.slug', slug);
  const { data, error } = await q;
  if (error) throw error;
  const sent = await sentRevisions();
  const records = new Map();
  const rows = (data || []).filter((r) => canSee(access, r.invitation.slug));
  for (const r of rows) {
    const key = `${r.invitation.slug}/${r.revision}`;
    if (!records.has(key)) records.set(key, await recordForLink({ slug: r.invitation.slug, revision: r.revision }) || bySlug.get(r.invitation.slug) || null);
  }
  return rows.map((r) => {
    const record = records.get(`${r.invitation.slug}/${r.revision}`);
    const base = bySlug.get(r.invitation.slug);
    // The reply answered the newest text: the newest sent Mailbeheer version, else the static record.
    const latest = sent.get(r.invitation.slug)?.[0]?.revision ?? (base ? revision(base) : null);
    return {
      id: r.id,
      slug: r.invitation.slug,
      name: base?.business.name ?? r.invitation.slug,
      is_test: r.invitation.is_test,
      current_revision: !!latest && latest === r.revision,
      proposals: record ? Object.fromEntries(record.proposals.map((p) => [p.key, { tag: p.story.tag, title: p.story.title, gift: p.gift.name }])) : {},
      payload: r.payload,
      erased_at: r.erased_at ?? null,
      status: r.status,
      staff_note: r.staff_note,
      updated_by: r.updated_by,
      updated_at: r.updated_at,
      created_at: r.created_at,
    };
  });
}

export async function updateReply({ id, status, staffNote, admin, access }) {
  if (access && !access.all) {
    const { data: row, error: rErr } = await supabaseAdmin.from('lg_selected_responses')
      .select('id, invitation:lg_selected_invitations!inner(slug)').eq('id', id).maybeSingle();
    if (rErr) throw rErr;
    if (!row) return { ok: false, status: 404, error: 'not_found' };
    if (!canSee(access, row.invitation.slug)) return ACCESS_ERROR;
  }
  const patch = { updated_by: admin?.email ?? null, updated_at: new Date().toISOString() };
  if (status !== undefined) {
    if (!['new', 'contacted', 'closed'].includes(status)) return { ok: false, status: 400, error: 'invalid_status' };
    patch.status = status;
  }
  if (staffNote !== undefined) {
    if (staffNote !== null && (typeof staffNote !== 'string' || staffNote.length > 2000)) return { ok: false, status: 400, error: 'invalid_note' };
    patch.staff_note = staffNote?.trim() || null;
  }
  const { data, error } = await supabaseAdmin.from('lg_selected_responses').update(patch).eq('id', id).select('id, status, staff_note, updated_by, updated_at');
  if (error) throw error;
  return data?.length ? { ok: true, reply: data[0] } : { ok: false, status: 404, error: 'not_found' };
}

/** Deletes test links and everything stored under them (replies and notifications cascade). */
export async function deleteTestData({ access } = {}) {
  if (access && !access.all) return { ok: false, status: 403, error: 'manager_required' };
  const { data, error } = await supabaseAdmin.from('lg_selected_invitations').delete().eq('is_test', true).select('id');
  if (error) throw error;
  const { data: contacts, error: cErr } = await supabaseAdmin.from('lg_selected_contacts').delete().eq('is_test', true).select('id');
  if (cErr) console.error('[selected] test contacts not deleted:', cErr.message);
  return { deleted_links: data?.length ?? 0, deleted_contacts: contacts?.length ?? 0 };
}

// ─── Staff access (client 29 Dec 2026, migration 279) ──────────────────────────
// selected_access 'all' (default) sees all 30 businesses and manages the team; 'assigned' sees only its assigned businesses.
// Before migration 279 the column is missing and every account keeps full access, as before.

const ACCESS_ERROR = { ok: false, status: 403, error: 'not_assigned' };

export async function selectedAccess(admin) {
  const id = admin?.sub || admin?.id;
  if (!id) return { all: false, slugs: new Set() };
  const { data, error } = await supabaseAdmin.from('admin_users').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return { all: false, slugs: new Set() };
  if ((data.selected_access ?? 'all') !== 'assigned') return { all: true, slugs: null };
  const { data: rows, error: aErr } = await supabaseAdmin.from('lg_selected_assignments').select('slug').eq('admin_id', id);
  if (aErr) { console.error('[selected] assignments not loaded:', aErr.message); return { all: false, slugs: new Set() }; }
  return { all: false, slugs: new Set((rows || []).map((r) => r.slug)) };
}

export const canSee = (access, slug) => !access || access.all || !!access.slugs?.has(slug);

/** The Admin team with each account's Selected access and assigned businesses (managers only). */
export async function listTeam({ access }) {
  if (!access?.all) return { ok: false, status: 403, error: 'manager_required' };
  const { data: users, error } = await supabaseAdmin.from('admin_users').select('*').order('email');
  if (error) throw error;
  if (users?.length && !('selected_access' in users[0])) return { ok: false, status: 409, error: 'migration_279_missing' };
  const { data: rows, error: aErr } = await supabaseAdmin.from('lg_selected_assignments').select('slug, admin_id');
  if (aErr) throw aErr;
  return {
    ok: true,
    team: (users || []).filter((u) => !u.disabled_at).map((u) => ({
      id: u.id,
      email: u.email,
      access: u.selected_access ?? 'all',
      slugs: (rows || []).filter((r) => r.admin_id === u.id).map((r) => r.slug).filter((sl) => bySlug.has(sl)),
    })),
  };
}

/** Sets one account's access and assigned businesses (managers only; a manager cannot restrict their own account). */
export async function setTeamMember({ adminId, level, slugs, access, admin }) {
  if (!access?.all) return { ok: false, status: 403, error: 'manager_required' };
  if (!/^[0-9a-f-]{36}$/i.test(String(adminId || '')) || !['all', 'assigned'].includes(level) || !Array.isArray(slugs) || slugs.length > SELECTED_RECORDS.length
    || slugs.some((sl) => typeof sl !== 'string' || !bySlug.has(sl))) return { ok: false, status: 400, error: 'invalid_team_change' };
  if (adminId === (admin?.sub || admin?.id) && level !== 'all') return { ok: false, status: 409, error: 'cannot_restrict_self' };
  const { data: user, error } = await supabaseAdmin.from('admin_users').update({ selected_access: level }).eq('id', adminId).select('id');
  if (error) throw error;
  if (!user?.length) return { ok: false, status: 404, error: 'unknown_account' };
  const wanted = [...new Set(slugs)];
  const { error: dErr } = await supabaseAdmin.from('lg_selected_assignments').delete().eq('admin_id', adminId);
  if (dErr) throw dErr;
  if (wanted.length) {
    const { error: iErr } = await supabaseAdmin.from('lg_selected_assignments')
      .insert(wanted.map((slug) => ({ slug, admin_id: adminId, assigned_by: admin?.email ?? null })));
    if (iErr) throw iErr;
  }
  return { ok: true, member: { id: adminId, access: level, slugs: wanted } };
}

// ─── Replies recorded by staff + retention (client 29 Dec 2026) ───────────────

export const CONTACT_CHANNELS = ['phone', 'email', 'visit', 'other'];
export const CONTACT_OUTCOMES = ['interested', 'callback', 'more_info', 'not_now', 'declined', 'other'];
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;

function cleanText(value, max, { multiline = false } = {}) {
  if (value == null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string' || CTRL.test(value)) return { ok: false };
  const v = multiline ? value.replace(/\r\n?/g, '\n').trim() : value.replace(/\s+/g, ' ').trim();
  if (v.length > max) return { ok: false };
  return { ok: true, value: v || null };
}

/** Staff record a reply themselves (phone call, email, visit). `occurredAt` may not be in the future. */
export async function recordContact({ slug, body, access, admin }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const b = body ?? {};
  if (!CONTACT_CHANNELS.includes(b.channel) || !CONTACT_OUTCOMES.includes(b.outcome)) return { ok: false, status: 400, error: 'invalid_contact' };
  const name = cleanText(b.contact_name, 80);
  const phone = cleanText(b.contact_phone, 30);
  const email = cleanText(b.contact_email, 254);
  const note = cleanText(b.note, 2000, { multiline: true });
  if (![name, phone, email, note].every((x) => x.ok)) return { ok: false, status: 400, error: 'invalid_contact' };
  if (phone.value && !/^\+?[\d ().-]{6,30}$/.test(phone.value)) return { ok: false, status: 400, error: 'invalid_phone' };
  if (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) return { ok: false, status: 400, error: 'invalid_email' };
  const at = b.occurred_at ? Date.parse(b.occurred_at) : Date.now();
  if (!Number.isFinite(at) || at > Date.now() + 5 * 60_000 || at < Date.now() - 365 * 86400_000) return { ok: false, status: 400, error: 'invalid_date' };
  const actor = admin?.email || admin?.sub || admin?.id;
  if (!actor) return { ok: false, status: 403, error: 'staff_required' };
  const { data, error } = await supabaseAdmin.from('lg_selected_contacts').insert({
    slug, channel: b.channel, outcome: b.outcome, contact_name: name.value, contact_phone: phone.value, contact_email: email.value,
    note: note.value, occurred_at: new Date(at).toISOString(), is_test: b.is_test === true, recorded_by: String(actor).slice(0, 160),
  }).select('*');
  if (error) throw error;
  return { ok: true, contact: contactRow(data[0]) };
}

function contactRow(c) {
  const record = bySlug.get(c.slug);
  return {
    id: c.id, slug: c.slug, name: record?.business.name ?? c.slug, channel: c.channel, outcome: c.outcome,
    contact_name: c.contact_name, contact_phone: c.contact_phone, contact_email: c.contact_email, note: c.note,
    occurred_at: c.occurred_at, is_test: c.is_test, recorded_by: c.recorded_by, erased_at: c.erased_at, created_at: c.created_at,
  };
}

export async function listContacts({ slug, access } = {}) {
  let q = supabaseAdmin.from('lg_selected_contacts').select('*').order('occurred_at', { ascending: false }).limit(500);
  if (slug) q = q.eq('slug', slug);
  const { data, error } = await q;
  if (error) { console.error('[selected] contacts not loaded:', error.message); return []; }
  return (data || []).filter((c) => canSee(access, c.slug)).map(contactRow);
}

/** Erase one business's contact details now ("or sooner"). */
export async function eraseContactsFor({ slug, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const { data, error } = await supabaseAdmin.rpc('lg_selected_erase_contacts', { p_slug: slug, p_days: null });
  if (error) throw error;
  return { ok: true, erased: { replies: data?.replies ?? 0, contacts: data?.contacts ?? 0 } };
}

/** Daily: erase the contact details of every business without a meaningful interaction for RETENTION_DAYS. */
export async function eraseInactiveContacts({ days = RETENTION_DAYS } = {}) {
  const { data, error } = await supabaseAdmin.rpc('lg_selected_erase_contacts', { p_slug: null, p_days: days });
  if (error) throw error;
  return data;
}

// ─── Partnerteam notification worker ──────────────────────────────────────────

const RETRY_MINUTES = [2, 10, 30, 120, 360];

/** Sends due notifications (cron). Each send uses the reply id as the provider idempotency key, so a retry never mails twice. */
export async function deliverSelectedNotifications({ limit = 20 } = {}) {
  const { data: claimed, error } = await supabaseAdmin.rpc('lg_selected_claim_outbox', { p_limit: limit, p_lease_seconds: 120 });
  if (error) throw error;
  let sent = 0; let failed = 0;
  for (const row of claimed || []) {
    try {
      const { data: reply, error: rErr } = await supabaseAdmin.from('lg_selected_responses')
        .select('id, payload, invitation:lg_selected_invitations!inner(slug, is_test)').eq('id', row.response_id).maybeSingle();
      if (rErr) throw rErr;
      if (!reply) throw new Error('reply_missing');
      const record = bySlug.get(reply.invitation.slug);
      await sendLgSelectedReplyEmail({
        to: reply.invitation.is_test
          ? (process.env.SELECTED_TEST_NOTIFY_EMAIL || TEST_NOTIFY_EMAIL)
          : (process.env.SELECTED_NOTIFY_EMAIL || PARTNERTEAM_EMAIL),
        businessName: record?.business.name ?? reply.invitation.slug,
        kind: reply.payload?.kind,
        ideas: Array.isArray(reply.payload?.ideas) ? reply.payload.ideas.length : 0,
        offerMonths: reply.payload?.kind === 'interest' ? reply.payload?.offer?.months ?? null : null,
        isTest: reply.invitation.is_test,
        adminUrl: `${adminOrigin()}/lg-admin/selected?reply=${reply.id}`,
        idempotencyKey: `selected-reply-${reply.id}`,
      });
      await supabaseAdmin.from('lg_selected_outbox').update({ sent_at: new Date().toISOString(), lease_until: null, last_error: null }).eq('response_id', row.response_id);
      sent += 1;
    } catch (err) {
      failed += 1;
      const wait = RETRY_MINUTES[Math.min(row.attempts - 1, RETRY_MINUTES.length - 1)];
      await supabaseAdmin.from('lg_selected_outbox').update({
        lease_until: null, last_error: String(err.message).slice(0, 300), available_at: new Date(Date.now() + wait * 60_000).toISOString(),
      }).eq('response_id', row.response_id);
      if (row.attempts >= 5) console.error(`[selected] notification for reply ${row.response_id} failed ${row.attempts} times:`, err.message);
    }
  }
  return { claimed: claimed?.length ?? 0, sent, failed };
}
