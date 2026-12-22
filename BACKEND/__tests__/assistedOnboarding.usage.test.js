/**
 * Gebruik & Contact V2.6 in guided onboarding (Admin, Step 3): the first Gift's usage methods + "Is vooraf contact nodig?" are saved on
 * that Gift only (Admin may pick any known method, the Uitvoering restriction binds the business), nothing is prefilled, the draft
 * details return them for a reload, and submitting needs at least one method plus an answer for each selected On site / Pickup.
 */
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeSupabase } from './helpers/fakeSupabase.js';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
process.env.JWT_SECRET = 'test-secret';
process.env.MOLLIE_API_ACCESS_TOKEN = 'stub';

const fake = createFakeSupabase();
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => fake.client } });
mock.module('../services/audit.service.js', { namedExports: { logAuditEvent: async () => {} } });
mock.module('../services/giftClassification.service.js', {
  namedExports: { assertGiftClassified: async () => ({ ok: true }), setGiftClassification: async () => ({ ok: true }) },
});
let approveCalls = 0;
mock.module('../services/admin.partners.service.js', {
  namedExports: {
    approveOnboarding: async () => { approveCalls += 1; fake.rows('partners')[0].onboarding_status = 'approved_awaiting_payment'; return { ok: true }; },
  },
});

// createGift / updateGift: the real ones are covered by their own tests; here we check what the wizard sends and with which rights.
const createCalls = [];
const updateCalls = [];
mock.module('../services/business.lg.service.js', {
  namedExports: {
    createGift: async (locationId, body) => {
      createCalls.push({ locationId, body: { ...body } });
      const row = { id: `g-${createCalls.length}`, location_id: locationId, status: 'draft', created_at: new Date().toISOString(), ...body };
      fake.rows('gifts').push(row);
      return row;
    },
    updateGift: async (giftId, locationId, body, opts) => {
      updateCalls.push({ giftId, body: { ...body }, opts });
      const row = fake.rows('gifts').find((g) => g.id === giftId);
      Object.assign(row, body);
      return row;
    },
    setGiftStatus: async () => ({}),
  },
});
let submitCalls = 0;
const realOnboarding = await import('../services/business.onboarding.service.js');
mock.module('../services/business.onboarding.service.js', {
  namedExports: {
    ...realOnboarding,
    submitForReview: async () => { submitCalls += 1; fake.rows('partners')[0].onboarding_status = 'in_review'; return {}; },
    getOnboardingReadiness: async () => {
      const gift = fake.rows('gifts')[0] ?? null;
      return { location: fake.rows('locations')[0], gift, giftCount: gift ? 1 : 0, giftComplete: !!gift, locationComplete: true, payoutComplete: true };
    },
  },
});

const { saveDraft, submitAndApprove, getDraftDetails, assertFirstGiftUsage } = await import('../services/admin.assistedOnboarding.service.js');

const baseGift = { title_nl: 'Diner', category: 'eat_drink', type: 'offer', price_cents: 5000, validity_days: 730 };
const seed = ({ gift = null, status = 'draft' } = {}) => {
  for (const k of Object.keys(fake.tables)) delete fake.tables[k];
  createCalls.length = 0; updateCalls.length = 0; submitCalls = 0; approveCalls = 0;
  fake.seed('partners', [{ id: 'p-1', onboarding_status: status, onboarding_gift_id: gift ? 'g-1' : null }]);
  fake.seed('locations', [{ id: 'l-1', partner_id: 'p-1', name: 'Zaak' }]);
  if (gift) fake.seed('gifts', [{ id: 'g-1', location_id: 'l-1', status: 'draft', ...baseGift, ...gift }]);
};
beforeEach(() => seed());
const save = (gift) => saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift });
const approve = () => submitAndApprove({ adminId: 'a-1', partnerId: 'p-1', verification: { phone_verified: true } });

test('a new first Gift is created without usage answers prefilled', async () => {
  await save(baseGift);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].body.usage_options, undefined);
  assert.equal(createCalls[0].body.usage_contact, undefined);
  assert.equal(updateCalls.length, 0);
});

test('the usage answers of a new first Gift are saved as Admin (Uitvoering does not bind Admin), in canonical order', async () => {
  await save({ ...baseGift, usage_options: ['pickup', 'delivery', 'on_site'], usage_contact: { on_site: 'recommended', pickup: 'recommended' } });
  assert.equal(createCalls[0].body.usage_options, undefined, 'createGift (business rules) never sees the methods');
  const u = updateCalls.at(-1);
  assert.deepEqual(u.opts, { isAdmin: true });
  assert.deepEqual(u.body.usage_options, ['on_site', 'pickup', 'delivery']);
  assert.deepEqual(u.body.usage_contact, { on_site: 'recommended', pickup: 'recommended' });
});

test('an existing first Gift: only selected methods keep a rule; unknown methods are refused', async () => {
  seed({ gift: {} });
  await save({ usage_options: ['delivery', 'pickup'], usage_contact: { on_site: 'required', pickup: 'none' }, usage_instructions_nl: '  Bel vooraf  ' });
  const u = updateCalls.at(-1);
  assert.deepEqual(u.opts, { isAdmin: true });
  assert.deepEqual(u.body.usage_options, ['pickup', 'delivery']);
  assert.deepEqual(u.body.usage_contact, { pickup: 'none' });
  assert.equal(u.body.usage_instructions_nl, 'Bel vooraf');
  await assert.rejects(save({ usage_options: ['teleport'] }), (e) => e.code === 'usage_options_invalid' && e.status === 400);
  await assert.rejects(save({ usage_options: ['on_site'], usage_contact: { on_site: 'maybe' } }), (e) => e.code === 'usage_contact_invalid');
});

test('delivery / at home only: no contact rule is stored', async () => {
  seed({ gift: {} });
  await save({ usage_options: ['delivery', 'at_home'], usage_contact: { on_site: 'none' } });
  assert.equal(updateCalls.at(-1).body.usage_contact, null);
});

test('autosave may hold a half-answered step; an unchanged answer is not written again', async () => {
  seed({ gift: {} });
  await save({ usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'required' } });
  assert.deepEqual(updateCalls.at(-1).body.usage_contact, { on_site: 'required' });
  updateCalls.length = 0;
  await save({ usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'required' } });
  assert.equal(updateCalls.length, 0);
});

test('draft details return the saved usage answers for a reload', async () => {
  seed({ gift: { usage_options: ['on_site'], usage_contact: { on_site: 'recommended' } } });
  const d = await getDraftDetails('p-1');
  assert.deepEqual(d.gift.usage_options, ['on_site']);
  assert.deepEqual(d.gift.usage_contact, { on_site: 'recommended' });
});

test('submit: at least one usage method is required', async () => {
  seed({ gift: { usage_options: null } });
  await assert.rejects(approve(), (e) => e.code === 'usage_options_required' && e.status === 400);
  assert.equal(submitCalls, 0);
  assert.equal(approveCalls, 0);
});

test('submit: every selected On site / Pickup needs a contact answer', async () => {
  seed({ gift: { usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'none' } } });
  await assert.rejects(approve(), (e) => e.code === 'usage_contact_required' && e.methods?.[0] === 'pickup');
  assert.equal(submitCalls, 0);
});

test('submit: complete answers (or delivery only, without a question) pass', async () => {
  seed({ gift: { usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'none', pickup: 'required' } } });
  assert.equal((await approve()).onboarding_status, 'approved_awaiting_payment');
  assert.equal(submitCalls, 1);
  seed({ gift: { usage_options: ['delivery'], usage_contact: null } });
  assert.equal((await approve()).onboarding_status, 'approved_awaiting_payment');
});

test('an application already in review is not re-checked', async () => {
  seed({ gift: { usage_options: null }, status: 'in_review' });
  assert.equal((await approve()).onboarding_status, 'approved_awaiting_payment');
});

test('assertFirstGiftUsage', () => {
  assert.throws(() => assertFirstGiftUsage({ usage_options: [] }), (e) => e.code === 'usage_options_required');
  assert.throws(() => assertFirstGiftUsage({ usage_options: ['pickup'], usage_contact: { pickup: 'sometimes' } }), (e) => e.code === 'usage_contact_required');
  assert.doesNotThrow(() => assertFirstGiftUsage({ usage_options: ['at_home'] }));
});
