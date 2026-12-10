/**
 * services/lg.contactConsent.service.js
 *
 * Haarlem pilot "Voor jou" (workstream E): Q04 "Af en toe iets leuks van [zaaknaam]?" on the customer's own redemption success screen,
 * the email permission per business (migration 268: lg_contact_consents + the append-only lg_contact_consent_events) and its
 * lifecycle: requested -> confirmed (double opt-in) -> frequency_changed / withdrawn / expired.
 *
 * Rules (question library Q04, START p3-4, client answers 10 Dec):
 *   - only after a valid successful redemption of the Gift shown on this device (within Q04_REDEMPTION_WINDOW_MS);
 *   - independent of the Q01-Q03 budget; once per business per session and once per issued Gift; a skip suppresses that business for
 *     30 days; an explicit refusal ("Liever niet"), a withdrawal and an active or pending permission suppress until the customer changes it;
 *   - unchecked consent, the client's exact NL text with the business name, frequency weekly / monthly / quarterly;
 *   - a business only ever sees active (confirmed) contacts; withdrawal removes that at once;
 *   - no marketing email is sent from here, only the verification email.
 * A guest (no account, or a signed-in viewer who does not own the Gift) can sign up too; their skip / refusal is remembered on the
 * device only, because lg_question_events needs a customer.
 *
 * Email verification decision: the signed-in owner's own account email is activated at once when Supabase marks it confirmed (that
 * address is already proven to belong to this customer, and the explicit checkbox is the consent). Any other or changed address, and
 * every guest address, stays pending until the link in the verification email is used.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendLgContactConsentVerifyEmail } from '../lib/email.js';
import { isGiftOwner, recentSuccessfulRedemptions, schemaMissing } from './lg.redeemerProof.service.js';

export const CONSENT_TEXT_VERSION = 'q04-v1-2026-12-10';
export const FREQUENCIES = ['weekly', 'monthly', 'quarterly'];
export const Q04_REDEMPTION_WINDOW_MS = 60 * 60 * 1000;
export const Q04_SKIP_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const VERIFY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const INACTIVITY_MONTHS = 24;
const OPEN = ['pending', 'active'];

const CONSENT_TEXT = {
  nl: (name) => `Ja, ik ontvang graag nieuws, aanbiedingen en inspiratie van ${name}. Mijn e-mailadres wordt hiervoor gedeeld met deze onderneming. Ik kan mij op ieder moment afmelden.`,
  en: (name) => `Yes, I would like to receive news, offers and inspiration from ${name}. My email address will be shared with this business for this purpose. I can unsubscribe at any time.`,
};

export function consentText(businessName, locale) {
  return CONSENT_TEXT[locale === 'en' ? 'en' : 'nl'](businessName);
}

export const normalizeEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v);
const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');
const cleanToken = (v) => (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : null);
const cleanSession = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : null);

class Unavailable extends Error {}
// Migration 268 not applied: the whole feature reports "unavailable" instead of failing the redemption screen.
function check(error) {
  if (!error) return;
  if (schemaMissing(error)) throw new Unavailable('schema');
  throw error;
}
async function guard(fn, fallback) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Unavailable) return fallback;
    throw err;
  }
}

async function locationName(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select('id, name').eq('id', locationId).maybeSingle();
  if (error) throw error;
  return data?.name ?? '';
}

async function namesFor(locationIds) {
  const ids = [...new Set(locationIds.filter(Boolean))];
  if (!ids.length) return {};
  const { data, error } = await supabaseAdmin.from('locations').select('id, name').in('id', ids);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((l) => [l.id, l.name]));
}

async function logEvent(consent, event, { actor = 'customer', frequency = consent.frequency } = {}) {
  const { error } = await supabaseAdmin.from('lg_contact_consent_events').insert({
    consent_id: consent.id,
    location_id: consent.location_id,
    email: consent.email,
    event,
    frequency,
    consent_text_version: consent.consent_text_version,
    actor,
  });
  check(error);
}

async function logQuestion(customerId, { event, locationId, instanceId, sessionId, answer = null }) {
  const { error } = await supabaseAdmin.from('lg_question_events').insert({
    customer_id: customerId,
    question_id: 'Q04',
    event,
    proactive: true,
    placement: 'redemption_success',
    location_id: locationId,
    gift_instance_id: instanceId,
    session_id: cleanSession(sessionId),
    answer,
  });
  check(error);
}

/** The redemption this answer belongs to: the newest successful one of this Gift within the Q04 window, or null. */
async function redemptionContext(instance, now) {
  const { rows } = await recentSuccessfulRedemptions(instance.id, { now, windowMs: Q04_REDEMPTION_WINDOW_MS });
  return rows[0] ?? null;
}

/**
 * Why Q04 must not be shown (or null when it may). Exported for tests.
 * @param {object} p
 * @param {string|null} p.customerId the identified owner, null for a guest
 */
export async function q04Suppression({ customerId, email, locationId, instanceId, sessionId, now = new Date() }) {
  // Once per issued Gift: any permission already requested with this Gift.
  const { data: byGift, error: e1 } = await supabaseAdmin.from('lg_contact_consents').select('id').eq('gift_instance_id', instanceId).limit(1);
  check(e1);
  if (byGift?.length) return 'asked_for_gift';
  if (!customerId) return null;

  const [mine, byEmail, events] = await Promise.all([
    supabaseAdmin.from('lg_contact_consents').select('id, status, requested_at').eq('location_id', locationId).eq('customer_id', customerId),
    email ? supabaseAdmin.from('lg_contact_consents').select('id, status, requested_at').eq('location_id', locationId).eq('email', normalizeEmail(email)) : Promise.resolve({ data: [] }),
    supabaseAdmin.from('lg_question_events').select('event, location_id, gift_instance_id, session_id, created_at').eq('customer_id', customerId).eq('question_id', 'Q04'),
  ]);
  check(mine.error); check(byEmail.error); check(events.error);
  const consents = [...(mine.data ?? []), ...(byEmail.data ?? [])].sort((a, b) => String(b.requested_at).localeCompare(String(a.requested_at)));
  if (consents.some((c) => OPEN.includes(c.status))) return 'subscribed';
  if (consents[0]?.status === 'withdrawn') return 'withdrawn';

  const list = events.data ?? [];
  if (list.some((e) => e.gift_instance_id === instanceId)) return 'asked_for_gift';
  const atBusiness = list.filter((e) => e.location_id === locationId);
  const sid = cleanSession(sessionId);
  if (sid && atBusiness.some((e) => e.session_id === sid)) return 'asked_this_session';
  const lastRequest = consents[0]?.requested_at ?? '';
  if (atBusiness.some((e) => e.event === 'refused' && String(e.created_at) > lastRequest)) return 'refused';
  const cutoff = now.getTime() - Q04_SKIP_COOLDOWN_MS;
  if (atBusiness.some((e) => e.event === 'skipped' && new Date(e.created_at).getTime() > cutoff)) return 'skip_cooldown';
  return null;
}

/**
 * Q04 for the success screen. Records 'shown' for an identified owner when it is offered.
 * @param {object} p
 * @param {{id: string, email: string|null}|null} p.customer the signed-in viewer, if any
 * @param {object} p.instance issued Gift (lg.redeemerProof INSTANCE_FIELDS)
 */
export async function getQ04Offer({ customer, instance, sessionId, now = new Date() }) {
  return guard(async () => {
    const redemption = await redemptionContext(instance, now);
    if (!redemption) return { eligible: false, reason: 'no_recent_redemption' };
    const owner = customer && isGiftOwner(instance, customer.id) ? customer : null;
    const reason = await q04Suppression({ customerId: owner?.id ?? null, email: owner?.email, locationId: redemption.location_id, instanceId: instance.id, sessionId, now });
    if (reason) return { eligible: false, reason };
    const name = await locationName(redemption.location_id);
    if (owner) await logQuestion(owner.id, { event: 'shown', locationId: redemption.location_id, instanceId: instance.id, sessionId });
    return {
      eligible: true,
      location_id: redemption.location_id,
      business_name: name,
      identified: !!owner,
      prefill_email: owner?.email ?? null,
      consent_text: { nl: consentText(name, 'nl'), en: consentText(name, 'en') },
      text_version: CONSENT_TEXT_VERSION,
    };
  }, { eligible: false, reason: 'unavailable' });
}

/** "Overslaan / sluiten" (skipped) or "Liever niet" (refused). Stored only for an identified owner; a guest keeps it on the device. */
export async function recordQ04Answer({ customer, instance, sessionId, action, now = new Date() }) {
  if (!['skipped', 'refused'].includes(action)) return { error: 'invalid_action' };
  return guard(async () => {
    const redemption = await redemptionContext(instance, now);
    if (!redemption) return { error: 'no_recent_redemption' };
    if (!customer || !isGiftOwner(instance, customer.id)) return { stored: false };
    await logQuestion(customer.id, {
      event: action, locationId: redemption.location_id, instanceId: instance.id, sessionId,
      answer: action === 'refused' ? { choice: 'no_thanks' } : null,
    });
    return { stored: true };
  }, { stored: false });
}

async function openConsent(locationId, email) {
  const { data, error } = await supabaseAdmin.from('lg_contact_consents').select('*').eq('location_id', locationId).eq('email', email).in('status', OPEN);
  check(error);
  return data?.[0] ?? null;
}

/**
 * Creates the permission (pending, or active for the owner's verified account email) and sends the verification email when needed.
 * Idempotent: an open permission for the same business + email is returned as it is (double click, second device).
 */
async function createConsent({ customerId, locationId, businessName, email, frequency, locale, source, instanceId, activateNow, now }) {
  const existing = await openConsent(locationId, email);
  if (existing) return { status: existing.status, business_name: businessName, email, existing: true };

  const verifyToken = activateNow ? null : newToken();
  const unsubscribeToken = newToken();
  const at = now.toISOString();
  const row = {
    customer_id: customerId,
    location_id: locationId,
    email,
    frequency,
    status: activateNow ? 'active' : 'pending',
    consent_text_version: CONSENT_TEXT_VERSION,
    consent_text: consentText(businessName, locale),
    source,
    gift_instance_id: instanceId,
    verify_token_hash: verifyToken ? sha256(verifyToken) : null,
    verify_expires_at: verifyToken ? new Date(now.getTime() + VERIFY_TTL_MS).toISOString() : null,
    unsubscribe_token_hash: sha256(unsubscribeToken),
    requested_at: at,
    confirmed_at: activateNow ? at : null,
    last_activity_at: at,
    updated_at: at,
  };
  const { data: created, error } = await supabaseAdmin.from('lg_contact_consents').insert(row).select('*').single();
  if (error?.code === '23505') {
    const raced = await openConsent(locationId, email);
    return { status: raced?.status ?? 'pending', business_name: businessName, email, existing: true };
  }
  check(error);
  await logEvent(created, 'requested');
  if (activateNow) await logEvent(created, 'confirmed');

  let emailSent = false;
  if (!activateNow) {
    try {
      await sendLgContactConsentVerifyEmail({ to: email, businessName, frequency, verifyToken, unsubscribeToken, locale: locale === 'en' ? 'en' : 'nl' });
      emailSent = true;
    } catch (err) {
      // The permission stays pending (never visible to the business); the customer can try again later.
      console.error('[lg.contactConsent] verification email failed:', err.message);
    }
  }
  return { status: created.status, business_name: businessName, email, emailSent };
}

function validateRequest({ email, frequency, consentAccepted }) {
  if (consentAccepted !== true) return 'consent_required';
  if (!FREQUENCIES.includes(frequency)) return 'invalid_frequency';
  if (!isEmail(normalizeEmail(email))) return 'invalid_email';
  return null;
}

/**
 * Q04 positive answer on the success screen.
 * @param {object} p
 * @param {{id: string, email: string|null}|null} p.customer
 * @param {boolean} p.accountEmailVerified Supabase confirmed the account email
 */
export async function requestConsentAfterRedemption({ customer, accountEmailVerified = false, instance, sessionId, email, frequency, consentAccepted, locale, now = new Date() }) {
  const invalid = validateRequest({ email, frequency, consentAccepted });
  if (invalid) return { error: invalid };
  return guard(async () => {
    const redemption = await redemptionContext(instance, now);
    if (!redemption) return { error: 'no_recent_redemption' };
    const owner = customer && isGiftOwner(instance, customer.id) ? customer : null;
    const clean = normalizeEmail(email);
    const businessName = await locationName(redemption.location_id);
    const result = await createConsent({
      customerId: owner?.id ?? null,
      locationId: redemption.location_id,
      businessName,
      email: clean,
      frequency,
      locale,
      source: 'redemption_success',
      instanceId: instance.id,
      activateNow: !!owner && accountEmailVerified && clean === normalizeEmail(owner.email),
      now,
    });
    if (owner && !result.existing) {
      await logQuestion(owner.id, { event: 'answered', locationId: redemption.location_id, instanceId: instance.id, sessionId, answer: { frequency } });
    }
    return result;
  }, { error: 'unavailable' });
}

/** The verification link. Repeating it is harmless (idempotent). */
export async function confirmConsent(token, now = new Date()) {
  const t = cleanToken(token);
  if (!t) return { error: 'invalid' };
  return guard(async () => {
    const { data: row, error } = await supabaseAdmin.from('lg_contact_consents').select('*').eq('verify_token_hash', sha256(t)).maybeSingle();
    check(error);
    if (!row) return { error: 'invalid' };
    const businessName = await locationName(row.location_id);
    if (row.status === 'active') return { status: 'active', business_name: businessName, already: true };
    if (row.status !== 'pending') return { error: 'invalid' };
    if (row.verify_expires_at && new Date(row.verify_expires_at).getTime() < now.getTime()) return { error: 'expired' };
    const at = now.toISOString();
    const { data: updated, error: upErr } = await supabaseAdmin.from('lg_contact_consents')
      .update({ status: 'active', confirmed_at: at, last_activity_at: at, updated_at: at })
      .eq('id', row.id).eq('status', 'pending').select('id');
    check(upErr);
    if (updated?.length) await logEvent(row, 'confirmed');
    return { status: 'active', business_name: businessName, frequency: row.frequency };
  }, { error: 'unavailable' });
}

async function withdraw(row, actor, now) {
  const at = now.toISOString();
  const { data, error } = await supabaseAdmin.from('lg_contact_consents')
    .update({ status: 'withdrawn', withdrawn_at: at, updated_at: at })
    .eq('id', row.id).in('status', OPEN).select('id');
  check(error);
  if (data?.length) await logEvent(row, 'withdrawn', { actor });
}

async function byUnsubscribeToken(token) {
  const t = cleanToken(token);
  if (!t) return null;
  const { data, error } = await supabaseAdmin.from('lg_contact_consents').select('*').eq('unsubscribe_token_hash', sha256(t)).maybeSingle();
  check(error);
  return data ?? null;
}

/** What the no-login unsubscribe page shows before the customer confirms. */
export async function getUnsubscribeInfo(token) {
  return guard(async () => {
    const row = await byUnsubscribeToken(token);
    if (!row) return { error: 'invalid' };
    return { business_name: await locationName(row.location_id), status: row.status };
  }, { error: 'unavailable' });
}

/** Secure no-login unsubscribe: only this one business is affected. */
export async function unsubscribeByToken(token, now = new Date()) {
  return guard(async () => {
    const row = await byUnsubscribeToken(token);
    if (!row) return { error: 'invalid' };
    if (OPEN.includes(row.status)) await withdraw(row, 'customer', now);
    return { status: 'withdrawn', business_name: await locationName(row.location_id) };
  }, { error: 'unavailable' });
}

// ─── Profile: Contactvoorkeuren ─────────────────────────────────────────────

const PUBLIC_FIELDS = (r, names) => ({
  id: r.id,
  location_id: r.location_id,
  business_name: names[r.location_id] ?? '',
  status: r.status,
  frequency: r.frequency,
  email: r.email,
  requested_at: r.requested_at,
  confirmed_at: r.confirmed_at,
  withdrawn_at: r.withdrawn_at,
});

/** The customer's own permissions, the newest one per business. */
export async function listMyConsents(customerId) {
  return guard(async () => {
    const { data, error } = await supabaseAdmin.from('lg_contact_consents').select('*').eq('customer_id', customerId);
    check(error);
    const latest = new Map();
    for (const r of [...(data ?? [])].sort((a, b) => String(b.requested_at).localeCompare(String(a.requested_at)))) {
      if (!latest.has(r.location_id)) latest.set(r.location_id, r);
    }
    const rows = [...latest.values()];
    const names = await namesFor(rows.map((r) => r.location_id));
    return { available: true, items: rows.map((r) => PUBLIC_FIELDS(r, names)) };
  }, { available: false, items: [] });
}

async function ownRow(customerId, consentId) {
  if (typeof consentId !== 'string' || consentId.length > 64) return null;
  const { data, error } = await supabaseAdmin.from('lg_contact_consents').select('*').eq('id', consentId).eq('customer_id', customerId).maybeSingle();
  check(error);
  return data ?? null;
}

export async function changeMyFrequency(customerId, consentId, frequency, now = new Date()) {
  if (!FREQUENCIES.includes(frequency)) return { error: 'invalid_frequency' };
  return guard(async () => {
    const row = await ownRow(customerId, consentId);
    if (!row || !OPEN.includes(row.status)) return { error: 'not_found' };
    if (row.frequency === frequency) return { status: row.status, frequency };
    const at = now.toISOString();
    const { data, error } = await supabaseAdmin.from('lg_contact_consents')
      .update({ frequency, updated_at: at, ...(row.status === 'active' ? { last_activity_at: at } : {}) })
      .eq('id', row.id).in('status', OPEN).select('id');
    check(error);
    if (!data?.length) return { error: 'not_found' };
    await logEvent(row, 'frequency_changed', { frequency });
    return { status: row.status, frequency };
  }, { error: 'unavailable' });
}

export async function withdrawMine(customerId, consentId, now = new Date()) {
  return guard(async () => {
    const row = await ownRow(customerId, consentId);
    if (!row) return { error: 'not_found' };
    if (OPEN.includes(row.status)) await withdraw(row, 'customer', now);
    return { status: 'withdrawn' };
  }, { error: 'unavailable' });
}

/** Signing up again after a withdrawal or expiry: always the customer's own explicit action from the profile. */
export async function resubscribeMine({ customer, accountEmailVerified = false, consentId, frequency, consentAccepted, locale, now = new Date() }) {
  return guard(async () => {
    const row = await ownRow(customer.id, consentId);
    if (!row || !['withdrawn', 'expired'].includes(row.status)) return { error: 'not_found' };
    const invalid = validateRequest({ email: row.email, frequency, consentAccepted });
    if (invalid) return { error: invalid };
    const businessName = await locationName(row.location_id);
    return createConsent({
      customerId: customer.id,
      locationId: row.location_id,
      businessName,
      email: row.email,
      frequency,
      locale,
      source: 'profile',
      instanceId: null,
      activateNow: accountEmailVerified && row.email === normalizeEmail(customer.email),
      now,
    });
  }, { error: 'unavailable' });
}

/** A later verified redemption at the same business counts as activity for the 24-month rule. */
export async function touchConsentActivity(customerId, locationId, now = new Date()) {
  if (!customerId || !locationId) return;
  await guard(async () => {
    const { error } = await supabaseAdmin.from('lg_contact_consents').update({ last_activity_at: now.toISOString() })
      .eq('customer_id', customerId).eq('location_id', locationId).eq('status', 'active');
    check(error);
  }, undefined);
}

// ─── Business: Klanten contacts ─────────────────────────────────────────────

/** Active, verified contacts of one business, newest signup first. Pending / withdrawn / expired are never exposed. */
export async function listActiveContacts(locationId) {
  return guard(async () => {
    const { data, error } = await supabaseAdmin.from('lg_contact_consents').select('email, frequency, confirmed_at, status')
      .eq('location_id', locationId).eq('status', 'active');
    check(error);
    const items = (data ?? []).filter((r) => r.status === 'active')
      .map((r) => ({ email: r.email, frequency: r.frequency, signed_up_at: r.confirmed_at }))
      .sort((a, b) => String(b.signed_up_at).localeCompare(String(a.signed_up_at)));
    return { available: true, items };
  }, { available: false, items: [] });
}

// ─── Job: 24 months without activity ────────────────────────────────────────

export function inactivityCutoff(now = new Date()) {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - INACTIVITY_MONTHS);
  return d;
}

/**
 * Active permissions without activity for 24 months, and pending ones whose verification link ran out, become 'expired'.
 * Idempotent: each row is moved with a conditional update, so overlapping runs log one 'expired' event per row.
 */
export async function expireContactConsents(now = new Date()) {
  return guard(async () => {
    const at = now.toISOString();
    const [inactive, unverified] = await Promise.all([
      supabaseAdmin.from('lg_contact_consents').select('*').eq('status', 'active').lt('last_activity_at', inactivityCutoff(now).toISOString()),
      supabaseAdmin.from('lg_contact_consents').select('*').eq('status', 'pending').lt('verify_expires_at', at),
    ]);
    check(inactive.error); check(unverified.error);
    let expired = 0;
    for (const row of [...(inactive.data ?? []), ...(unverified.data ?? [])]) {
      const { data, error } = await supabaseAdmin.from('lg_contact_consents')
        .update({ status: 'expired', updated_at: at }).eq('id', row.id).eq('status', row.status).select('id');
      check(error);
      if (data?.length) {
        await logEvent(row, 'expired', { actor: 'system' });
        expired += 1;
      }
    }
    return { expired };
  }, { expired: 0, unavailable: true });
}
