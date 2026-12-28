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

export const SELECTED_DEFAULT_DAYS = 60;
export const SELECTED_MAX_DAYS = 180;
export const PARTNERTEAM_EMAIL = 'info@localgifts.nl';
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
  const record = link && bySlug.get(link.slug);
  if (!record || revision(record) !== link.revision) {
    await noteBadLink(ip);
    return { status: 410, html: unavailablePage() };
  }
  const offer = await offerForLink(tokenHash, link.revision);
  return { status: 200, html: renderPage(record, { direct: true, draftId: draftIdFor(tokenHash, link.revision), offer }) };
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
  try {
    const link = await resolveLink(tokenHash);
    const record = link && bySlug.get(link.slug);
    if (!record || revision(record) !== link.revision) { await noteBadLink(ip); return gone; }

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
export async function listInvitations() {
  const { data: links, error } = await supabaseAdmin.from('lg_selected_invitations')
    .select('id, slug, revision, expires_at, revoked_at, is_test, issued_by, created_at').order('created_at', { ascending: false });
  if (error) throw error;
  const { data: replies, error: rErr } = await supabaseAdmin.from('lg_selected_responses').select('invitation_id, status');
  if (rErr) throw rErr;
  const offers = await loadOffers();
  const now = Date.now();
  const byInvitation = new Map();
  for (const r of replies || []) {
    const c = byInvitation.get(r.invitation_id) || { total: 0, new: 0 };
    c.total += 1; if (r.status === 'new') c.new += 1;
    byInvitation.set(r.invitation_id, c);
  }
  return SELECTED_RECORDS.map((z) => {
    const own = (links || []).filter((l) => l.slug === z.slug);
    const current = own.find((l) => !l.revoked_at) || null;
    const rev = revision(z);
    const state = !current ? 'none'
      : current.revision !== rev ? 'outdated'
        : Date.parse(current.expires_at) <= now ? 'expired' : 'active';
    const counts = own.reduce((a, l) => { const c = byInvitation.get(l.id); if (c) { a.total += c.total; a.new += c.new; } return a; }, { total: 0, new: 0 });
    return {
      slug: z.slug,
      candidate_id: z.candidateId,
      name: z.business.name,
      category: z.business.category,
      area: z.business.area,
      campaign: z.campaign?.name ?? null,
      gifts: z.proposals.map((p) => p.gift.name),
      link: current ? { id: current.id, state, expires_at: current.expires_at, is_test: current.is_test, issued_by: current.issued_by, created_at: current.created_at } : null,
      replies: counts,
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
export async function changeOffer({ slug, op, version, months, admin }) {
  const record = bySlug.get(slug);
  if (!record) return { ok: false, status: 404, error: 'unknown_business' };
  if (!['edit', 'talk', 'publish', 'hide'].includes(op) || !Number.isSafeInteger(version) || version < 1
    || (op === 'edit' ? !levelFor(months) : months != null)) return { ok: false, status: 400, error: 'invalid_offer_action' };
  const actor = admin?.email || admin?.id;
  if (!actor) return { ok: false, status: 403, error: 'staff_required' };
  let linkId = null;
  if (op === 'publish') {
    const { data: link, error } = await supabaseAdmin.from('lg_selected_invitations')
      .select('id, revision, expires_at').eq('slug', slug).is('revoked_at', null).maybeSingle();
    if (error) throw error;
    if (!link || link.revision !== revision(record) || Date.parse(link.expires_at) <= Date.now()) {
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
  const row = (await listInvitations()).find((z) => z.slug === slug);
  return { ok: true, offer: row?.offer ?? null };
}

/** The last staff steps for one business's offer (newest first). */
export async function offerHistory(slug) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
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
export async function issueInvitation({ slug, days = SELECTED_DEFAULT_DAYS, isTest = false, replace = false, admin }) {
  const record = bySlug.get(slug);
  if (!record) return { ok: false, status: 404, error: 'unknown_business' };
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

export async function revokeInvitation({ id, admin }) {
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
export async function previewHtml(slug, { offer = false } = {}) {
  const record = bySlug.get(slug);
  if (!record) return null;
  let terms = null;
  if (offer) {
    const { data, error } = await supabaseAdmin.from('lg_selected_offers').select('months, version').eq('slug', slug).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    terms = publicTerms({ months: data.months, firstYearCents: offerFirstYearCents(data.months), annualCents: OFFER_ANNUAL_CENTS, version: data.version, requested: false });
  }
  return renderPage(record, { direct: true, preview: true, draftId: `preview-${slug}`, offer: terms });
}

// Admin opens the preview on the app address (the Admin site's own security rules would block the page's files), through a signed
// link that names one business and expires after PREVIEW_MINUTES. It can only show the preview, never submit.
const PREVIEW_MINUTES = 15;
const previewSecret = () => `selected-preview:${process.env.JWT_SECRET || ''}`;
const sign = (body) => createHmac('sha256', previewSecret()).update(body).digest('base64url');

export function previewLinkFor(slug, { offer = false } = {}) {
  if (!bySlug.has(slug) || !process.env.JWT_SECRET) return null;
  const claim = { s: slug, e: Date.now() + PREVIEW_MINUTES * 60_000, ...(offer ? { o: 1 } : {}) };
  const body = Buffer.from(JSON.stringify(claim)).toString('base64url');
  return `${selectedOrigin()}/selected/preview/${body}.${sign(body)}`;
}

export async function previewForSignedLink(sig) {
  const [body, mac] = String(sig || '').split('.');
  if (!body || !mac || !process.env.JWT_SECRET) return null;
  const want = Buffer.from(sign(body)); const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let claim;
  try { claim = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof claim?.s !== 'string' || !(claim.e > Date.now())) return null;
  return previewHtml(claim.s, { offer: claim.o === 1 });
}

export async function listReplies({ slug } = {}) {
  let q = supabaseAdmin.from('lg_selected_responses')
    .select('id, revision, payload, status, staff_note, updated_by, updated_at, created_at, invitation:lg_selected_invitations!inner(id, slug, is_test, revision)')
    .order('created_at', { ascending: false }).limit(500);
  if (slug) q = q.eq('invitation.slug', slug);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map((r) => {
    const record = bySlug.get(r.invitation.slug);
    return {
      id: r.id,
      slug: r.invitation.slug,
      name: record?.business.name ?? r.invitation.slug,
      is_test: r.invitation.is_test,
      current_revision: !!record && revision(record) === r.revision,
      proposals: record ? Object.fromEntries(record.proposals.map((p) => [p.key, { tag: p.story.tag, title: p.story.title, gift: p.gift.name }])) : {},
      payload: r.payload,
      status: r.status,
      staff_note: r.staff_note,
      updated_by: r.updated_by,
      updated_at: r.updated_at,
      created_at: r.created_at,
    };
  });
}

export async function updateReply({ id, status, staffNote, admin }) {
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
export async function deleteTestData() {
  const { data, error } = await supabaseAdmin.from('lg_selected_invitations').delete().eq('is_test', true).select('id');
  if (error) throw error;
  return { deleted_links: data?.length ?? 0 };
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
        to: process.env.SELECTED_NOTIFY_EMAIL || PARTNERTEAM_EMAIL,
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
