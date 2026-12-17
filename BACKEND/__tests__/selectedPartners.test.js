/**
 * Selected Partners (client brief 15 Dec 2026, V3): offer pricing, Admin assignment at approval, Step 4 checkout amount and
 * terms, payment validation + price lock, reissue before payment, the offer / reminder emails, and the report maths.
 * Run: node --test --experimental-test-module-mocks __tests__/selectedPartners.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
process.env.MOLLIE_API_ACCESS_TOKEN ??= 'stub';
process.env.RESEND_API_KEY ??= 're_stub';
process.env.LG_BUSINESS_APP_URL = 'https://business.example.test';
process.env.WEBHOOK_URL = 'https://api.example.test';
delete process.env.LG_MOLLIE_API_KEY;
delete process.env.MOLLIE_CONNECT_SWITCH_AT;

// ── in-memory database ──────────────────────────────────────────────────────
const db = {};
let seq = 0;
const table = (t) => (db[t] ??= []);
const pick = (row, cols) => row;

class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.lim = null; this.ord = null; }
  select() { this.returning = true; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  neq(c, v) { this.f.push((r) => r[c] !== v); return this; }
  in(c, vs) { this.f.push((r) => vs.includes(r[c])); return this; }
  gt(c, v) { this.f.push((r) => r[c] > v); return this; }
  gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  lt(c, v) { this.f.push((r) => r[c] < v); return this; }
  order(c, o = {}) { this.ord = { c, asc: o.ascending !== false }; return this; }
  limit(n) { this.lim = n; return this; }
  range() { return this; }
  insert(row) { this.op = 'insert'; this.row = row; return this; }
  update(row) { this.op = 'update'; this.row = row; return this; }
  upsert(row, opts = {}) { this.op = 'upsert'; this.row = row; this.opts = opts; return this; }
  delete() { this.op = 'delete'; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  rows() {
    let rows = table(this.t).filter((r) => this.f.every((fn) => fn(r)));
    if (this.ord) rows = [...rows].sort((a, b) => (a[this.ord.c] > b[this.ord.c] ? 1 : -1) * (this.ord.asc ? 1 : -1));
    if (this.lim != null) rows = rows.slice(0, this.lim);
    return rows;
  }
  run() {
    const out = (rows) => ({ data: this.one ? rows[0] ?? null : rows, error: null });
    if (this.op === 'insert') {
      const rows = (Array.isArray(this.row) ? this.row : [this.row]).map((r) => ({ id: `id-${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...r }));
      table(this.t).push(...rows);
      return out(rows);
    }
    if (this.op === 'upsert') {
      const keys = (this.opts.onConflict ?? 'id').split(',');
      const existing = table(this.t).find((r) => keys.every((k) => r[k] === this.row[k]));
      if (existing) {
        if (!this.opts.ignoreDuplicates) Object.assign(existing, this.row);
        return out(this.opts.ignoreDuplicates ? [] : [existing]);
      }
      const row = { id: `id-${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), attempts: 0, resent_count: 0, ...this.row };
      table(this.t).push(row);
      return out([row]);
    }
    if (this.op === 'update') {
      const rows = this.rows();
      for (const r of rows) Object.assign(r, this.row);
      return out(rows);
    }
    if (this.op === 'delete') {
      const rows = this.rows();
      db[this.t] = table(this.t).filter((r) => !rows.includes(r));
      return out(rows);
    }
    return out(this.rows().map((r) => pick(r)));
  }
  then(res, rej) { return Promise.resolve(this.run()).then(res, rej); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t), rpc: async () => ({ data: null, error: null }) } });

// ── Mollie + Resend fakes ───────────────────────────────────────────────────
const mollie = { payments: [], subscriptions: [], subscriptionUpdates: [], cancelled: [], statuses: {} };
const fakeMollie = {
  customers: { get: async (id) => ({ id }), create: async () => ({ id: 'cst_1' }) },
  payments: {
    create: async (p) => { const id = `tr_${mollie.payments.length + 1}`; mollie.payments.push({ id, ...p }); mollie.statuses[id] = 'open'; return { id, _links: { checkout: { href: `https://mollie.test/${id}` } } }; },
    get: async (id) => ({ id, status: mollie.statuses[id] ?? 'open' }),
    cancel: async (id) => { mollie.cancelled.push(id); mollie.statuses[id] = 'canceled'; return {}; },
  },
  customerSubscriptions: {
    create: async (s) => { mollie.subscriptions.push(s); return { id: `sub_${mollie.subscriptions.length}` }; },
    update: async (id, s) => { mollie.subscriptionUpdates.push({ id, ...s }); return { id, ...s }; },
    cancel: async () => ({}),
  },
};
mock.module('../lib/mollie.js', { defaultExport: fakeMollie });

const sentEmails = [];
mock.module('resend', { namedExports: { Resend: class { constructor() { this.emails = { send: async (m) => { sentEmails.push(m); return { data: { id: `msg_${sentEmails.length}` }, error: null }; } }; } } } });

const offerSvc = await import('../services/selectedPartnerOffer.service.js');
const emailSvc = await import('../services/selectedPartnerEmails.service.js');
const { approveOnboarding, reissuePartnerOffer } = await import('../services/admin.partners.service.js');
const { startPlanSelection, cancelSubscription } = await import('../services/lg.subscription.service.js');
const { startTermAtGoLive } = await import('../services/lg.subscriptionRenewal.service.js');
const { handleLgSubscriptionWebhook } = await import('../controllers/lg.subscription.webhook.controller.js');
const { summariseGroup, reportRowsToCsv } = await import('../services/admin.selectedPartners.service.js');
const { buildSelectedOfferEmail } = await import('../lib/email.js');

const P = 'partner-1';
function seedReviewedBusiness({ locale = 'nl', name = 'Anna de Vries' } = {}) {
  for (const k of Object.keys(db)) delete db[k];
  sentEmails.length = 0; mollie.payments.length = 0; mollie.subscriptions.length = 0; mollie.subscriptionUpdates.length = 0; mollie.cancelled.length = 0;
  table('partners').push({ id: P, name, email: 'anna@zaak.test', locale, onboarding_status: 'in_review', phone_verified: true, in_person_verified: false, onboarding_gift_id: 'g1', profile_id: null });
  table('locations').push({ id: 'loc-1', partner_id: P, name: 'Bloemenzaak Anna', created_at: '2026-12-01T00:00:00Z', images: [] });
  table('gifts').push({ id: 'g1', type: 'value', title_nl: 'Cadeaubon', title_en: 'Gift card', translation_checked_at: '2026-12-01T00:00:00Z' });
  table('gift_give_category').push({ gift_id: 'g1', category_id: 'c1' });
  table('main_categories').push({ id: 'c1', is_active: true });
  table('partner_onboarding_reviews').push({ id: 'rev-1', partner_id: P, revision: 1, status: 'in_review' });
}
beforeEach(() => seedReviewedBusiness());

test('pricing: the four offers have the exact net, VAT and total from the brief', () => {
  const rows = offerSvc.OFFER_FREE_MONTHS.map((m) => offerSvc.computeOffer(m));
  assert.deepEqual(rows.map((r) => [r.free_months, r.annual_fee_cents, r.vat_cents, r.total_cents]), [
    [0, 9900, 2079, 11979],
    [3, 7425, 1559, 8984],
    [6, 4950, 1040, 5990],
    [9, 2475, 520, 2995],
  ]);
  assert.throws(() => offerSvc.computeOffer(5), /Unknown offer/);
  assert.equal(offerSvc.offerIsConsistent({ ...rows[3], currency: 'EUR' }), true);
  assert.equal(offerSvc.offerIsConsistent({ ...rows[3], total_cents: 100, currency: 'EUR' }), false);
});

test('approval with a Selected offer: snapshot saved, personal offer email sent (NL), no standard approval email', async () => {
  const res = await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 9, reason: 'Sterke zaak in centrum' } });
  assert.equal(res.data.onboarding_status, 'approved_awaiting_payment');
  assert.equal(res.data.offer.free_months, 9);
  const offers = table('partner_offers');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].total_cents, 2995);
  assert.equal(offers[0].assigned_by, 'admin-1');
  assert.ok(table('audit_events').some((e) => e.action === 'partner_offer_assigned' && e.metadata.free_months === 9 && e.reason === 'Sterke zaak in centrum'));
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, 'Je zaak is goedgekeurd – jouw persoonlijke LocalGifts-aanbod');
  assert.match(sentEmails[0].html, /Hallo Anna,/);
  assert.match(sentEmails[0].html, /Bloemenzaak Anna is goedgekeurd/);
  assert.match(sentEmails[0].html, /9 maanden gratis en betaalt slechts €24,75 per jaar excl\. btw/);
  assert.match(sentEmails[0].html, /business\.example\.test\/business\/onboarding\/activate/);
  assert.doesNotMatch(sentEmails[0].html, /2995|29,95/, 'the email never states the payable total or carries a price parameter');
  const log = table('partner_offer_emails');
  assert.equal(log.length, 1);
  assert.equal(log[0].status, 'sent');
});

test('approval without a choice = Standard, never a discount; Standard gets no Selected email', async () => {
  const res = await approveOnboarding(P, 'admin-1', {});
  assert.equal(res.data.offer.free_months, 0);
  assert.equal(res.data.offer.selected_partner, false);
  assert.equal(table('partner_offer_emails').length, 0);
  assert.ok(!sentEmails.some((m) => /persoonlijke/.test(m.subject)));
});

test('an invalid offer blocks the approval without writing anything', async () => {
  const res = await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 5 } });
  assert.equal(res.error, 'invalid_offer');
  assert.equal(table('partners')[0].onboarding_status, 'in_review');
  assert.equal(table('partner_offers').length, 0);
});

test('Step 4: Selected offer charges the total incl. VAT, needs the terms accepted, and binds the offer to the payment', async () => {
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 9 } });
  await assert.rejects(() => startPlanSelection({ partnerId: P, planType: 'regular' }), (e) => e.code === 'terms_not_accepted' && e.status === 400);
  const { checkoutUrl } = await startPlanSelection({ partnerId: P, planType: 'regular', termsAccepted: true });
  assert.match(checkoutUrl, /mollie\.test/);
  const pay = mollie.payments.at(-1);
  assert.deepEqual(pay.amount, { currency: 'EUR', value: '29.95' });
  assert.equal(pay.metadata.offerId, table('partner_offers')[0].id);
  assert.equal(pay.metadata.planType, 'day_one');
  const attempt = table('lg_subscription_attempts').at(-1);
  assert.equal(attempt.offer_id, table('partner_offers')[0].id);
  assert.ok(attempt.terms_accepted_at);
});

test('Step 4: Standard is EUR 99 excl. VAT, so EUR 119.79 is charged (no terms checkbox required)', async () => {
  await approveOnboarding(P, 'admin-1', {});
  await startPlanSelection({ partnerId: P, planType: 'day_one' });
  assert.deepEqual(mollie.payments.at(-1).amount, { currency: 'EUR', value: '119.79' });
  assert.equal(mollie.payments.at(-1).metadata.priceCents, 11979);
  assert.equal(mollie.payments.at(-1).metadata.offerId, undefined);
});

test('Step 4: an inconsistent snapshot blocks payment and alerts Admin', async () => {
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 6 } });
  table('partner_offers')[0].total_cents = 100;
  await assert.rejects(() => startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true }), (e) => e.code === 'offer_inconsistent' && e.status === 409);
  assert.ok(table('audit_events').some((e) => e.action === 'partner_offer_alert' && e.metadata.problem === 'inconsistent_snapshot'));
  assert.equal(mollie.payments.length, 0);
});

test('payment webhook: the paid offer is locked onto the subscription and renews at the same amount', async () => {
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 3 } });
  await startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true });
  const pay = mollie.payments.at(-1);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: pay.metadata, molliePaymentId: pay.id });
  const sub = table('lg_subscriptions')[0];
  assert.equal(sub.price_cents, 8984);
  assert.equal(sub.annual_fee_cents, 7425);
  assert.equal(sub.free_months, 3);
  assert.equal(sub.offer_id, table('partner_offers')[0].id);
  assert.equal(table('partner_offers')[0].status, 'paid');
  assert.ok(table('partner_offers')[0].locked_at);
  assert.equal(table('partners')[0].onboarding_status, 'paid_awaiting_activation');
  // The 12 months start at Go Live (client 17 Dec 2026): no renewal is scheduled at payment.
  assert.equal(mollie.subscriptions.length, 0);
  // A duplicate delivery changes nothing.
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: pay.metadata, molliePaymentId: pay.id });
  assert.equal(mollie.subscriptions.length, 0);
  assert.equal(table('lg_billing_invoices').length, 1);
  // Go Live: the term restarts and the renewal (same amount) starts one year after Go Live.
  table('partners')[0].onboarding_status = 'live';
  const goLive = new Date('2027-02-10T10:00:00Z');
  const term = await startTermAtGoLive(P, goLive);
  assert.equal(term.ok, true);
  assert.equal(sub.billing_start_date, goLive.toISOString());
  assert.equal(sub.current_period_end, '2028-02-10T10:00:00.000Z');
  assert.equal(mollie.subscriptions.length, 1);
  assert.deepEqual(mollie.subscriptions[0].amount, { currency: 'EUR', value: '89.84' });
  assert.equal(mollie.subscriptions[0].interval, '12 months');
  assert.equal(mollie.subscriptions[0].startDate, '2028-02-10');
  assert.equal(sub.mollie_subscription_id, 'sub_1');
  // A late repeat of the first payment after Go Live does not move the year back to the payment date.
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: pay.metadata, molliePaymentId: pay.id });
  assert.equal(sub.current_period_end, '2028-02-10T10:00:00.000Z');
  assert.equal(mollie.subscriptions.length, 1);
  table('partners')[0].onboarding_status = 'paid_awaiting_activation';
  // After payment the offer cannot be reissued.
  table('partners')[0].onboarding_status = 'approved_awaiting_payment';
  assert.equal((await reissuePartnerOffer(P, 'admin-1', { freeMonths: 9 })).error, 'already_paid');
});

test('reissue before payment: old open payment cancelled, new version, corrected email; a late payment for the old offer is held', async () => {
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 6 } });
  await startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true });
  const oldPay = mollie.payments.at(-1);
  sentEmails.length = 0;

  const res = await reissuePartnerOffer(P, 'admin-1', { freeMonths: 9, reason: 'Correctie' });
  assert.equal(res.data.free_months, 9);
  assert.equal(res.data.version, 2);
  assert.deepEqual(mollie.cancelled, [oldPay.id]);
  assert.equal(table('partner_offers').find((o) => o.version === 1).status, 'superseded');
  assert.equal(sentEmails.length, 1);
  assert.match(sentEmails[0].html, /9 maanden gratis/);
  assert.ok(table('audit_events').some((e) => e.action === 'partner_offer_reissued' && e.metadata.previous_free_months === 6));

  await handleLgSubscriptionWebhook({ status: 'paid', metadata: oldPay.metadata, molliePaymentId: oldPay.id });
  assert.equal(table('lg_subscriptions').length, 0, 'no activation for a superseded offer');
  assert.equal(table('lg_subscription_attempts').find((a) => a.mollie_payment_id === oldPay.id).status, 'held');
  assert.ok(table('audit_events').some((e) => e.action === 'partner_offer_alert' && e.metadata.problem === 'payment_for_inactive_offer'));
});

test('reissue is refused while Mollie is still processing a payment', async () => {
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 6 } });
  await startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true });
  mollie.statuses[mollie.payments.at(-1).id] = 'pending';
  assert.equal((await reissuePartnerOffer(P, 'admin-1', { freeMonths: 3 })).error, 'payment_in_progress');
  assert.equal(table('partner_offers').length, 1);
});

test('reminders: timing, switch-off, one reminder when both are due, stop once paid', async () => {
  const s = emailSvc.normaliseReminderSettings({});
  const h = 3600 * 1000;
  assert.deepEqual(emailSvc.dueReminderKinds(new Date(Date.now() - 47 * h), s), []);
  assert.deepEqual(emailSvc.dueReminderKinds(new Date(Date.now() - 49 * h), s), ['reminder_1']);
  assert.deepEqual(emailSvc.dueReminderKinds(new Date(Date.now() - 170 * h), s), ['reminder_1', 'reminder_2']);
  assert.deepEqual(emailSvc.dueReminderKinds(new Date(Date.now() - 170 * h), { ...s, enabled: false }), []);

  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 9 } });
  const offer = table('partner_offers')[0];
  sentEmails.length = 0;
  offer.approved_at = new Date(Date.now() - 49 * h).toISOString();
  await emailSvc.runSelectedPartnerEmails();
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, 'Jouw persoonlijke LocalGifts-aanbod staat klaar');
  await emailSvc.runSelectedPartnerEmails();
  assert.equal(sentEmails.length, 1, 'deduplicated per offer version + reminder number');

  offer.approved_at = new Date(Date.now() - 170 * h).toISOString();
  table('partners')[0].onboarding_status = 'paid_awaiting_activation';
  await emailSvc.runSelectedPartnerEmails();
  assert.equal(sentEmails.length, 1, 'no reminder after payment');
  assert.equal(table('partner_offer_emails').find((e) => e.kind === 'reminder_2').status, 'skipped');

  table('site_settings').push({ key: 'selected_partner_reminders', value: { enabled: false } });
  assert.equal((await emailSvc.getReminderSettings()).enabled, false);
});

test('emails: EN copy, missing first name falls back to "Hi,", missing business name blocks the send', async () => {
  const en = buildSelectedOfferEmail({ kind: 'approval', locale: 'en', firstName: '', businessName: 'Flower Shop', freeMonths: 6, annualFeeCents: 4950, ctaUrl: 'https://x.test' });
  assert.equal(en.subject, 'Your business is approved – your personal LocalGifts offer');
  assert.match(en.html, /Hi,/);
  assert.match(en.html, /Enjoy 6 months free and pay just €49\.50 per year excl\. VAT/);
  assert.match(en.html, /View my personal offer/);

  db.locations = [];
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 3 } });
  assert.equal(sentEmails.length, 0);
  assert.equal(table('partner_offer_emails')[0].status, 'failed');
  assert.ok(table('audit_events').some((e) => e.action === 'partner_offer_alert' && e.metadata.problem === 'email_missing_data'));
  assert.equal(table('partners')[0].onboarding_status, 'approved_awaiting_payment', 'an email problem never undoes the approval');
});

test('report maths: rates with counts, n/a for zero denominators, 30-day observation window', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const day = 86400000;
  const m = (id, extra) => ({ partner_id: id, offer: { free_months: 9, annual_fee_cents: 2475 }, approved_at: now - 60 * day, paid_at: null, live_at: null, subscription: null, ...extra });
  const members = [
    m('a', { paid_at: now - 55 * day, live_at: now - 50 * day }),
    m('b', { paid_at: now - 20 * day, live_at: now - 10 * day }),
    m('c'),
  ];
  const salesByPartner = new Map([['a', [{ qualifying: true, refunded: false, created_at: now - 40 * day, gmv_cents: 5000, refunded_cents: 0, fee_cents: 199 }]]]);
  const r = summariseGroup(members, { salesByPartner, invoicesByPartner: new Map(), now, from: null, to: null });
  assert.deepEqual(r.approval_to_payment, { count: 2, of: 3, rate: 66.7 });
  assert.equal(r.payment_to_live.rate, 100);
  assert.deepEqual(r.live_to_first_sale, { count: 1, of: 1, rate: 100 }, 'b is excluded: 30 days not yet elapsed');
  assert.deepEqual(r.renewal, { count: 0, of: 0, rate: null });
  assert.equal(r.financial.fee_revenue_net_cents, 164);
  assert.equal(r.financial.known_costs_cents, null);
  assert.equal(r.financial.annual_fee_reduction_cents, 2 * 7425);
  assert.equal(reportRowsToCsv([{ business_name: '=HYPERLINK("x")', region: 'Haarlem', free_months: 9, annual_fee_cents: 2475, approved_at: 'a', paid_at: null, live_at: null, onboarding_status: 'x', qualifying_sales: 0 }]).split('\n')[1].startsWith(`"'=HYPERLINK`), true);
});

test('Step 4: a held payment shows until Admin approves a new offer after it, then the offer is payable again', async () => {
  const { getMySubscription } = await import('../controllers/business.subscription.controller.js');
  const call = async () => {
    let body;
    await getMySubscription({ partner: { partnerId: P } }, { status: () => ({ json: (b) => { body = b; } }) });
    return body;
  };
  await approveOnboarding(P, 'admin-1', { offer: { freeMonths: 6 } });
  await startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true });
  const oldPay = mollie.payments.at(-1);
  mollie.statuses[oldPay.id] = 'paid';
  // The offer changed under the open payment (race the reissue guard cannot see): the payment is for version 1.
  table('partner_offers').find((o) => o.version === 1).status = 'superseded';
  table('partner_offers').push({ ...table('partner_offers').find((o) => o.version === 1), id: 'offer-v2', version: 2, status: 'approved', approved_at: '2026-01-01T00:00:00Z' });
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: oldPay.metadata, molliePaymentId: oldPay.id });
  const held = table('lg_subscription_attempts').find((a) => a.mollie_payment_id === oldPay.id);
  assert.equal(held.status, 'held');
  held.updated_at = '2026-06-01T00:00:00Z';

  assert.equal((await call()).latest_attempt?.status, 'held', 'held screen while Admin has not acted');
  table('partner_offers').find((o) => o.id === 'offer-v2').approved_at = '2026-07-01T00:00:00Z';
  const after = await call();
  assert.equal(after.latest_attempt, null, 'a newer offer releases Step 4');
  assert.equal(after.offer.version, 2);
});

test('Go Live: a subscription paid before this rule (renewal already at Mollie) has its renewal moved to one year after Go Live', async () => {
  table('partners')[0].onboarding_status = 'live';
  table('lg_subscriptions').push({ id: 'sub-row', partner_id: P, status: 'active', price_cents: 11979, plan_type: 'day_one', mollie_customer_id: 'cst_1', mollie_subscription_id: 'sub_old', cancel_at_period_end: false, billing_start_date: '2027-01-01T00:00:00Z', current_period_end: '2028-01-01T00:00:00Z' });
  const r = await startTermAtGoLive(P, new Date('2027-03-01T09:00:00Z'));
  assert.equal(r.moved, true);
  assert.deepEqual(mollie.subscriptionUpdates, [{ id: 'sub_old', customerId: 'cst_1', startDate: '2028-03-01' }]);
  assert.equal(mollie.subscriptions.length, 0);
  assert.equal(table('lg_subscriptions')[0].current_period_end, '2028-03-01T09:00:00.000Z');
});

test('cancelled before Go Live: no renewal is ever created, access runs to the end of the term', async () => {
  await approveOnboarding(P, 'admin-1', {});
  await startPlanSelection({ partnerId: P, planType: 'day_one' });
  const pay = mollie.payments.at(-1);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: pay.metadata, molliePaymentId: pay.id });
  const cancelled = await cancelSubscription(P, null);
  assert.equal(cancelled.access_active, true);
  table('partners')[0].onboarding_status = 'live';
  const r = await startTermAtGoLive(P, new Date());
  assert.equal(r.skipped, 'cancelled');
  assert.equal(mollie.subscriptions.length, 0);
});

test('rejoining after the subscription ended: Standard by default, an Admin-assigned offer when there is one', async () => {
  table('partners')[0].onboarding_status = 'live';
  table('lg_subscriptions').push({ id: 'sub-row', partner_id: P, status: 'expired', price_cents: 8984, plan_type: 'day_one', mollie_customer_id: 'cst_1', mollie_subscription_id: 'sub_old', cancel_at_period_end: true, current_period_end: '2026-01-01T00:00:00Z', offer_id: 'old-offer', free_months: 3 });
  // Default: the Standard rate incl. VAT, no old benefit.
  await startPlanSelection({ partnerId: P, planType: 'day_one' });
  assert.deepEqual(mollie.payments.at(-1).amount, { currency: 'EUR', value: '119.79' });
  assert.equal(mollie.payments.at(-1).metadata.offerId, undefined);
  // Admin assigns a new 6-months-free offer to the lapsed business; no offer email (it pays on its plan page).
  const assigned = await reissuePartnerOffer(P, 'admin-1', { freeMonths: 6 });
  assert.equal(assigned.data.free_months, 6);
  assert.equal(sentEmails.length, 0);
  await assert.rejects(() => startPlanSelection({ partnerId: P, planType: 'day_one' }), (e) => e.code === 'terms_not_accepted');
  await startPlanSelection({ partnerId: P, planType: 'day_one', termsAccepted: true });
  assert.deepEqual(mollie.payments.at(-1).amount, { currency: 'EUR', value: '59.90' });
  // Paid: a live business starts its year at payment; renewal one year later at the new rate.
  const pay = mollie.payments.at(-1);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: pay.metadata, molliePaymentId: pay.id });
  const sub = table('lg_subscriptions')[0];
  assert.equal(sub.price_cents, 5990);
  assert.equal(sub.free_months, 6);
  assert.equal(mollie.subscriptions.length, 1);
  assert.equal(mollie.subscriptions[0].startDate, sub.current_period_end.slice(0, 10));
  assert.equal(sub.mollie_subscription_id, 'sub_1');
});

test('an offer cannot be assigned while the subscription is still active (the locked rate stays)', async () => {
  table('partners')[0].onboarding_status = 'live';
  table('lg_subscriptions').push({ id: 'sub-row', partner_id: P, status: 'cancelled', cancel_at_period_end: true, current_period_end: new Date(Date.now() + 30 * 86400000).toISOString() });
  assert.equal((await reissuePartnerOffer(P, 'admin-1', { freeMonths: 6 })).error, 'subscription_active');
});
