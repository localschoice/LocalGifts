/**
 * services/lg.selected.mail.service.js
 *
 * LocalGifts Selected · Haarlem 30 · Mailbeheer (client package, 30 Dec 2026, migration 280). Per business staff edit the email,
 * both gifts with their stories and the page texts (lib/selected/mailFields.js), preview the email and the page, and send the
 * personal invitation from Admin.
 *
 * Sending: the saved version is claimed once (a double click never sends twice), the record exactly as sent is stored as the
 * snapshot, the email goes out through Resend with an idempotency key, and only after Resend accepted it is the personal link
 * issued (lg_selected_issue, which retires the previous link). A refused email changes nothing for the business. Without a clear
 * answer the send is 'unknown': a manager checks the Resend log and records "sent" (the link is then activated) or "not sent".
 */
import { randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { bySlug, digest, renderPage } from '../lib/selected/render.js';
import { MAIL_FIELDS, MailFieldError, defaultMailValues, normalizeMailValues, materializeMail } from '../lib/selected/mailFields.js';
import { invitationEmail, invitationPreviewHtml } from '../lib/selected/invitationEmail.js';
import { sendSelectedInvitationEmail } from '../lib/email.js';
import { getSiteContact } from './siteContent.service.js';
import { sealToken } from '../lib/selected/tokenVault.js';
import { envelopeArtFor } from '../lib/selected/envelopeArt.js';
import { canSee, linkFor, previewLinkFor, SELECTED_DEFAULT_DAYS, SELECTED_MAX_DAYS } from './lg.selected.service.js';

const ACCESS_ERROR = { ok: false, status: 403, error: 'not_assigned' };
// A claim without an answer after this long is shown as 'unknown' (the request itself has a much shorter timeout).
export const STALE_SENDING_MS = 90_000;
const HISTORY_LIMIT = 20;

const fieldError = (err) => (err instanceof MailFieldError ? { ok: false, status: 422, error: 'invalid_fields', message: err.message } : null);
const actorOf = (admin) => String(admin?.email || admin?.sub || admin?.id || '').slice(0, 160) || null;

/** Field list for the editor: key, Dutch label, max length and group (mail / gift1 / gift2 / page). */
export const MAIL_FIELD_SPEC = MAIL_FIELDS.map(([key, label, max]) => ({
  key, label, max,
  group: key.startsWith('proposals.0.') ? 'gift1' : key.startsWith('proposals.1.') ? 'gift2'
    : ['invitation.subtitle', 'invitation.context', 'invitation.ask', 'invitation.when', 'invitation.noteExample'].includes(key) ? 'page' : 'mail',
}));

/** Stored values on the current field set (fields added later start from the business's defaults). */
function withDefaults(slug, stored) {
  const spec = defaultMailValues(slug);
  return Object.fromEntries(Object.keys(spec).map((k) => [k, typeof stored?.[k] === 'string' ? stored[k] : spec[k]]));
}

function shownStatus(row) {
  if (row.status === 'sending' && Date.now() - Date.parse(row.claimed_at) > STALE_SENDING_MS) return 'unknown';
  return row.status;
}

function historyRow(row) {
  return {
    version: row.version,
    status: shownStatus(row),
    recipient: row.recipient,
    is_test: row.is_test,
    sent_by: row.sent_by,
    claimed_at: row.claimed_at,
    accepted_at: row.accepted_at,
    finished_at: row.finished_at,
    expires_at: row.expires_at,
    error: row.error,
    subject: row.values?.subject ?? null,
    gifts: [row.values?.['proposals.0.gift.name'], row.values?.['proposals.1.gift.name']].filter(Boolean),
  };
}

async function latestRow(slug) {
  const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('*').eq('slug', slug)
    .order('version', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

async function activeLink(slug) {
  const { data, error } = await supabaseAdmin.from('lg_selected_invitations')
    .select('id, revision, expires_at, is_test, created_at').eq('slug', slug).is('revoked_at', null).maybeSingle();
  if (error) throw error;
  return data && Date.parse(data.expires_at) > Date.now() ? data : null;
}

/** The editor state for one business: current values, version, status, field list and send history. */
export async function loadMail(slug, { access } = {}) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('*').eq('slug', slug)
    .order('version', { ascending: false }).limit(HISTORY_LIMIT + 1);
  if (error) throw error;
  const rows = data || [];
  const current = rows[0] ?? null;
  const status = current ? shownStatus(current) : 'new';
  const link = await activeLink(slug);
  return {
    ok: true,
    mail: {
      slug,
      name: bySlug.get(slug).business.name,
      version: current?.version ?? 0,
      status,
      // A new version can be saved unless a send is on its way or waiting for a check.
      editable: !['sending', 'unknown'].includes(status),
      values: withDefaults(slug, current?.values),
      defaults: defaultMailValues(slug),
      saved_by: current?.saved_by ?? null,
      saved_at: current?.saved_at ?? null,
      fields: MAIL_FIELD_SPEC,
      has_print_proof: Object.hasOwn(defaultMailValues(slug), 'printProof'),
      // An added business starts with another business's texts (services/lg.selected.businesses.service.js).
      copied_from: bySlug.get(slug).copiedFrom?.name ?? null,
      active_link: link ? { expires_at: link.expires_at, is_test: link.is_test, created_at: link.created_at } : null,
      history: rows.filter((r) => r.status !== 'draft').slice(0, HISTORY_LIMIT).map(historyRow),
      default_days: SELECTED_DEFAULT_DAYS,
    },
  };
}

const SAVE_ERRORS = { stale: [409, 'mail_changed'], busy: [409, 'mail_busy'] };

/** Save a draft. `version` is the version the staff member opened (0 when nothing was saved yet). */
export async function saveMail({ slug, version, values, admin, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  if (!Number.isSafeInteger(version) || version < 0) return { ok: false, status: 400, error: 'invalid_version' };
  let clean;
  try { clean = normalizeMailValues(slug, values); } catch (err) { const e = fieldError(err); if (e) return e; throw err; }
  const { data, error } = await supabaseAdmin.rpc('lg_selected_mail_save', { p_slug: slug, p_version: version, p_values: clean, p_actor: actorOf(admin) });
  if (error) throw error;
  if (data?.status !== 'ok') {
    const [status, code] = SAVE_ERRORS[data?.status] || [500, 'mail_not_saved'];
    return { ok: false, status, error: code };
  }
  return loadMail(slug, { access });
}

/** Email preview of the values on screen (saved or not): data-URL images, links disabled. */
export async function previewMail({ slug, values, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  try {
    const record = materializeMail(slug, values);
    renderPage(record); // the page must render with these texts too
    return { ok: true, preview: invitationPreviewHtml(record, { contact: await getSiteContact(), envelope: await envelopeArtFor(record) }) };
  } catch (err) { const e = fieldError(err); if (e) return e; throw err; }
}

/** A signed 15-minute link to the page as it would look with the saved version (ideas / reply sections via #ideeen / #bellen). */
export async function pagePreviewLink({ slug, version, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  if (!Number.isSafeInteger(version) || version < 0) return { ok: false, status: 400, error: 'invalid_version' };
  if (version > 0) {
    const { data, error } = await supabaseAdmin.from('lg_selected_mail').select('version').eq('slug', slug).eq('version', version).maybeSingle();
    if (error) throw error;
    if (!data) return { ok: false, status: 404, error: 'unknown_version' };
  }
  const url = previewLinkFor(slug, { mailVersion: version > 0 ? version : null });
  return url ? { ok: true, url } : { ok: false, status: 503, error: 'preview_unavailable' };
}

/**
 * Follow-up emails repeat this link (migration 281): keep the token encrypted on the claimed row. Never blocks the invitation
 * itself: without the column (281 not applied yet) or a key, the link works as before and only follow-ups are unavailable.
 */
async function keepToken(claim, token) {
  try {
    const sealed = sealToken(token, claim.slug);
    if (!sealed) return;
    const { error } = await supabaseAdmin.from('lg_selected_mail').update({ token_enc: sealed })
      .eq('slug', claim.slug).eq('version', claim.version).eq('reference', claim.reference);
    if (error) throw error;
  } catch (err) {
    console.error('[selected] link token not kept for follow-ups:', err?.message ?? err);
  }
}

async function finish(row, status, { providerId = null, error = null } = {}) {
  const { data, error: err } = await supabaseAdmin.rpc('lg_selected_mail_finish', {
    p_slug: row.slug, p_version: row.version, p_reference: row.reference, p_status: status, p_provider_id: providerId, p_error: error,
  });
  if (err) throw err;
  return data?.status;
}

async function activate(row, actor) {
  const { error } = await supabaseAdmin.rpc('lg_selected_issue', {
    p_token_hash: row.token_hash, p_slug: row.slug, p_revision: row.revision, p_expires_at: row.expires_at,
    p_is_test: row.is_test === true, p_issued_by: actor,
  });
  if (error) throw error;
}

/**
 * Send the saved version. `version` must be the latest saved version (draft, or a failed send being retried). `replace` must be
 * true when the business already has an active link (sending retires it). `isTest` marks the new link as a test link (its replies
 * notify the test mailbox and are removed with the other test data).
 */
export async function sendMail({ slug, version, isTest = false, replace = false, days = SELECTED_DEFAULT_DAYS, admin, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  if (!Number.isSafeInteger(version) || version < 1) return { ok: false, status: 400, error: 'invalid_version' };
  const d = Number(days);
  if (!Number.isInteger(d) || d < 1 || d > SELECTED_MAX_DAYS) return { ok: false, status: 400, error: 'invalid_days' };
  const actor = actorOf(admin);
  if (!actor) return { ok: false, status: 403, error: 'staff_required' };

  const row = await latestRow(slug);
  if (!row || row.version !== version) return { ok: false, status: 409, error: 'mail_changed' };
  if (!['draft', 'failed'].includes(row.status)) return { ok: false, status: 409, error: 'mail_busy' };
  let values; let record;
  try {
    values = normalizeMailValues(slug, withDefaults(slug, row.values), { sending: true });
    record = materializeMail(slug, values);
    renderPage(record);
  } catch (err) { const e = fieldError(err); if (e) return e; throw err; }
  if (await activeLink(slug) && replace !== true) return { ok: false, status: 409, error: 'replace_confirmation_required' };

  const snapshot = JSON.stringify(record);
  const token = randomBytes(32).toString('base64url');
  const reference = `<selected-${randomBytes(12).toString('hex')}@selected.localgifts.nl>`;
  const claim = {
    slug, version, reference, recipient: values.to, is_test: isTest === true, token_hash: digest(token), revision: digest(snapshot),
    expires_at: new Date(Date.now() + d * 86400_000).toISOString(),
  };
  const { data: claimed, error: cErr } = await supabaseAdmin.rpc('lg_selected_mail_claim', {
    p_slug: slug, p_version: version, p_values: values, p_reference: reference, p_recipient: values.to, p_is_test: claim.is_test,
    p_token_hash: claim.token_hash, p_revision: claim.revision, p_snapshot: snapshot, p_expires_at: claim.expires_at, p_actor: actor,
  });
  if (cErr) throw cErr;
  if (claimed?.status !== 'ok') return { ok: false, status: 409, error: claimed?.status === 'stale' ? 'mail_changed' : 'mail_busy' };
  await keepToken(claim, token);

  // Never throws: falls back to the default contact details.
  const email = invitationEmail(record, { link: linkFor(token), contact: await getSiteContact(), envelope: await envelopeArtFor(record) });
  const result = await sendSelectedInvitationEmail({
    ...email, to: values.to, messageId: reference, idempotencyKey: `selected-mail/${reference.slice(10, 34)}`,
  });
  if (result.outcome === 'rejected') {
    await finish(claim, 'failed', { error: result.error });
    return { ok: false, status: 502, error: 'mail_rejected', message: result.error, mail: (await loadMail(slug, { access })).mail };
  }
  if (result.outcome !== 'accepted') {
    await finish(claim, 'unknown', { error: result.error });
    return { ok: true, outcome: 'unknown', mail: (await loadMail(slug, { access })).mail };
  }
  await finish(claim, 'accepted', { providerId: result.id });
  try {
    await activate(claim, actor);
  } catch (err) {
    console.error('[selected] link not activated after send:', err.message);
    await finish(claim, 'unknown', { error: 'Mail verstuurd, link nog niet actief.' });
    return { ok: true, outcome: 'unknown', mail: (await loadMail(slug, { access })).mail };
  }
  await finish(claim, 'sent', { providerId: result.id });
  return { ok: true, outcome: 'sent', mail: (await loadMail(slug, { access })).mail };
}

/**
 * Managers settle a send without a clear answer after checking the Resend log: 'sent' (the email arrived: the link is activated)
 * or 'not_sent' (it can be sent again). Only for the latest version in 'unknown' (or a claim that has hung).
 */
export async function reconcileMail({ slug, version, outcome, admin, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (access && !access.all) return { ok: false, status: 403, error: 'manager_required' };
  if (!['sent', 'not_sent'].includes(outcome) || !Number.isSafeInteger(version)) return { ok: false, status: 400, error: 'invalid_outcome' };
  const row = await latestRow(slug);
  if (!row || row.version !== version || shownStatus(row) !== 'unknown') return { ok: false, status: 409, error: 'mail_changed' };
  const actor = actorOf(admin);
  if (outcome === 'not_sent') {
    const r = await finish(row, 'failed', { error: `Niet verstuurd (gecontroleerd door ${actor}).` });
    if (r === 'already_accepted') return { ok: false, status: 409, error: 'already_accepted' };
    if (r !== 'ok') return { ok: false, status: 409, error: 'mail_changed' };
    return loadMail(slug, { access });
  }
  if (!row.accepted_at && await finish(row, 'accepted') !== 'ok') return { ok: false, status: 409, error: 'mail_changed' };
  const { data: issued, error } = await supabaseAdmin.from('lg_selected_invitations').select('id').eq('token_hash', row.token_hash).maybeSingle();
  if (error) throw error;
  if (!issued) await activate(row, actor);
  if (await finish(row, 'sent', { error: null }) !== 'ok') return { ok: false, status: 409, error: 'mail_changed' };
  return loadMail(slug, { access });
}

/** Latest Mailbeheer state per business for the Selected list (status, version, last send). */
export async function mailOverview({ access } = {}) {
  const { data, error } = await supabaseAdmin.from('lg_selected_mail')
    .select('slug, version, status, claimed_at, accepted_at, recipient, is_test').order('version', { ascending: false });
  if (error) return {};
  const out = {};
  for (const r of data || []) {
    if (!canSee(access, r.slug)) continue;
    const o = out[r.slug] || (out[r.slug] = { version: r.version, status: shownStatus(r), last_sent_at: null, last_recipient: null, last_is_test: null });
    if (r.accepted_at && !o.last_sent_at) Object.assign(o, { last_sent_at: r.accepted_at, last_recipient: r.recipient, last_is_test: r.is_test });
  }
  return out;
}
