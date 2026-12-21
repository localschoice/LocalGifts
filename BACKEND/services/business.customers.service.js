/**
 * services/business.customers.service.js
 *
 * Haarlem pilot "Voor jou" (workstream D): the business's Klanten screen (Meer -> Klanten), owners and managers only.
 *
 * Counting contract (START p4, master brief section 6), per location and interval [start, end) in Europe/Amsterdam days:
 *   - a customer = a verified redeemer (gift_redemptions.verified_redeemer_profile_id, see lg.redeemerProof.service.js) with at least
 *     one successful redemption at this business inside the interval; anonymous redemptions never become a customer;
 *   - for each, the distinct issued Gifts redeemed here before `end` (history before `start` included): 1 = new via LocalGifts,
 *     2 or more = returning; recognised = new + returning. Partial redemptions of one Gift count once;
 *   - reversed redemptions are excluded: the schema has no reversal on a redemption row, so a Gift later refunded or cancelled is
 *     treated as reversed (a correction may legitimately restate history).
 * Without migration 268 the metrics are "not available", never a false 0.
 *
 * Q03 summary: latest answer per customer in the interval; shown only with >= 10 respondents, and a count only when it and its
 * complement are both >= 5. Otherwise the neutral status without any number.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows, fetchAllRowsIn } from '../lib/supabasePaging.js';
import { schemaMissing } from './lg.redeemerProof.service.js';
import { listActiveContacts } from './lg.contactConsent.service.js';

export const PERIODS = { '7d': 7, '30d': 30, '90d': 90, '365d': 365 };
export const DEFAULT_PERIOD = '30d';
export const MIN_RESPONDENTS = 10;
export const MIN_CELL = 5;
const TZ = 'Europe/Amsterdam';
const REVERSED = ['refunded', 'cancelled'];

/** Roles that may see Klanten (client answer 10 Dec: owners and authorised managers). */
export const canSeeCustomers = (partner) => ['owner', 'manager'].includes(partner?.role);

function amsterdamYmd(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Amsterdam's offset from UTC in minutes at `date`. */
function offsetMinutes(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The UTC instant of 00:00 Amsterdam time on `ymd` (YYYY-MM-DD). */
export function amsterdamMidnight(ymd) {
  const guess = Date.parse(`${ymd}T00:00:00Z`);
  let t = guess - offsetMinutes(new Date(guess)) * 60000;
  const second = guess - offsetMinutes(new Date(t)) * 60000; // DST change between the guess and the answer
  if (second !== t) t = second;
  return new Date(t);
}

const shiftYmd = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** [start, end) of the last N Amsterdam days, today included. */
export function periodRange(period = DEFAULT_PERIOD, now = new Date()) {
  const key = Object.hasOwn(PERIODS, period) ? period : DEFAULT_PERIOD;
  const today = amsterdamYmd(now);
  return { period: key, start: amsterdamMidnight(shiftYmd(today, 1 - PERIODS[key])), end: amsterdamMidnight(shiftYmd(today, 1)) };
}

async function reversedInstanceIds(ids) {
  if (!ids.length) return new Set();
  const rows = await fetchAllRowsIn('id', ids, () => supabaseAdmin.from('gift_instances').select('id, status'));
  return new Set(rows.filter((r) => REVERSED.includes(r.status)).map((r) => r.id));
}

/**
 * Successful, non-reversed redemptions by verified redeemers at this location before `end` (history included), with the issued Gift's
 * valuation fields. `null` when migration 268 is missing.
 */
async function loadRecognisedRedemptions(locationId, { end }) {
  let rows;
  try {
    rows = await fetchAllRows(() => supabaseAdmin.from('gift_redemptions')
      .select('id, gift_instance_id, verified_redeemer_profile_id, redeemed_at, amount_cents')
      .eq('location_id', locationId).eq('result', 'success')
      .not('verified_redeemer_profile_id', 'is', null)
      .lt('redeemed_at', end.toISOString()));
  } catch (error) {
    if (schemaMissing(error)) return null;
    throw error;
  }
  const ids = [...new Set(rows.map((r) => r.gift_instance_id))];
  const instances = ids.length
    ? await fetchAllRowsIn('id', ids, () => supabaseAdmin.from('gift_instances').select('id, status, price_paid_cents, value_cents'))
    : [];
  const byId = new Map(instances.map((i) => [i.id, i]));
  const endMs = end.getTime();
  return rows
    .filter((r) => r.verified_redeemer_profile_id && !REVERSED.includes(byId.get(r.gift_instance_id)?.status) && new Date(r.redeemed_at).getTime() < endMs)
    .map((r) => ({ ...r, instance: byId.get(r.gift_instance_id) ?? null }));
}

/**
 * Actual redeemed value of one redemption, the same valuation the financial overview uses (lg.financial.service.js): the redeemed
 * amount, or for an Offer Gift without one the price paid (else its value). `null` = unknown, never an invented 0.
 */
export function redemptionValueCents(r) {
  if (r.amount_cents != null && r.amount_cents > 0) return r.amount_cents;
  const v = r.instance?.price_paid_cents ?? r.instance?.value_cents;
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Stable, business-specific customer reference ("A7F3"); never the raw profile id. */
export function customerReference(locationId, profileId) {
  return crypto.createHash('sha256').update(`${locationId}:${profileId}`).digest('hex').slice(0, 4).toUpperCase();
}

/** @returns {Promise<{available: boolean, recognised?: number, new?: number, returning?: number}>} */
export async function countCustomers(locationId, range) {
  const valid = await loadRecognisedRedemptions(locationId, range);
  if (!valid) return { available: false };
  return countFrom(valid, range);
}

function countFrom(valid, { start }) {
  const startMs = start.getTime();
  const inPeriod = new Set(valid.filter((r) => new Date(r.redeemed_at).getTime() >= startMs).map((r) => r.verified_redeemer_profile_id));
  const giftsPerCustomer = new Map();
  for (const r of valid) {
    if (!inPeriod.has(r.verified_redeemer_profile_id)) continue;
    if (!giftsPerCustomer.has(r.verified_redeemer_profile_id)) giftsPerCustomer.set(r.verified_redeemer_profile_id, new Set());
    giftsPerCustomer.get(r.verified_redeemer_profile_id).add(r.gift_instance_id);
  }
  let fresh = 0;
  let returning = 0;
  for (const gifts of giftsPerCustomer.values()) {
    if (gifts.size >= 2) returning += 1;
    else fresh += 1;
  }
  return { available: true, recognised: fresh + returning, new: fresh, returning };
}

export const SORTS = ['recent', 'count', 'value'];
export const TOP_N = 5;

/**
 * Customers V2.1 (21 Dec 2026): per recognised customer in the period, from successful redemptions inside [start, end):
 * last successful redemption, distinct redeemed Gifts (partial redemptions of one Gift count once) and the summed actual redeemed
 * value (`null` when any redemption's value is unknown). Every recognised customer is ranked before the top five are taken; ties
 * break on the newest redemption, then the stable reference. A customer without a known value ranks after every known value.
 */
export function rankCustomers(valid, { start, end }, sort = 'recent', { locationId, limit = TOP_N } = {}) {
  const startMs = start.getTime();
  const endMs = end.getTime();
  const per = new Map();
  for (const r of valid) {
    const t = new Date(r.redeemed_at).getTime();
    if (t < startMs || t >= endMs) continue;
    const id = r.verified_redeemer_profile_id;
    if (!per.has(id)) per.set(id, { id, last: 0, gifts: new Set(), value: 0, valueKnown: true });
    const c = per.get(id);
    c.last = Math.max(c.last, t);
    c.gifts.add(r.gift_instance_id);
    const v = redemptionValueCents(r);
    if (v == null) c.valueKnown = false;
    else c.value += v;
  }
  const rows = [...per.values()].map((c) => ({
    id: c.id,
    reference: customerReference(locationId, c.id),
    last: c.last,
    gifts: c.gifts.size,
    value: c.valueKnown ? c.value : null,
  }));
  const tie = (a, b) => b.last - a.last || a.reference.localeCompare(b.reference);
  const by = {
    recent: tie,
    count: (a, b) => b.gifts - a.gifts || tie(a, b),
    value: (a, b) => (a.value == null) - (b.value == null) || (b.value ?? 0) - (a.value ?? 0) || tie(a, b),
  }[SORTS.includes(sort) ? sort : 'recent'];
  return rows.sort(by).slice(0, limit);
}

/** Display rows for the business: no raw profile id. */
export function activityItems(ranked, names = new Map()) {
  return ranked.map((c, i) => ({
    rank: i + 1,
    name: names.get(c.id) || null,
    reference: c.reference,
    last_redeemed_at: new Date(c.last).toISOString(),
    gift_count: c.gifts,
    value_cents: c.value,
  }));
}

/** Average actual redeemed value per recognised customer in the period; `null` when undefined or when any value is unknown. */
export function averageValueCents(valid, { start, end }, recognised) {
  if (!recognised) return null;
  let sum = 0;
  for (const r of valid) {
    const t = new Date(r.redeemed_at).getTime();
    if (t < start.getTime() || t >= end.getTime()) continue;
    const v = redemptionValueCents(r);
    if (v == null) return null;
    sum += v;
  }
  return Math.round(sum / recognised);
}

/**
 * Names shown to the business for its own recognised customers (client answer 21 Dec: names and transaction history visible
 * independently of the contact list; marketing consent stays separate). Only the account name; no email or other personal data.
 */
async function customerNames(profileIds) {
  if (!profileIds.length) return new Map();
  const rows = await fetchAllRowsIn('id', profileIds, () => supabaseAdmin.from('profiles').select('id, name'));
  return new Map(rows.filter((r) => typeof r.name === 'string' && r.name.trim()).map((r) => [r.id, r.name.trim()]));
}

/** Q03 aggregate with the privacy thresholds; never an individual answer. */
export async function summariseFeedback(locationId, { start, end }) {
  let rows;
  try {
    rows = await fetchAllRows(() => supabaseAdmin.from('lg_return_feedback')
      .select('id, customer_id, gift_instance_id, would_return, would_give, created_at')
      .eq('location_id', locationId)
      .gte('created_at', start.toISOString())
      .lt('created_at', end.toISOString()));
  } catch (error) {
    if (schemaMissing(error)) return { status: 'insufficient' };
    throw error;
  }
  const reversed = await reversedInstanceIds(rows.map((r) => r.gift_instance_id));
  const latest = new Map();
  for (const r of rows) {
    if (reversed.has(r.gift_instance_id)) continue;
    const t = new Date(r.created_at).getTime();
    if (t < start.getTime() || t >= end.getTime()) continue;
    const prev = latest.get(r.customer_id);
    if (!prev || String(r.created_at) > String(prev.created_at)) latest.set(r.customer_id, r);
  }
  const respondents = latest.size;
  if (respondents < MIN_RESPONDENTS) return { status: 'insufficient' };
  const answers = [...latest.values()];
  const metrics = [
    { key: 'would_return', count: answers.filter((a) => a.would_return).length },
    { key: 'would_give', count: answers.filter((a) => a.would_give).length },
  ].filter((m) => m.count >= MIN_CELL && respondents - m.count >= MIN_CELL);
  if (!metrics.length) return { status: 'insufficient' };
  return { status: 'ok', respondents, metrics };
}

export async function getCustomersOverview(locationId, { period, sort, now = new Date() } = {}) {
  const range = periodRange(period, now);
  const [valid, feedback, contacts, location] = await Promise.all([
    loadRecognisedRedemptions(locationId, range),
    summariseFeedback(locationId, range),
    listActiveContacts(locationId),
    supabaseAdmin.from('locations').select('timezone').eq('id', locationId).maybeSingle().then((r) => r.data),
  ]);
  const sortKey = SORTS.includes(sort) ? sort : 'recent';
  let counts = { available: false };
  let activity = { available: false, sort: sortKey, items: [] };
  if (valid) {
    counts = countFrom(valid, range);
    counts.returning_pct = counts.recognised ? Math.round((counts.returning / counts.recognised) * 1000) / 10 : null;
    counts.avg_value_cents = averageValueCents(valid, range, counts.recognised);
    const ranked = rankCustomers(valid, range, sortKey, { locationId, limit: TOP_N });
    const names = await customerNames(ranked.map((c) => c.id)); // only the rows shown
    activity = { available: true, sort: sortKey, items: activityItems(ranked, names) };
  }
  return {
    period: range.period,
    range: { start: range.start.toISOString(), end: range.end.toISOString() },
    timezone: location?.timezone || TZ,
    counts,
    activity,
    feedback,
    contacts,
  };
}
