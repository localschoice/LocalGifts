/**
 * services/lg.comingSoon.service.js
 *
 * Review #30 - LocalGifts Coming Soon. Two small, public write paths and the admin read side:
 *   - Early Access sign-up (email required, first name optional, consent recorded, one row per email, unsubscribe token)
 *   - "Recommend a Local Favorite" tip (business name + city required, one row per name+city, repeats are counted)
 * Neither creates an account, a location or a LIVE business - they are only stored for the admin team.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendEarlyAccessConfirmationEmail } from '../lib/email.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const localeOf = (v) => (v === 'en' ? 'en' : 'nl');

export const normalizeEmail = (e) => clean(e, 254).toLowerCase();
export const dedupeKey = (name, city) => `${clean(name, 200).toLowerCase()}|${clean(city, 120).toLowerCase()}`;

/** @returns {{ ok: true, alreadyOnList: boolean, emailSent: boolean } | { ok: false, errors: Record<string,string> }} */
export async function addEarlyAccessSignup({ email, firstName, locale, consent }) {
  const errors = {};
  const normalized = normalizeEmail(email);
  if (!normalized) errors.email = 'email_required';
  else if (!EMAIL_RE.test(normalized)) errors.email = 'email_invalid';
  if (consent !== true) errors.consent = 'consent_required';
  if (Object.keys(errors).length) return { ok: false, errors };

  const { data: existing, error: readErr } = await supabaseAdmin
    .from('lg_early_access_signups').select('id, unsubscribed_at, unsubscribe_token').eq('email_normalized', normalized).maybeSingle();
  if (readErr) throw readErr;
  if (existing) {
    // Same person signing up again: keep the one row. If they had unsubscribed this is a fresh opt-in (reported as a new
    // sign-up, with a new confirmation email); if they are still subscribed they are told they are already on the list and
    // no second email is sent.
    if (existing.unsubscribed_at) {
      await supabaseAdmin.from('lg_early_access_signups')
        .update({ unsubscribed_at: null, consent_at: new Date().toISOString(), updated_at: new Date().toISOString(), locale: localeOf(locale) }).eq('id', existing.id);
      return { ok: true, alreadyOnList: false, emailSent: await sendConfirmation({ to: clean(email, 254), firstName, locale, token: existing.unsubscribe_token }) };
    }
    return { ok: true, alreadyOnList: true, emailSent: false };
  }

  const { data: created, error } = await supabaseAdmin.from('lg_early_access_signups').insert({
    email: clean(email, 254),
    email_normalized: normalized,
    first_name: clean(firstName, 80) || null,
    locale: localeOf(locale),
  }).select('unsubscribe_token').single();
  // A parallel request for the same address lost the race on the unique index: that is still "on the list".
  if (error?.code === '23505') return { ok: true, alreadyOnList: true, emailSent: false };
  if (error) throw error;
  return { ok: true, alreadyOnList: false, emailSent: await sendConfirmation({ to: clean(email, 254), firstName: clean(firstName, 80), locale, token: created.unsubscribe_token }) };
}

/** Sends the confirmation; a delivery failure never undoes the sign-up (they are on the list), it only means the page does not claim an email was sent. */
async function sendConfirmation({ to, firstName, locale, token }) {
  try {
    await sendEarlyAccessConfirmationEmail({ to, firstName: clean(firstName, 80), locale: localeOf(locale), unsubscribeToken: token });
    return true;
  } catch (err) {
    console.error('[comingSoon] confirmation email failed:', err?.message);
    return false;
  }
}

export async function unsubscribeEarlyAccess(token) {
  const t = clean(token, 128);
  if (!t) return { ok: false };
  const { data, error } = await supabaseAdmin.from('lg_early_access_signups')
    .update({ unsubscribed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('unsubscribe_token', t).select('id, locale').maybeSingle();
  if (error) throw error;
  return data ? { ok: true, locale: data.locale } : { ok: false };
}

const PLACE_ID_RE = /^[A-Za-z0-9_-]{10,300}$/;
// Postgres "undefined column" / PostgREST "column not in schema cache": migration 250 (Google place + address) not applied yet.
const isMissingColumn = (err) => err?.code === '42703' || err?.code === 'PGRST204';

/**
 * A "Suggest a Local Favourite" tip. Typed by hand, or picked from the Google search (30 Nov 2026 redesign): a Google pick also
 * sends its Place ID and address, kept for the admin team (migration 250; without it the tip is stored without them).
 */
export async function addLocalTip({ businessName, city, category, reason, website, email, locale, googlePlaceId, address }) {
  const errors = {};
  const name = clean(businessName, 200);
  const cityClean = clean(city, 120);
  if (!name) errors.business_name = 'business_name_required';
  if (!cityClean) errors.city = 'city_required';
  const mail = normalizeEmail(email);
  if (mail && !EMAIL_RE.test(mail)) errors.email = 'email_invalid';
  if (Object.keys(errors).length) return { ok: false, errors };

  const key = dedupeKey(name, cityClean);
  const { data: existing, error: readErr } = await supabaseAdmin
    .from('lg_local_tips').select('id, submissions_count').eq('dedupe_key', key).maybeSingle();
  if (readErr) throw readErr;
  if (existing) {
    await supabaseAdmin.from('lg_local_tips')
      .update({ submissions_count: existing.submissions_count + 1, updated_at: new Date().toISOString() }).eq('id', existing.id);
    return { ok: true, duplicate: true };
  }
  const row = {
    business_name: name, city: cityClean, dedupe_key: key,
    category: clean(category, 80) || null, reason: clean(reason, 1000) || null,
    website_or_social: clean(website, 300) || null, tipper_email: mail || null, locale: localeOf(locale),
  };
  const placeId = typeof googlePlaceId === 'string' && PLACE_ID_RE.test(googlePlaceId) ? googlePlaceId : null;
  const google = placeId ? { google_place_id: placeId, address: clean(address, 300) || null } : null;
  let { error } = await supabaseAdmin.from('lg_local_tips').insert(google ? { ...row, ...google } : row);
  if (error && google && isMissingColumn(error)) ({ error } = await supabaseAdmin.from('lg_local_tips').insert(row));
  if (error?.code === '23505') return { ok: true, duplicate: true };
  if (error) throw error;
  return { ok: true, duplicate: false };
}

// ---- admin read side -------------------------------------------------------------------------------------------

export async function listEarlyAccess({ search = '', limit = 500 } = {}) {
  let q = supabaseAdmin.from('lg_early_access_signups')
    .select('id, email, first_name, locale, consent_at, source, unsubscribed_at, created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).limit(Math.min(Number(limit) || 500, 5000));
  if (search) q = q.or(`email.ilike.%${search.replace(/[%,]/g, '')}%,first_name.ilike.%${search.replace(/[%,]/g, '')}%`);
  const { data, count, error } = await q;
  if (error) throw error;
  const { count: active } = await supabaseAdmin.from('lg_early_access_signups').select('id', { count: 'exact', head: true }).is('unsubscribed_at', null);
  return { rows: data ?? [], total: count ?? 0, active: active ?? 0 };
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function exportEarlyAccessCsv() {
  const { data, error } = await supabaseAdmin.from('lg_early_access_signups')
    .select('email, first_name, locale, consent_at, unsubscribed_at, created_at').order('created_at', { ascending: false }).limit(50000);
  if (error) throw error;
  const head = ['email', 'first_name', 'language', 'consent_at', 'unsubscribed_at', 'signed_up_at'];
  const lines = (data ?? []).map((r) => [r.email, r.first_name, r.locale, r.consent_at, r.unsubscribed_at, r.created_at].map(csvCell).join(','));
  return [head.join(','), ...lines].join('\n');
}

export async function listLocalTips() {
  // '*' so the Google place + address (migration 250) show up once applied, and nothing breaks before.
  const { data, error } = await supabaseAdmin.from('lg_local_tips')
    .select('*')
    .order('created_at', { ascending: false }).limit(1000);
  if (error) throw error;
  return data ?? [];
}

export async function setLocalTipStatus(id, status) {
  if (!['new', 'reviewed', 'archived'].includes(status)) return { ok: false };
  const { data, error } = await supabaseAdmin.from('lg_local_tips')
    .update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('id').maybeSingle();
  if (error) throw error;
  return { ok: !!data };
}
