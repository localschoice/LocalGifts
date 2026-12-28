/**
 * __tests__/helpers/voucherHarness.js
 *
 * Voucher 1.0 tests: an in-memory Supabase that models what the money paths rely on (conditional UPDATEs applied row by row, unique
 * indexes from migrations 205/206, embeds), with Mollie and email mocked. Queries resolve on a later tick, so concurrent calls really
 * interleave. Import this BEFORE any service. Nothing here can reach a network: SUPABASE_URL is a closed local port as a second safety.
 */
import { mock } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
process.env.JWT_SECRET = 'test-secret';
process.env.MOLLIE_API_ACCESS_TOKEN = 'stub';
process.env.LG_FRONTEND_URL = 'https://stub.invalid';
process.env.RESEND_API_KEY = 'stub';

const UNIQUE = {
  gift_instances: [
    { name: 'uq_gift_instances_payment', cols: ['payment_id'] },
    { name: 'uq_gift_instances_gift_code', cols: ['gift_code'] },
    { name: 'uq_gift_instances_redemption_token', cols: ['redemption_token'] },
    { name: 'gift_instances_gift_id_public_key', cols: ['gift_id_public'] },
  ],
  gift_refund_attempts: [{ name: 'uq_gift_refund_attempts_open', cols: ['gift_instance_id'], where: (r) => ['pending', 'failed'].includes(r.status) }],
  gift_change_requests: [{ name: 'uq_gift_change_requests_active', cols: ['gift_id'], where: (r) => ['pending', 'changes_requested'].includes(r.status) }],
  lg_billing_invoices: [{ name: 'uq_lg_billing_invoices_mollie_payment', cols: ['mollie_payment_id'] }],
  gift_reviews: [{ name: 'gift_reviews_gift_instance_id_key', cols: ['gift_instance_id'] }],
  // migration 253 (Google listing links)
  location_google_links: [
    { name: 'location_google_links_place_unique', cols: ['location_id', 'place_id'] },
    { name: 'uq_location_google_links_active', cols: ['location_id'], where: (r) => ['auto', 'approved'].includes(r.status) },
  ],
  // migration 265 (Gift-linked invitations): one invitation per checkout and per Gift
  lg_invitations: [
    { name: 'uq_lg_invitations_checkout_intent', cols: ['checkout_intent_id'] },
    { name: 'uq_lg_invitations_gift_instance', cols: ['gift_instance_id'] },
  ],
  gift_redemptions: [{ name: 'uq_gift_redemptions_offer_once', cols: ['gift_instance_id'], where: (r) => r.result === 'success' && r.balance_after_cents == null }],
  // migration 268: one open (pending / active) email permission per business and email
  lg_contact_consents: [{ name: 'uq_lg_contact_consents_open', cols: ['location_id', 'email'], where: (r) => ['pending', 'active'].includes(r.status) }],
};

export function createDb() {
  const tables = {};
  const rows = (t) => (tables[t] ??= []);
  const find = (t, id) => rows(t).find((r) => r.id === id) ?? null;

  const embed = (table, row) => {
    const out = { ...row };
    if (table === 'gift_instances') {
      out.gift = find('gifts', row.gift_template_id);
      const location = find('locations', row.location_id);
      out.location = location ? { ...location, city: find('cities', location.city_id), partner: find('partners', location.partner_id) ?? null } : null;
      out.payment = find('payments', row.payment_id);
    }
    if (table === 'gifts') {
      const location = find('locations', row.location_id);
      out.location = location ? { ...location, city: find('cities', location.city_id), partner: find('partners', location.partner_id) ?? null } : null;
    }
    if (table === 'locations') out.partner = find('partners', row.partner_id);
    if (table === 'lg_payout_batch_gift_instances' || table === 'lg_payout_batch_card_redemptions') out.batch = find('lg_payout_batches', row.batch_id);
    if (table === 'gift_reviews') {
      const instance = find('gift_instances', row.gift_instance_id);
      out.gift_instance = instance ? embed('gift_instances', instance) : null;
    }
    if (table === 'gift_redemptions') {
      const instance = find('gift_instances', row.gift_instance_id);
      out.gift_instance = instance ? embed('gift_instances', instance) : null;
    }
    return out;
  };

  const violation = (table, candidate, self) => {
    for (const rule of UNIQUE[table] ?? []) {
      if (rule.where && !rule.where(candidate)) continue;
      if (rule.cols.some((c) => candidate[c] == null)) continue;
      const clash = rows(table).some((r) => r !== self && (!rule.where || rule.where(r)) && rule.cols.every((c) => r[c] === candidate[c]));
      if (clash) return { code: '23505', message: `duplicate key value violates unique constraint "${rule.name}"` };
    }
    return null;
  };

  class Query {
    constructor(table) { Object.assign(this, { table, filters: [], op: 'select', one: null, head: false, returning: false }); }
    select(_c, opts) { if (this.op === 'select') this.head = !!opts?.head; this.returning = true; return this; }
    insert(p) { this.op = 'insert'; this.payload = p; return this; }
    update(p) { this.op = 'update'; this.payload = p; return this; }
    upsert(p, opts) { this.op = 'upsert'; this.payload = p; this.conflict = opts?.onConflict; this.ignoreDuplicates = !!opts?.ignoreDuplicates; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
    neq(c, v) { this.filters.push((r) => r[c] !== v); return this; }
    in(c, v) { this.filters.push((r) => v.includes(r[c])); return this; }
    is(c, v) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    not(c, _o, v) { this.filters.push((r) => (r[c] ?? null) !== v); return this; }
    lt(c, v) { this.filters.push((r) => r[c] < v); return this; }
    lte(c, v) { this.filters.push((r) => r[c] <= v); return this; }
    gte(c, v) { this.filters.push((r) => r[c] >= v); return this; }
    gt(c, v) { this.filters.push((r) => r[c] > v); return this; }
    ilike(c, v) { this.filters.push((r) => String(r[c]).toLowerCase() === String(v).toLowerCase()); return this; }
    or() { return this; }
    order(c) { if (c === 'id') this.byId = true; return this; } // other orders are ignored, see `limit` below
    range() { return this; }
    limit(n) { this.max = n; return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    then(resolve, reject) { return new Promise((r) => setImmediate(r)).then(() => this.run()).then(resolve, reject); }
    matches() { return rows(this.table).filter((r) => this.filters.every((f) => f(r))); }
    run() {
      if (db.failNext?.[this.table]?.[this.op]) {
        const error = db.failNext[this.table][this.op];
        delete db.failNext[this.table][this.op];
        return { data: null, error };
      }
      if (this.op === 'insert') {
        const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p) => ({ id: randomUUID(), created_at: new Date().toISOString(), terms_token: this.table === 'gift_instances' ? randomUUID() : undefined, ...p }));
        for (const row of list) {
          const v = violation(this.table, row);
          if (v) return { data: null, error: v };
          rows(this.table).push(row);
        }
        return this.finish(list);
      }
      if (this.op === 'upsert' && this.table === 'idempotent_requests') {
        // INSERT ... ON CONFLICT (command, idempotency_key) DO NOTHING, the claim services/idempotency.service.js makes.
        const cols = this.conflict.split(',');
        const existing = rows(this.table).find((r) => cols.every((c) => r[c] === this.payload[c]));
        if (existing && this.ignoreDuplicates) return { data: [], error: null };
        const row = existing ? Object.assign(existing, this.payload) : { id: randomUUID(), ...this.payload };
        if (!existing) rows(this.table).push(row);
        return { data: [row], error: null };
      }
      if (this.op === 'upsert') {
        const key = this.conflict?.split(',')[0];
        const existing = rows(this.table).find((r) => r[key] === this.payload[key]);
        const row = existing ? Object.assign(existing, this.payload) : { id: randomUUID(), ...this.payload };
        if (!existing) rows(this.table).push(row);
        return this.one ? this.finish([row]) : { data: [this.payload], error: null }; // a real upsert returns the whole row, kept columns included
      }
      if (this.op === 'update') {
        const found = this.matches();
        for (const row of found) {
          const v = violation(this.table, { ...row, ...this.payload }, row);
          if (v) return { data: null, error: v };
          Object.assign(row, this.payload);
        }
        return this.finish(found);
      }
      if (this.op === 'delete') {
        const found = this.matches();
        tables[this.table] = rows(this.table).filter((r) => !found.includes(r));
        return { data: this.returning ? found : null, error: null };
      }
      const found = this.matches();
      if (this.head) return { data: null, count: found.length, error: null };
      if (this.byId) {
        const sorted = [...found].sort((a, b) => (a.id < b.id ? -1 : 1));
        return this.finish(sorted.slice(0, Math.min(this.max ?? Infinity, db.rowCap)));
      }
      return this.finish((this.max ? found.slice(-this.max) : found).slice(0, db.rowCap)); // `order` is ignored, so the newest row, the one a real newest-first limit returns
    }
    finish(list) {
      const data = list.map((r) => embed(this.table, r));
      if (this.one === 'single') return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      if (this.one === 'maybe') return data.length > 1 ? { data: null, error: { code: 'PGRST116', message: 'multiple rows' } } : { data: data[0] ?? null, error: null };
      return { data, error: null };
    }
  }

  // Migration 210's lg_commit_redemption: the guarded UPDATE and the success ledger row in one step (no await in between, so like
  // the real single transaction no other query can interleave). `db.failNext.gift_redemptions.insert` fails the whole call.
  function commitRedemption(a) {
    const failure = db.failNext?.gift_redemptions?.insert;
    if (failure) { delete db.failNext.gift_redemptions.insert; return { data: null, error: failure }; }
    const inst = rows('gift_instances').find((r) => r.id === a.p_instance_id && r.status === a.p_expected_status
      && (r.refund_lock ?? null) === null && (r.balance_cents ?? null) === (a.p_expected_balance ?? null));
    if (!inst) return { data: false, error: null };
    inst.status = a.p_new_status;
    inst.balance_cents = a.p_new_balance;
    rows('gift_redemptions').push({
      id: randomUUID(), created_at: new Date().toISOString(), redeemed_at: new Date().toISOString(),
      gift_instance_id: a.p_instance_id, location_id: a.p_location_id, staff_partner_member_id: null, amount_cents: a.p_amount_cents,
      balance_before_cents: a.p_expected_balance, balance_after_cents: a.p_new_balance, result: 'success', reject_reason: null, device: a.p_device,
    });
    return { data: true, error: null };
  }

  const db = {
    tables,
    rows,
    failNext: {},
    rowCap: Infinity, // set to PostgREST's max-rows to model a response cut off without warning
    seed(table, list) { rows(table).push(...list); },
    reset() { for (const k of Object.keys(tables)) delete tables[k]; db.failNext = {}; db.rpcCalls = []; db.rowCap = Infinity; },
    rpcCalls: [],
    client: {
      from: (t) => new Query(t),
      rpc: async (name, args) => {
        db.rpcCalls.push({ name, args });
        await new Promise((r) => setImmediate(r));
        if (name === 'lg_commit_redemption') return commitRedemption(args);
        return { data: null, error: null };
      },
      auth: {},
      storage: { from: () => ({}) },
    },
  };
  return db;
}

export const db = createDb();
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => db.client } });

/** Every export of lib/email.js becomes a recorder, so a test can count what would have been sent. */
export const emails = [];
const emailUrl = new URL('../../lib/email.js', import.meta.url);
const emailExports = [...readFileSync(emailUrl, 'utf8').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]);
mock.module(emailUrl.href, {
  namedExports: Object.fromEntries(emailExports.map((name) => [name, async (args) => { if (emails.failNext === name) { emails.failNext = null; throw new Error('stub send failure'); } emails.push({ name, args }); return { messageId: `stub-${emails.length}` }; }])),
});

export const mollie = {
  createCalls: [],
  getCalls: [],
  createImpl: async (args) => ({ id: 're_stub', status: 'refunded', metadata: args.metadata }),
  getImpl: async () => ({ id: 're_stub', status: 'refunded' }),
  pageImpl: async () => [],
  subscriptionCalls: [],
  subscriptionUpdates: [],
  reset() {
    mollie.createCalls = []; mollie.getCalls = []; mollie.subscriptionCalls = []; mollie.subscriptionUpdates = [];
    mollie.createImpl = async (args) => ({ id: 're_stub', status: 'refunded', metadata: args.metadata });
    mollie.getImpl = async () => ({ id: 're_stub', status: 'refunded' });
    mollie.pageImpl = async () => [];
  },
};
mock.module(new URL('../../lib/mollie.js', import.meta.url).href, {
  defaultExport: {
    paymentRefunds: {
      create: (args) => { mollie.createCalls.push(args); return mollie.createImpl(args); },
      get: (id, args) => { mollie.getCalls.push({ id, args }); return mollie.getImpl(id, args); },
      page: (args) => mollie.pageImpl(args),
    },
    payments: {},
    customers: { get: async (id) => ({ id }) },
    customerSubscriptions: {
      create: (args) => { mollie.subscriptionCalls.push(args); return { id: `sub_${mollie.subscriptionCalls.length}` }; },
      update: (id, args) => { mollie.subscriptionUpdates.push({ id, ...args }); return { id, ...args }; },
    },
  },
});

/** Ids and rows shared by the Voucher tests. */
export const IDS = { partner: 'partner-a', location: 'loc-a', foreignLocation: 'loc-b', city: 'city-a', gift: 'gift-a', offer: 'gift-offer', payment: 'pay-a', intent: 'intent-a' };

export function seedBusiness() {
  db.seed('cities', [{ id: IDS.city, name: 'Zandvoort' }]);
  db.seed('partners', [{ id: IDS.partner, onboarding_status: 'live', active: true, onboarding_gift_id: null }, { id: 'partner-b', onboarding_status: 'live', active: true }]);
  db.seed('locations', [
    { id: IDS.location, partner_id: IDS.partner, name: 'Bistro Noor', address: 'Kerkstraat 1', city_id: IDS.city, images: ['https://stub.invalid/loc.jpg'], availability_state: 'live', active: true, scan_token: 'scan-a', card_slogan_nl: 'Goed eten.', card_slogan_en: 'Good food.' },
    { id: IDS.foreignLocation, partner_id: 'partner-b', name: 'Andere Zaak', city_id: IDS.city, images: [], availability_state: 'live', active: true, scan_token: 'scan-b' },
  ]);
  db.seed('gifts', [
    { id: IDS.gift, location_id: IDS.location, type: 'value', title_nl: 'Tegoed', title_en: 'Credit', category: 'eat_drink', price_cents: 5000, value_cents: 5000, validity_days: 731, status: 'published', availability_state: 'live', image_url: 'https://stub.invalid/gift.jpg', offer_conditions_nl: 'Oud', offer_conditions_en: 'Old' },
    { id: IDS.offer, location_id: IDS.location, type: 'offer', title_nl: 'Diner voor 2', title_en: 'Dinner for 2', category: 'eat_drink', price_cents: 5900, value_cents: null, reference_value_cents: 7900, reference_value_verified_at: '2026-11-01T10:00:00Z', validity_days: 731, status: 'published', availability_state: 'live', image_url: 'https://stub.invalid/offer.jpg', offer_conditions_nl: 'Diner', offer_conditions_en: 'Dinner' },
  ]);
}

let serial = 0;
/** An issued Gift the way Voucher 1.0 issues it; pass gift_code: null for one issued before. */
export function seedInstance(overrides = {}) {
  serial += 1;
  const n = [...String(serial).padStart(4, '0')].map((d) => 'ABCDEFGHJK'[d]).join(''); // only characters a Gift-code can hold
  const type = overrides.type ?? 'value';
  const row = {
    id: `inst-${serial}`, gift_id_public: `LG-AAAA${n}`, gift_code: `ABCD${n}`, redemption_token: `${'t'.repeat(39)}${n}`, secure_token: `secure-${serial}`, terms_token: `0000000${serial % 10}-0000-4000-8000-${String(serial).padStart(12, '0')}`,
    gift_template_id: type === 'offer' ? IDS.offer : IDS.gift, location_id: IDS.location, type, status: 'delivered', value_cents: type === 'value' ? 5000 : null, balance_cents: type === 'value' ? 5000 : null,
    price_paid_cents: 5000, expires_at: '2099-01-01T00:00:00Z', refund_lock: null, refunded_amount_cents: null, buyer_email: 'b@stub.invalid', payment_id: `pay-${serial}`, ...overrides,
  };
  db.seed('payments', [{ id: row.payment_id, mollie_payment_id: `tr_${serial}`, status: 'paid', product: 'lg_gift', gift_instance_id: row.id }]);
  db.seed('gift_instances', [row]);
  return row;
}
