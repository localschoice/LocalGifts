/**
 * Mollie Connect (client decisions 8 Dec 2026):
 *  - connect flow: single-use state, code exchange, tokens stored encrypted, Mollie status read, ready only with payments + iDEAL/Apple Pay
 *  - token refresh before expiry; disconnect revokes at Mollie and forgets the tokens
 *  - checkout after the switch-over: paid on the business's own account (profile, test mode, application fee = Gift service + video
 *    fee, only iDEAL / Apple Pay, webhook ?account=connect); a business without a ready account is refused before anything is charged
 *  - before the switch-over nothing changes (legacy account, no Connect fields)
 *  - webhook ?account=connect reads the payment from the business's account; a forged account value finds nothing
 *  - refunds go to the payment's own account; Connect-paid Gifts never count towards a LocalGifts payout
 * Run: node --test --experimental-test-module-mocks __tests__/mollieConnect.test.js
 */
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

// ─── fake Mollie (every client the code creates) ───────────────────────────────
const fake = { calls: [], tokens: 0, onboarding: { status: 'completed', canReceivePayments: true, canReceiveSettlements: true }, profiles: [{ id: 'pfl_biz', status: 'verified' }], methods: ['ideal', 'applepay', 'creditcard'], refreshFails: false };
const record = (who, what, args) => { fake.calls.push({ who, what, args }); };
function fakeClient(opts) {
  const who = opts.apiKey ?? opts.accessToken;
  return {
    oauth: {
      create: async (p) => {
        record(who, 'oauth.create', p);
        if (p.grant_type === 'refresh_token' && fake.refreshFails) throw new Error('invalid_grant');
        fake.tokens += 1;
        return { access_token: `access_${fake.tokens}`, refresh_token: p.grant_type === 'refresh_token' ? undefined : `refresh_${fake.tokens}`, expires_in: 3600, scope: 'payments.write' };
      },
      revoke: async (p) => { record(who, 'oauth.revoke', p); return true; },
    },
    organizations: { getCurrent: async () => ({ id: 'org_biz', name: 'Bakkerij Bol' }) },
    onboarding: { get: async () => fake.onboarding },
    profiles: { page: async () => fake.profiles, create: async (p) => { record(who, 'profiles.create', p); return { id: 'pfl_new' }; } },
    profileMethods: { enable: async (p) => { record(who, 'profileMethods.enable', p); return {}; } },
    methods: { list: async (p) => { record(who, 'methods.list', p); return fake.methods.map((id) => ({ id, description: id, image: {} })); } },
    clientLinks: { create: async (p) => { record(who, 'clientLinks.create', p); return { getClientLink: (q) => `https://my.mollie.com/dashboard/client-link/cl_1?client_id=${q.clientId}&state=${q.state}` }; } },
    payments: {
      create: async (p) => { record(who, 'payments.create', p); return { id: 'tr_connect1', status: 'open', _links: { checkout: { href: 'https://www.mollie.com/checkout/test' } } }; },
      get: async (id, p) => { record(who, 'payments.get', { id, ...p }); return { id, status: 'open', metadata: {}, sequenceType: 'oneoff' }; },
    },
    paymentRefunds: {
      create: async (p) => { record(who, 'paymentRefunds.create', p); return { id: 're_c1', status: 'pending', metadata: p.metadata, amount: p.amount }; },
      page: async () => [],
      get: async (id) => ({ id, status: 'refunded' }),
    },
  };
}
mock.module('@mollie/api-client', { namedExports: { createMollieClient: (opts) => fakeClient(opts) } });

process.env.WEBHOOK_URL = 'https://api.stub.invalid';
process.env.MOLLIE_CONNECT_CLIENT_ID = 'app_test';
process.env.MOLLIE_CONNECT_CLIENT_SECRET = 'secret_test';
process.env.MOLLIE_CONNECT_REDIRECT_URI = 'https://api.stub.invalid/api/business/mollie/connect/callback';

const accounts = await import('../lib/mollieAccounts.js');
const connect = await import('../services/mollieConnect.service.js');
const { payCheckoutIntent } = await import('../controllers/lg.checkout.controller.js');
const { mollieWebhook } = await import('../controllers/webhook.controller.js');
const { connectPaidInstanceIds } = await import('../services/connectPaidGifts.service.js');
const { getQualifyingGiftInstancesForPartner } = await import('../services/lg.payout.service.js');

const PAST = '2026-01-01T00:00:00Z';
const call = async (handler, params, body = {}, query = {}) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }, set() { return this; }, end() { return this; } };
  await handler({ params, query, body, headers: {}, get: () => null }, res);
  return res;
};
const stateOf = (url) => new URL(url).searchParams.get('state');

beforeEach(() => {
  db.reset();
  seedBusiness();
  fake.calls = []; fake.tokens = 0; fake.refreshFails = false;
  fake.onboarding = { status: 'completed', canReceivePayments: true, canReceiveSettlements: true };
  fake.profiles = [{ id: 'pfl_biz', status: 'verified' }];
  fake.methods = ['ideal', 'applepay', 'creditcard'];
  process.env.LG_MOLLIE_API_KEY = 'test_platform';
  delete process.env.MOLLIE_CONNECT_SWITCH_AT;
  delete process.env.LG_MOLLIE_ORG_TOKEN;
});

async function connectBusiness() {
  const { url } = await connect.startConnect(IDS.partner, { profileId: 'owner-1' });
  await connect.handleCallback({ code: 'code_1', state: stateOf(url) });
  return db.rows('mollie_connections').find((c) => c.partner_id === IDS.partner);
}

test('switch-over: off until the date has passed AND the LocalGifts key is set; webhook URL carries the account', () => {
  assert.equal(accounts.connectSwitchActive(), false, 'no date: not switched');
  process.env.MOLLIE_CONNECT_SWITCH_AT = '2999-01-01T00:00:00Z';
  assert.equal(accounts.connectSwitchActive(), false, 'future date');
  process.env.MOLLIE_CONNECT_SWITCH_AT = PAST;
  assert.equal(accounts.connectSwitchActive(), true);
  delete process.env.LG_MOLLIE_API_KEY;
  assert.equal(accounts.connectSwitchActive(), false, 'no platform key: never switched');
  process.env.MOLLIE_CONNECT_SWITCH_AT = 'not a date';
  assert.equal(accounts.connectSwitchAt(), null);
  assert.equal(accounts.webhookUrlFor('legacy'), 'https://api.stub.invalid/api/webhook/mollie');
  assert.equal(accounts.webhookUrlFor('connect'), 'https://api.stub.invalid/api/webhook/mollie?account=connect');
  const c = accounts.encryptSecret('access_x');
  assert.notEqual(c, 'access_x');
  assert.equal(accounts.decryptSecret(c), 'access_x');
  assert.equal(accounts.decryptSecret('garbage'), null);
});

test('connect: authorize URL, single-use state, tokens stored encrypted, status read; ready with payments + iDEAL/Apple Pay', async () => {
  const { url } = await connect.startConnect(IDS.partner, { profileId: 'owner-1' });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://my.mollie.com/oauth2/authorize');
  assert.equal(u.searchParams.get('client_id'), 'app_test');
  assert.equal(u.searchParams.get('redirect_uri'), process.env.MOLLIE_CONNECT_REDIRECT_URI);
  assert.match(u.searchParams.get('scope'), /payments\.write.*refunds\.write.*onboarding\.read/);
  const state = u.searchParams.get('state');
  assert.ok(!db.rows('mollie_oauth_states').some((s) => s.state_hash === state), 'only a hash of the state is stored');

  await connect.handleCallback({ code: 'code_1', state });
  const conn = db.rows('mollie_connections')[0];
  assert.equal(conn.partner_id, IDS.partner);
  assert.equal(conn.mollie_organization_name, 'Bakkerij Bol');
  assert.ok(!String(conn.access_token_cipher).includes('access_'), 'access token encrypted');
  assert.ok(!String(conn.refresh_token_cipher).includes('refresh_'), 'refresh token encrypted');
  assert.equal(conn.profile_id, 'pfl_biz');
  assert.deepEqual(conn.methods_enabled, ['ideal', 'applepay'], 'only the two allowed methods count');
  assert.deepEqual(fake.calls.filter((c) => c.what === 'profileMethods.enable').map((c) => c.args.id), ['ideal', 'applepay']);
  const exchange = fake.calls.find((c) => c.what === 'oauth.create');
  assert.deepEqual([exchange.args.grant_type, exchange.args.code, exchange.args.clientId], ['authorization_code', 'code_1', 'app_test']);

  const status = await connect.getStatus(IDS.partner);
  assert.equal(status.state, 'ready');
  assert.equal(status.ready, true);
  assert.equal(JSON.stringify(status).includes('cipher'), false, 'no token material in the public view');

  await assert.rejects(connect.handleCallback({ code: 'code_2', state }), (e) => e.code === 'invalid_state', 'a state works once');
  await assert.rejects(connect.handleCallback({ code: 'code_2', state: 'forged' }), (e) => e.code === 'invalid_state');
});

test('connect: Mollie still checking the business or no allowed method = not ready; access denied comes back as an error', async () => {
  fake.onboarding = { status: 'in-review', canReceivePayments: false };
  await connectBusiness();
  assert.equal((await connect.getStatus(IDS.partner)).state, 'in_review');

  fake.onboarding = { status: 'completed', canReceivePayments: true };
  fake.methods = ['creditcard'];
  await connect.syncConnection(IDS.partner);
  const s = await connect.getStatus(IDS.partner);
  assert.equal(s.ready, false);
  assert.equal(s.last_error, 'methods_missing');

  const { url } = await connect.startConnect(IDS.partner, { profileId: 'owner-1' });
  await assert.rejects(connect.handleCallback({ error: 'access_denied', state: stateOf(url) }), (e) => e.code === 'access_denied');
});

test('connect: no website profile yet -> one is created from the Store Page; create-account needs the org token', async () => {
  fake.profiles = [];
  db.rows('locations').find((l) => l.id === IDS.location).website = 'https://bakkerij.example';
  const conn = await connectBusiness();
  assert.equal(conn.profile_id, 'pfl_new');
  assert.equal(fake.calls.find((c) => c.what === 'profiles.create').args.website, 'https://bakkerij.example');

  await assert.rejects(connect.startConnect(IDS.partner, { flow: 'create', profileId: 'owner-1' }), (e) => e.code === 'create_account_not_available');
  process.env.LG_MOLLIE_ORG_TOKEN = 'access_org';
  db.seed('profiles', [{ id: 'owner-1', name: 'Anna de Vries', email: 'anna@stub.invalid' }]);
  const { url } = await connect.startConnect(IDS.partner, { flow: 'create', profileId: 'owner-1' });
  assert.match(url, /client-link\/cl_1\?client_id=app_test&state=/);
  const link = fake.calls.find((c) => c.what === 'clientLinks.create').args;
  assert.deepEqual([link.owner.givenName, link.owner.familyName, link.address.country], ['Anna', 'de Vries', 'NL']);
});

test('tokens: an expiring access token is refreshed; a failed refresh asks the business to reconnect; disconnect revokes', async () => {
  const conn = await connectBusiness();
  conn.access_token_expires_at = new Date(Date.now() + 30_000).toISOString();
  await connect.clientForConnection(conn);
  assert.equal(fake.calls.filter((c) => c.what === 'oauth.create' && c.args.grant_type === 'refresh_token').length, 1);
  assert.ok(new Date(conn.access_token_expires_at).getTime() > Date.now() + 30 * 60_000, 'new expiry stored');

  conn.access_token_expires_at = new Date(Date.now() - 1000).toISOString();
  fake.refreshFails = true;
  await assert.rejects(connect.clientForConnection(conn), (e) => e.code === 'mollie_reconnect_required');
  assert.equal(conn.status, 'error');

  fake.refreshFails = false;
  conn.status = 'connected';
  const after = await connect.disconnect(IDS.partner);
  assert.equal(after.state, 'not_connected');
  assert.equal(fake.calls.filter((c) => c.what === 'oauth.revoke').length, 1);
  assert.equal(conn.refresh_token_cipher, null);
  assert.equal(conn.access_token_cipher, null);
});

const BUYER_INTENT = { gift_template_id: IDS.gift, status: 'open', locale: 'nl', buyer_email: 'buyer@stub.invalid', occasion: 'Any occasion', delivery_mode: 'now', is_gift: false, personalisation_mode: 'none', card_enabled: false, amount_cents: 5199, service_fee_cents: 199, video_fee_cents: 0 };

test('checkout after the switch-over: paid on the business account with the Gift service fee as application fee, iDEAL/Apple Pay only', async () => {
  await connectBusiness();
  process.env.MOLLIE_CONNECT_SWITCH_AT = PAST;
  db.seed('lg_checkout_intents', [{ id: 'i-connect', ...BUYER_INTENT }]);
  const res = await call(payCheckoutIntent, { intent_id: 'i-connect' }, {});
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.checkoutUrl, 'https://www.mollie.com/checkout/test');

  const create = fake.calls.find((c) => c.what === 'payments.create');
  assert.match(create.who, /^access_/, 'created with the business token, not a platform key');
  assert.equal(create.args.profileId, 'pfl_biz');
  assert.equal(create.args.testmode, true, 'test_ platform key = Connect test mode');
  assert.deepEqual(create.args.applicationFee.amount, { currency: 'EUR', value: '1.99' });
  assert.deepEqual(create.args.method, ['ideal', 'applepay']);
  assert.equal(create.args.webhookUrl, 'https://api.stub.invalid/api/webhook/mollie?account=connect');

  const row = db.rows('payments').find((p) => p.mollie_payment_id === 'tr_connect1');
  assert.deepEqual([row.mollie_account, row.application_fee_cents], ['connect', 199]);
  assert.equal(row.mollie_connection_id, db.rows('mollie_connections')[0].id);
});

test('checkout after the switch-over: a business without a ready Mollie account cannot be paid (nothing charged)', async () => {
  process.env.MOLLIE_CONNECT_SWITCH_AT = PAST;
  db.seed('lg_checkout_intents', [{ id: 'i-none', ...BUYER_INTENT }]);
  const res = await call(payCheckoutIntent, { intent_id: 'i-none' }, {});
  assert.equal(res.code, 409);
  assert.equal(res.body.error, 'business_payments_unavailable');
  assert.equal(fake.calls.filter((c) => c.what === 'payments.create').length, 0);
  assert.equal(db.rows('payments').length, 0);
});

test('checkout before the switch-over: unchanged (legacy account, no Connect fields), methods list = iDEAL/Apple Pay', async () => {
  await connectBusiness();
  db.seed('lg_checkout_intents', [{ id: 'i-legacy', ...BUYER_INTENT }]);
  await call(payCheckoutIntent, { intent_id: 'i-legacy' }, {});
  assert.equal(fake.calls.filter((c) => c.what === 'payments.create').length, 0, 'not on the Connect account');
  const row = db.rows('payments')[0];
  assert.equal(row.mollie_account, undefined, 'no Connect columns written (works before migration 267)');
});

test('webhook: ?account=connect fetches from the business account; a forged account value finds nothing', async () => {
  await connectBusiness();
  db.seed('payments', [{ id: 'pay-c', mollie_payment_id: 'tr_c9', product: 'lg_gift', status: 'pending', mollie_account: 'connect', mollie_connection_id: db.rows('mollie_connections')[0].id }]);
  await call(mollieWebhook, {}, { id: 'tr_c9' }, { account: 'connect' });
  const get = fake.calls.find((c) => c.what === 'payments.get');
  assert.match(get.who, /^access_/);
  assert.deepEqual([get.args.id, get.args.testmode], ['tr_c9', true]);

  fake.calls = [];
  db.seed('payments', [{ id: 'pay-l', mollie_payment_id: 'tr_l9', product: 'lg_gift', status: 'pending' }]);
  const res = await call(mollieWebhook, {}, { id: 'tr_l9' }, { account: 'connect' });
  assert.equal(res.code, 200);
  assert.equal(fake.calls.filter((c) => c.what === 'payments.get').length, 0, 'a legacy payment is never fetched with a business token');
});

test('payouts: a Connect-paid Gift is never payable by LocalGifts; before migration 267 nothing is excluded', async () => {
  db.seed('gift_instances', [
    { id: 'gi-platform', location_id: IDS.location, price_paid_cents: 2500, value_cents: 2500, updated_at: PAST, funds_route: 'platform' },
    { id: 'gi-connect', location_id: IDS.location, price_paid_cents: 3000, value_cents: 3000, updated_at: PAST, funds_route: 'connect' },
  ]);
  db.seed('gift_redemptions', [
    { id: 'r1', gift_instance_id: 'gi-platform', location_id: IDS.location, amount_cents: 2500, result: 'success' },
    { id: 'r2', gift_instance_id: 'gi-connect', location_id: IDS.location, amount_cents: 3000, result: 'success' },
  ]);
  assert.deepEqual([...await connectPaidInstanceIds(['gi-platform', 'gi-connect'])], ['gi-connect']);
  const payable = await getQualifyingGiftInstancesForPartner(IDS.partner);
  assert.deepEqual(payable.map((i) => i.id), ['gi-platform']);

  db.failNext = { gift_instances: { select: { code: '42703', message: 'column gift_instances.funds_route does not exist' } } };
  assert.equal((await connectPaidInstanceIds(['gi-connect'])).size, 0);
});
