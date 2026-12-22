/**
 * Guided onboarding (Admin): approval requires the first Gift to carry one active Admin category. The Admin already picks the category
 * in Step 3 (gifts.category), so submitAndApprove applies it as the classification when the Gift has none, and never replaces one.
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

const classified = new Map();
const setCalls = [];
mock.module('../services/giftClassification.service.js', {
  namedExports: {
    assertGiftClassified: async (id) => ({ ok: classified.has(id) }),
    setGiftClassification: async (id, payload, actor) => { setCalls.push({ id, payload, actor }); classified.set(id, payload.categoryIds); return { ok: true }; },
  },
});
let approveSawClassified = null;
let approveOpts = null;
mock.module('../services/admin.partners.service.js', {
  namedExports: {
    approveOnboarding: async (id, admin, opts) => {
      approveOpts = opts;
      approveSawClassified = classified.has('g-1');
      if (!approveSawClassified) return { error: 'gift_not_classified' };
      fake.rows('partners')[0].onboarding_status = 'approved_awaiting_payment';
      return { ok: true };
    },
  },
});
mock.module('../services/audit.service.js', { namedExports: { logAuditEvent: async () => {} } });

const { submitAndApprove } = await import('../services/admin.assistedOnboarding.service.js');

const seed = (giftCategory) => {
  for (const k of Object.keys(fake.tables)) delete fake.tables[k];
  classified.clear(); setCalls.length = 0; approveSawClassified = null;
  fake.seed('partners', [{ id: 'p-1', onboarding_status: 'in_review', onboarding_gift_id: 'g-1' }]);
  fake.seed('gifts', [{ id: 'g-1', category: giftCategory }]);
  fake.seed('main_categories', [
    { id: 'mc-eat', slug: 'eat-drink', is_active: true },
    { id: 'mc-srv', slug: 'services-care', is_active: true },
  ]);
};
beforeEach(() => seed('eat_drink'));
const approve = (extra = {}) => submitAndApprove({ adminId: 'a-1', partnerId: 'p-1', verification: { phone_verified: true }, ...extra });

test('the Step 3 category becomes the classification, then approval passes', async () => {
  const r = await approve();
  assert.deepEqual(setCalls, [{ id: 'g-1', payload: { categoryIds: ['mc-eat'], momentIds: [], interestIds: [] }, actor: 'a-1' }]);
  assert.equal(approveSawClassified, true);
  assert.equal(r.onboarding_status, 'approved_awaiting_payment');
});

test('underscored slugs map to the hyphenated category (services_care)', async () => {
  seed('services_care');
  await approve();
  assert.deepEqual(setCalls[0].payload.categoryIds, ['mc-srv']);
});

test('an existing classification is never replaced', async () => {
  classified.set('g-1', ['mc-srv']);
  await approve();
  assert.equal(setCalls.length, 0);
});

test('no matching active category: approval still reports gift_not_classified', async () => {
  seed('groceries');
  await assert.rejects(approve(), (e) => e.code === 'gift_not_classified' || /gift_not_classified/.test(e.message));
  assert.equal(setCalls.length, 0);
});

test('the Step 4 translation confirmation reaches the approval (default: not confirmed)', async () => {
  await approve({ translationsConfirmed: true });
  assert.equal(approveOpts.translationsConfirmed, true);
  seed('eat_drink');
  await approve();
  assert.equal(approveOpts.translationsConfirmed, false);
});

test('the Partner offer chosen in Step 4 reaches the approval (nothing chosen = Standard)', async () => {
  await approve({ offer: { freeMonths: 6, reason: 'Selected' } });
  assert.deepEqual(approveOpts.offer, { freeMonths: 6, reason: 'Selected' });
  seed('eat_drink');
  await approve();
  assert.equal(approveOpts.offer, null);
});

test('guided onboarding never charges the old Regular rate', async () => {
  const { generatePaymentLink } = await import('../services/admin.assistedOnboarding.service.js');
  await assert.rejects(generatePaymentLink({ partnerId: 'p-1', planType: 'regular' }), (e) => e.code === 'plan_not_offered');
});
