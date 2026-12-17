/**
 * services/admin.selectedPartners.service.js
 *
 * Selected Partners, Admin side (client brief 15 Dec 2026, V3):
 *   - per-business offer detail (versions + email log) for the review page
 *   - follow-up queue (page 8): paid but not live after 48 hours, live without a qualifying sale after 30 days
 *   - conversion & financial report (page 7), grouped by assigned offer (0/3/6/9), approval cohort (month) and region
 *
 * Read-only. A "qualifying sale" is a Gift sale with a confirmed payment that was not refunded or cancelled, at a location
 * that is not a "[SMOKE TEST]" fixture. While the platform runs on Mollie test mode every sale is a test payment; the report
 * shows them so it can be checked, and says so.
 */
import { computeAccessActive } from './lg.subscription.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listOffers, presentOffer, STANDARD_ANNUAL_FEE_CENTS } from './selectedPartnerOffer.service.js';
import { listOfferEmails, getReminderSettings } from './selectedPartnerEmails.service.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

const DAY = 24 * 3600 * 1000;
const SALE_STATUSES_EXCLUDED = ['refunded', 'cancelled'];
const TEST_NAME = /\[smoke test\]/i;

export async function getPartnerOfferDetail(partnerId) {
  const [offers, emails, settings] = await Promise.all([listOffers(partnerId), listOfferEmails(partnerId), getReminderSettings()]);
  const current = offers.find((o) => o.status === 'approved') ?? null;
  const paid = offers.find((o) => o.status === 'paid') ?? null;
  // Who may get a (new) offer now: an approved business before payment, or a live business whose subscription ended
  // (client decision 17 Dec 2026: rejoining is Standard by default, Admin may assign a new offer).
  const [{ data: partner }, { data: sub }] = await Promise.all([
    supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle(),
    supabaseAdmin.from('lg_subscriptions').select('status, current_period_end').eq('partner_id', partnerId).maybeSingle(),
  ]);
  const access = !!sub && computeAccessActive(sub);
  const rejoin = partner?.onboarding_status === 'live' && !!sub && !access;
  const canAssign = (partner?.onboarding_status === 'approved_awaiting_payment' && !access) || rejoin;
  return {
    can_assign: canAssign,
    rejoin,
    current: presentOffer(current),
    paid: presentOffer(paid),
    versions: offers.map((o) => ({ ...presentOffer(o), reason: o.reason, assigned_by: o.assigned_by, assigned_at: o.assigned_at })),
    emails,
    reminder_settings: settings,
  };
}

// ── shared data load ────────────────────────────────────────────────────────

/** Every business that got an offer, with its effective offer (latest version), region, subscription and activation time. */
async function loadOfferCohort() {
  const offers = await fetchAllRows(() => supabaseAdmin.from('partner_offers').select('id, partner_id, version, free_months, annual_fee_cents, vat_cents, total_cents, status, approved_at, assigned_at'));
  const byPartner = new Map();
  for (const o of offers) {
    const prev = byPartner.get(o.partner_id);
    if (!prev || o.version > prev.version) byPartner.set(o.partner_id, o);
  }
  // The approval cohort is the first approval, not a later reissue.
  const firstApproval = new Map();
  for (const o of offers) {
    const t = new Date(o.approved_at).getTime();
    if (!firstApproval.has(o.partner_id) || t < firstApproval.get(o.partner_id)) firstApproval.set(o.partner_id, t);
  }
  const partnerIds = [...byPartner.keys()];
  if (!partnerIds.length) return [];

  const chunks = (arr, n = 200) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  const partners = []; const locations = []; const subs = []; const activations = [];
  for (const ids of chunks(partnerIds)) {
    const [p, l, s, a] = await Promise.all([
      supabaseAdmin.from('partners').select('id, name, email, onboarding_status').in('id', ids),
      supabaseAdmin.from('locations').select('id, partner_id, name, created_at, city:cities(name, area:areas(name))').in('partner_id', ids),
      supabaseAdmin.from('lg_subscriptions').select('id, partner_id, status, billing_start_date, current_period_end, price_cents, annual_fee_cents, vat_cents, offer_id').in('partner_id', ids),
      supabaseAdmin.from('audit_events').select('partner_id, created_at').eq('action', 'onboarding_activated').in('partner_id', ids),
    ]);
    for (const r of [p, l, s, a]) if (r.error) throw r.error;
    partners.push(...p.data); locations.push(...l.data); subs.push(...s.data); activations.push(...a.data);
  }
  const partnerById = new Map(partners.map((p) => [p.id, p]));
  const subByPartner = new Map(subs.map((s) => [s.partner_id, s]));
  const activatedAt = new Map();
  for (const a of activations) {
    const t = new Date(a.created_at).getTime();
    if (!activatedAt.has(a.partner_id) || t < activatedAt.get(a.partner_id)) activatedAt.set(a.partner_id, t);
  }
  const locsByPartner = new Map();
  for (const l of locations) locsByPartner.set(l.partner_id, [...(locsByPartner.get(l.partner_id) ?? []), l]);

  return partnerIds.map((pid) => {
    const offer = byPartner.get(pid);
    const partner = partnerById.get(pid) ?? {};
    const locs = (locsByPartner.get(pid) ?? []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const sub = subByPartner.get(pid) ?? null;
    const approvedAt = firstApproval.get(pid);
    const paidAt = sub?.billing_start_date && new Date(sub.billing_start_date).getTime() >= approvedAt - DAY ? new Date(sub.billing_start_date).getTime() : null;
    return {
      partner_id: pid,
      partner_name: partner.name ?? null,
      business_name: locs[0]?.name ?? partner.name ?? null,
      onboarding_status: partner.onboarding_status ?? null,
      location_ids: locs.map((l) => l.id),
      is_test: locs.some((l) => TEST_NAME.test(l.name ?? '')) || TEST_NAME.test(partner.name ?? ''),
      region: locs[0]?.city?.area?.name ?? null,
      city: locs[0]?.city?.name ?? null,
      offer,
      approved_at: approvedAt,
      paid_at: paidAt,
      live_at: partner.onboarding_status === 'live' ? (activatedAt.get(pid) ?? null) : null,
      subscription: sub,
    };
  });
}

/** Qualifying sales for a set of locations: payment confirmed, not refunded/cancelled. */
async function loadSales(locationIds) {
  if (!locationIds.length) return [];
  const rows = [];
  for (let i = 0; i < locationIds.length; i += 200) {
    const ids = locationIds.slice(i, i + 200);
    const data = await fetchAllRows(() => supabaseAdmin
      .from('gift_instances')
      .select('id, location_id, status, price_paid_cents, refunded_amount_cents, created_at, payment:payments(checkout_intent_id)')
      .in('location_id', ids));
    rows.push(...data);
  }
  const intentIds = [...new Set(rows.map((r) => r.payment?.checkout_intent_id).filter(Boolean))];
  const fees = new Map();
  for (let i = 0; i < intentIds.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('id, service_fee_cents, video_fee_cents').in('id', intentIds.slice(i, i + 200));
    if (error) throw error;
    for (const f of data ?? []) fees.set(f.id, (f.service_fee_cents ?? 0) + (f.video_fee_cents ?? 0));
  }
  return rows.map((r) => ({
    location_id: r.location_id,
    created_at: new Date(r.created_at).getTime(),
    qualifying: !SALE_STATUSES_EXCLUDED.includes(r.status),
    refunded: r.status === 'refunded' || (r.refunded_amount_cents ?? 0) > 0,
    gmv_cents: r.price_paid_cents ?? 0,
    refunded_cents: r.refunded_amount_cents ?? (r.status === 'refunded' ? r.price_paid_cents ?? 0 : 0),
    fee_cents: fees.get(r.payment?.checkout_intent_id) ?? 0,
  }));
}

async function loadInvoices(partnerIds) {
  const rows = [];
  for (let i = 0; i < partnerIds.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('lg_billing_invoices').select('partner_id, subscription_id, amount_cents, status, paid_at').in('partner_id', partnerIds.slice(i, i + 200)).eq('status', 'paid');
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

// ── follow-up queue ─────────────────────────────────────────────────────────

export async function getFollowUpQueue({ now = Date.now(), includeTest = false } = {}) {
  const cohort = (await loadOfferCohort()).filter((c) => includeTest || !c.is_test);
  const sales = await loadSales(cohort.flatMap((c) => c.location_ids));
  const salesByLocation = new Map();
  for (const s of sales) if (s.qualifying) salesByLocation.set(s.location_id, [...(salesByLocation.get(s.location_id) ?? []), s]);
  const lastSale = (c) => Math.max(0, ...c.location_ids.flatMap((id) => (salesByLocation.get(id) ?? []).map((s) => s.created_at)));

  const items = [];
  for (const c of cohort) {
    const base = {
      partner_id: c.partner_id,
      business_name: c.business_name,
      owner: c.partner_name,
      region: c.region,
      offer: presentOffer(c.offer),
      onboarding_status: c.onboarding_status,
    };
    if (c.onboarding_status === 'paid_awaiting_activation' && c.paid_at && now - c.paid_at >= 2 * DAY) {
      items.push({ ...base, reason: 'paid_not_live', since: new Date(c.paid_at).toISOString(), last_activity: new Date(c.paid_at).toISOString() });
    }
    if (c.onboarding_status === 'live' && c.live_at && now - c.live_at >= 30 * DAY && lastSale(c) < c.live_at) {
      items.push({ ...base, reason: 'live_no_sale', since: new Date(c.live_at).toISOString(), last_activity: new Date(c.live_at).toISOString() });
    }
  }
  return items.sort((a, b) => a.since.localeCompare(b.since));
}

// ── conversion & financial report ───────────────────────────────────────────

const rate = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/** Net part of an amount charged incl. VAT under an offer (Standard is charged as-is: its EUR 99 is the net fee). */
function netOfInvoice(invoice, sub) {
  if (sub?.annual_fee_cents && sub?.price_cents && sub.price_cents !== sub.annual_fee_cents) {
    return Math.round((invoice.amount_cents * sub.annual_fee_cents) / sub.price_cents);
  }
  return invoice.amount_cents;
}

export function summariseGroup(members, { salesByPartner, invoicesByPartner, now, from, to }) {
  const approved = members.length;
  const paid = members.filter((m) => m.paid_at).length;
  const live = members.filter((m) => m.live_at).length;
  const toLive = members.filter((m) => m.live_at && m.paid_at).map((m) => (m.live_at - m.paid_at) / DAY);
  const observed30 = members.filter((m) => m.live_at && now - m.live_at >= 30 * DAY);
  const firstSale30 = observed30.filter((m) => (salesByPartner.get(m.partner_id) ?? []).some((s) => s.qualifying && !s.refunded && s.created_at >= m.live_at && s.created_at <= m.live_at + 30 * DAY));
  const active = members.filter((m) => m.live_at && (salesByPartner.get(m.partner_id) ?? []).some((s) => s.qualifying && s.created_at >= now - 30 * DAY));

  // Renewal: subscriptions whose first renewal date fell inside the period (and is not in the future); renewed = a second paid invoice.
  const due = members.filter((m) => {
    const start = m.subscription?.billing_start_date ? new Date(m.subscription.billing_start_date).getTime() : null;
    if (!start) return false;
    const renewal = start + 365 * DAY;
    return renewal <= now && (!from || renewal >= from) && (!to || renewal <= to);
  });
  const renewed = due.filter((m) => (invoicesByPartner.get(m.partner_id) ?? []).length >= 2);

  let subscriptionNet = 0; let feeRevenueNet = 0; let gmv = 0; let refunds = 0;
  for (const m of members) {
    for (const inv of invoicesByPartner.get(m.partner_id) ?? []) subscriptionNet += netOfInvoice(inv, m.subscription);
    for (const s of salesByPartner.get(m.partner_id) ?? []) {
      gmv += s.gmv_cents;
      refunds += s.refunded_cents;
      if (s.qualifying && !s.refunded) feeRevenueNet += Math.round(s.fee_cents / 1.21);
    }
  }

  return {
    approved,
    paid,
    approval_to_payment: { count: paid, of: approved, rate: rate(paid, approved) },
    payment_to_live: { count: live, of: paid, rate: rate(live, paid), avg_days_to_live: toLive.length ? Math.round((toLive.reduce((a, b) => a + b, 0) / toLive.length) * 10) / 10 : null },
    live_to_first_sale: { count: firstSale30.length, of: observed30.length, rate: rate(firstSale30.length, observed30.length) },
    active_last_30_days: { count: active.length, of: live, rate: rate(active.length, live) },
    renewal: { count: renewed.length, of: due.length, rate: rate(renewed.length, due.length) },
    financial: {
      subscription_revenue_net_cents: subscriptionNet,
      fee_revenue_net_cents: feeRevenueNet,
      gift_gmv_cents: gmv,
      refunds_cents: refunds,
      known_costs_cents: null,
      contribution_cents: null,
      // Annual fee given up compared with Standard (EUR 99), for the paid businesses in this group.
      annual_fee_reduction_cents: members.filter((m) => m.paid_at).reduce((sum, m) => sum + (STANDARD_ANNUAL_FEE_CENTS - (m.offer?.annual_fee_cents ?? STANDARD_ANNUAL_FEE_CENTS)), 0),
    },
  };
}

/**
 * @param {object} q
 * @param {string} [q.from] ISO date, approval date from (inclusive)
 * @param {string} [q.to] ISO date, approval date to (inclusive)
 * @param {string} [q.offer] '0' | '3' | '6' | '9' | 'all'
 * @param {string} [q.region] region (area) name, 'all' for every region. Default: the Haarlem region.
 */
export async function getSelectedPartnersReport(q = {}, now = Date.now()) {
  const from = q.from ? new Date(q.from).getTime() : null;
  const to = q.to ? new Date(q.to).getTime() + DAY - 1 : null;
  const all = await loadOfferCohort();
  const regions = [...new Set(all.map((c) => c.region).filter(Boolean))].sort();
  const defaultRegion = regions.find((r) => /haarlem/i.test(r)) ?? 'all';
  const region = q.region ?? defaultRegion;
  const includeTest = q.include_test === 'true' || q.include_test === true;

  const members = all.filter((c) =>
    (includeTest || !c.is_test)
    && (region === 'all' || c.region === region)
    && (!q.offer || q.offer === 'all' || String(c.offer.free_months) === String(q.offer))
    && (!from || c.approved_at >= from)
    && (!to || c.approved_at <= to));

  const sales = await loadSales(members.flatMap((m) => m.location_ids));
  const locToPartner = new Map(members.flatMap((m) => m.location_ids.map((id) => [id, m.partner_id])));
  const salesByPartner = new Map();
  for (const s of sales) {
    const pid = locToPartner.get(s.location_id);
    salesByPartner.set(pid, [...(salesByPartner.get(pid) ?? []), s]);
  }
  const invoices = await loadInvoices(members.map((m) => m.partner_id));
  const invoicesByPartner = new Map();
  for (const inv of invoices) invoicesByPartner.set(inv.partner_id, [...(invoicesByPartner.get(inv.partner_id) ?? []), inv]);
  const ctx = { salesByPartner, invoicesByPartner, now, from, to };

  const group = (keyFn) => {
    const map = new Map();
    for (const m of members) map.set(keyFn(m), [...(map.get(keyFn(m)) ?? []), m]);
    return [...map.entries()].sort(([a], [b]) => String(a).localeCompare(String(b), undefined, { numeric: true })).map(([key, ms]) => ({ key, ...summariseGroup(ms, ctx) }));
  };

  return {
    filters: { from: q.from ?? null, to: q.to ?? null, offer: q.offer ?? 'all', region, include_test: includeTest },
    regions,
    total: summariseGroup(members, ctx),
    by_offer: group((m) => m.offer.free_months),
    by_cohort: group((m) => new Date(m.approved_at).toISOString().slice(0, 7)),
    by_region: group((m) => m.region ?? '—'),
    rows: members.map((m) => ({
      partner_id: m.partner_id,
      business_name: m.business_name,
      region: m.region,
      free_months: m.offer.free_months,
      annual_fee_cents: m.offer.annual_fee_cents,
      approved_at: new Date(m.approved_at).toISOString(),
      paid_at: m.paid_at ? new Date(m.paid_at).toISOString() : null,
      live_at: m.live_at ? new Date(m.live_at).toISOString() : null,
      onboarding_status: m.onboarding_status,
      qualifying_sales: (salesByPartner.get(m.partner_id) ?? []).filter((s) => s.qualifying && !s.refunded).length,
    })),
    notes: {
      costs: 'Acquisition, support and payment costs are not recorded in LocalGifts, so they are shown as unavailable.',
      vat: 'Gift service fees are shown excluding 21% VAT. Selected Partner subscription payments are shown excluding VAT; Standard payments as charged (EUR 99).',
      test_mode: 'While payments run on a Mollie test account, every payment in this report is a test payment.',
    },
  };
}

/** CSV export of the report rows (one line per business). */
export function reportRowsToCsv(rows) {
  const header = ['business', 'region', 'free_months', 'annual_fee_eur', 'approved_at', 'paid_at', 'live_at', 'status', 'qualifying_sales'];
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
  };
  return [header.join(','), ...rows.map((r) => [r.business_name, r.region, r.free_months, (r.annual_fee_cents / 100).toFixed(2), r.approved_at, r.paid_at, r.live_at, r.onboarding_status, r.qualifying_sales].map(cell).join(','))].join('\n');
}
