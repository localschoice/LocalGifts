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

/** @returns {Promise<{available: boolean, recognised?: number, new?: number, returning?: number}>} */
export async function countCustomers(locationId, { start, end }) {
  let rows;
  try {
    rows = await fetchAllRows(() => supabaseAdmin.from('gift_redemptions')
      .select('id, gift_instance_id, verified_redeemer_profile_id, redeemed_at')
      .eq('location_id', locationId).eq('result', 'success')
      .not('verified_redeemer_profile_id', 'is', null)
      .lt('redeemed_at', end.toISOString()));
  } catch (error) {
    if (schemaMissing(error)) return { available: false };
    throw error;
  }
  const endMs = end.getTime();
  const startMs = start.getTime();
  const reversed = await reversedInstanceIds(rows.map((r) => r.gift_instance_id));
  const valid = rows.filter((r) => r.verified_redeemer_profile_id && !reversed.has(r.gift_instance_id) && new Date(r.redeemed_at).getTime() < endMs);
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

export async function getCustomersOverview(locationId, { period, now = new Date() } = {}) {
  const range = periodRange(period, now);
  const [counts, feedback, contacts] = await Promise.all([
    countCustomers(locationId, range),
    summariseFeedback(locationId, range),
    listActiveContacts(locationId),
  ]);
  return {
    period: range.period,
    range: { start: range.start.toISOString(), end: range.end.toISOString() },
    counts,
    feedback,
    contacts,
  };
}
