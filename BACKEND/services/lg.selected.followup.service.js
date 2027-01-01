/**
 * services/lg.selected.followup.service.js
 *
 * Selected · Haarlem 30 · follow-up emails with the same personal link (client, 1 Jan 2027; migration 281).
 *
 * A follow-up repeats the business's current link. That link must still be active and must have been sent by a Mailbeheer email
 * whose token was kept (encrypted) at the time; the email shows the invitation exactly as it was sent (the stored snapshot), with
 * its own subject and text. Nothing about the link changes: no new link, no new expiry, the business's choices stay as they are.
 *
 * Sending: one row per follow-up, inserted as 'sending' (one per business at a time, so a double click never sends twice), then
 * Resend with an idempotency key. Refused -> 'failed'. No clear answer -> 'unknown': a manager checks the Resend log and records
 * "sent" or "not sent".
 */
import { randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { bySlug, digest } from '../lib/selected/render.js';
import { validRecipient } from '../lib/selected/mailFields.js';
import { followUpEmail, followUpPreviewHtml } from '../lib/selected/invitationEmail.js';
import { openToken } from '../lib/selected/tokenVault.js';
import { sendSelectedInvitationEmail } from '../lib/email.js';
import { getSiteContact } from './siteContent.service.js';
import { canSee, linkFor } from './lg.selected.service.js';
import { STALE_SENDING_MS } from './lg.selected.mail.service.js';
import { visitsForLink } from './lg.selected.visits.service.js';
import { envelopeArtFor } from '../lib/selected/envelopeArt.js';

const ACCESS_ERROR = { ok: false, status: 403, error: 'not_assigned' };
const HISTORY_LIMIT = 30;
export const FOLLOWUP_LIMITS = { subject: 120, body: 800 };

const actorOf = (admin) => String(admin?.email || admin?.sub || admin?.id || '').slice(0, 160) || null;
const shownStatus = (row) => (row.status === 'sending' && Date.now() - Date.parse(row.created_at) > STALE_SENDING_MS ? 'unknown' : row.status);

/** Suggested subject and text for a business (jij or jullie, as in its invitation). Staff can change both before sending. */
export function followUpDefaults(z) {
  const name = z.business.name;
  const single = z.invitation.single === true;
  return {
    subject: `Nog even over onze uitnodiging voor ${name}`,
    body: single
      ? `Een tijdje geleden stuurden we je een persoonlijke uitnodiging voor Geef Haarlem cadeau. De twee ideeën voor ${name} staan nog voor je klaar. Bekijk ze rustig via de knop hieronder, of laat je even terugbellen.`
      : `Een tijdje geleden stuurden we jullie een persoonlijke uitnodiging voor Geef Haarlem cadeau. De twee ideeën voor ${name} staan nog voor jullie klaar. Bekijk ze rustig via de knop hieronder, of laat je even terugbellen.`,
  };
}

export class FollowUpFieldError extends Error {
  constructor(field, message) { super(message); this.field = field; }
}

/** Subject: one line. Text: paragraphs allowed. Recipient: one valid email address. */
export function normalizeFollowUp({ subject, body, to }) {
  const s = String(subject ?? '').replace(/\s+/g, ' ').trim();
  const b = String(body ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const t = String(to ?? '').trim().toLowerCase();
  // eslint-disable-next-line no-control-regex
  const control = /[\u0000-\u0008\u000b-\u001f\u007f]/;
  if (!s) throw new FollowUpFieldError('subject', 'Vul een onderwerp in.');
  if (s.length > FOLLOWUP_LIMITS.subject) throw new FollowUpFieldError('subject', `Het onderwerp is te lang (max. ${FOLLOWUP_LIMITS.subject} tekens).`);
  if (!b) throw new FollowUpFieldError('body', 'Vul de tekst in.');
  if (b.length > FOLLOWUP_LIMITS.body) throw new FollowUpFieldError('body', `De tekst is te lang (max. ${FOLLOWUP_LIMITS.body} tekens).`);
  if (control.test(s) || control.test(b)) throw new FollowUpFieldError('body', 'De tekst bevat ongeldige tekens.');
  if (to !== undefined && (!t || t.length > 254 || !validRecipient(t))) throw new FollowUpFieldError('to', 'Vul één geldig e-mailadres in.');
  return { subject: s, body: b, to: t };
}

const fieldError = (err) => (err instanceof FollowUpFieldError ? { ok: false, status: 422, error: 'invalid_fields', field: err.field, message: err.message } : null);

/**
 * The business's current link and the invitation email that sent it, with the token read back. `reason` says why a follow-up is
 * not possible: no_link (no active link), not_emailed (the link was not sent by a Mailbeheer email, or before tokens were kept),
 * link_unreadable (the stored token cannot be read any more).
 */
async function currentLink(slug) {
  const { data: link, error } = await supabaseAdmin.from('lg_selected_invitations')
    .select('id, token_hash, expires_at, is_test, created_at').eq('slug', slug).is('revoked_at', null).maybeSingle();
  if (error) throw error;
  if (!link || Date.parse(link.expires_at) <= Date.now()) return { reason: 'no_link' };
  const { data: rows, error: mErr } = await supabaseAdmin.from('lg_selected_mail')
    .select('slug, version, recipient, snapshot, token_hash, token_enc, accepted_at, is_test').eq('slug', slug).eq('token_hash', link.token_hash).limit(1);
  if (mErr) throw mErr;
  const mail = rows?.[0];
  if (!mail || !mail.snapshot) return { reason: 'not_emailed', link };
  if (!mail.token_enc) return { reason: 'not_emailed', link, mail };
  const token = openToken(mail.token_enc, slug);
  if (!token || digest(token) !== link.token_hash) return { reason: 'link_unreadable', link, mail };
  let record;
  try { record = JSON.parse(mail.snapshot); } catch { return { reason: 'link_unreadable', link, mail }; }
  if (record?.slug !== slug) return { reason: 'link_unreadable', link, mail };
  return { link, mail, token, record };
}

async function history(slug) {
  const { data, error } = await supabaseAdmin.from('lg_selected_followups')
    .select('id, mail_version, recipient, subject, is_test, status, error, sent_by, created_at, finished_at')
    .eq('slug', slug).order('created_at', { ascending: false }).limit(HISTORY_LIMIT);
  if (error) return null; // 281 not applied yet
  return (data || []).map((r) => ({ ...r, status: shownStatus(r) }));
}

async function lastReply(linkId) {
  const { data, error } = await supabaseAdmin.from('lg_selected_responses').select('created_at').eq('invitation_id', linkId)
    .order('created_at', { ascending: false }).limit(1);
  if (error) return null;
  return data?.[0]?.created_at ?? null;
}

/** Everything the Admin needs: whether a follow-up is possible, the link it repeats, suggested texts, earlier follow-ups. */
export async function followUpState({ slug, access }) {
  const z = bySlug.get(slug);
  if (!z) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const [cur, past] = await Promise.all([currentLink(slug), history(slug)]);
  const link = cur.link ? {
    created_at: cur.link.created_at, expires_at: cur.link.expires_at, is_test: cur.link.is_test,
    mail_version: cur.mail?.version ?? null, recipient: cur.mail?.recipient ?? null, sent_at: cur.mail?.accepted_at ?? null,
    visits: await visitsForLink(cur.link.id),
  } : null;
  const available = !cur.reason && past !== null;
  return {
    ok: true,
    available,
    reason: cur.reason ?? (past === null ? 'not_ready' : null),
    link,
    replied_at: cur.link ? await lastReply(cur.link.id) : null,
    defaults: { ...followUpDefaults(z), to: cur.mail?.recipient ?? '' },
    limits: FOLLOWUP_LIMITS,
    history: past ?? [],
  };
}

/** Preview of the follow-up as it would be sent now (the current link's invitation, the texts on screen). */
export async function previewFollowUp({ slug, subject, body, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  let texts;
  try { texts = normalizeFollowUp({ subject, body }); } catch (err) { const e = fieldError(err); if (e) return e; throw err; }
  const cur = await currentLink(slug);
  if (cur.reason) return { ok: false, status: 409, error: cur.reason };
  return { ok: true, preview: followUpPreviewHtml(cur.record, { contact: await getSiteContact(), subject: texts.subject, body: texts.body, envelope: await envelopeArtFor(cur.record) }) };
}

/**
 * Send a follow-up. `mailVersion` is the invitation email the staff member saw as the current link: if the link changed in the
 * meantime the send is refused (link_changed), so a follow-up never points at a link the staff member did not check.
 */
export async function sendFollowUp({ slug, mailVersion, subject, body, to, admin, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (!canSee(access, slug)) return ACCESS_ERROR;
  const actor = actorOf(admin);
  if (!actor) return { ok: false, status: 403, error: 'staff_required' };
  let texts;
  try { texts = normalizeFollowUp({ subject, body, to }); } catch (err) { const e = fieldError(err); if (e) return e; throw err; }
  const cur = await currentLink(slug);
  if (cur.reason) return { ok: false, status: 409, error: cur.reason };
  if (cur.mail.version !== mailVersion) return { ok: false, status: 409, error: 'link_changed' };

  const reference = `<selected-followup-${randomBytes(12).toString('hex')}@selected.localgifts.nl>`;
  const { data: rows, error } = await supabaseAdmin.from('lg_selected_followups').insert({
    slug, mail_version: cur.mail.version, token_hash: cur.link.token_hash, recipient: texts.to, subject: texts.subject, body: texts.body,
    reference, is_test: cur.link.is_test === true, status: 'sending', sent_by: actor,
  }).select('id').single();
  if (error) {
    if (error.code === '23505') return { ok: false, status: 409, error: 'followup_busy' };
    throw error;
  }
  const id = Array.isArray(rows) ? rows[0]?.id : rows?.id;

  const email = followUpEmail(cur.record, { link: linkFor(cur.token), contact: await getSiteContact(), subject: texts.subject, body: texts.body, envelope: await envelopeArtFor(cur.record) });
  const result = await sendSelectedInvitationEmail({
    ...email, to: texts.to, messageId: reference, idempotencyKey: `selected-followup/${reference.slice(19, 43)}`,
  });
  const outcome = result.outcome === 'accepted' ? 'sent' : result.outcome === 'rejected' ? 'failed' : 'unknown';
  await settle(id, outcome, { providerId: result.id ?? null, error: outcome === 'sent' ? null : String(result.error ?? '').slice(0, 300) || null });
  const state = await followUpState({ slug, access });
  if (outcome === 'failed') return { ok: false, status: 502, error: 'mail_rejected', message: result.error, state };
  return { ok: true, outcome, state };
}

async function settle(id, status, { providerId = null, error = null, from = ['sending'] } = {}) {
  const patch = { status, error, finished_at: new Date().toISOString() };
  if (providerId) patch.provider_id = providerId;
  let q = supabaseAdmin.from('lg_selected_followups').update(patch).eq('id', id);
  q = from.length === 1 ? q.eq('status', from[0]) : q.in('status', from);
  const { data, error: err } = await q.select('id');
  if (err) throw err;
  return (data?.length ?? 0) > 0;
}

/** Managers settle a follow-up without a clear answer after checking the Resend log: 'sent' or 'not_sent'. */
export async function reconcileFollowUp({ slug, id, outcome, admin, access }) {
  if (!bySlug.has(slug)) return { ok: false, status: 404, error: 'unknown_business' };
  if (access && !access.all) return { ok: false, status: 403, error: 'manager_required' };
  if (!['sent', 'not_sent'].includes(outcome) || typeof id !== 'string') return { ok: false, status: 400, error: 'invalid_outcome' };
  const { data: row, error } = await supabaseAdmin.from('lg_selected_followups').select('id, slug, status, created_at').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!row || row.slug !== slug || shownStatus(row) !== 'unknown') return { ok: false, status: 409, error: 'followup_changed' };
  const done = await settle(id, outcome === 'sent' ? 'sent' : 'failed', {
    error: outcome === 'sent' ? null : `Niet verstuurd (gecontroleerd door ${actorOf(admin)}).`, from: ['sending', 'unknown'],
  });
  if (!done) return { ok: false, status: 409, error: 'followup_changed' };
  return followUpState({ slug, access });
}

/** Follow-up counts per business for the Selected list. */
export async function followUpOverview({ access } = {}) {
  const { data, error } = await supabaseAdmin.from('lg_selected_followups').select('slug, status, created_at').order('created_at', { ascending: false });
  if (error) return {};
  const out = {};
  for (const r of data || []) {
    if (!canSee(access, r.slug) || r.status !== 'sent') continue;
    const o = out[r.slug] || (out[r.slug] = { sent: 0, last_sent_at: r.created_at });
    o.sent += 1;
  }
  return out;
}
