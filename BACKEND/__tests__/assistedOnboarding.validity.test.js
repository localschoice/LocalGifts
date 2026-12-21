/**
 * Client report 21 Dec 2026: guided onboarding (Admin) could not get past Step 3 because the first Gift was saved with a 365-day
 * validity, below the 24-month minimum every Gift must meet. saveDraft now applies the regular default (731 days = 24 months)
 * when the period is missing or too short, also for drafts saved before the fix, and keeps a valid longer period.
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

const calls = [];
mock.module('../services/business.lg.service.js', {
  namedExports: {
    createGift: async (locationId, fields) => {
      calls.push({ op: 'create', fields });
      const row = { id: `g-${calls.length}`, location_id: locationId, status: 'draft', created_at: new Date().toISOString(), ...fields };
      fake.rows('gifts').push(row);
      return row;
    },
    updateGift: async (id, locationId, fields) => {
      calls.push({ op: 'update', id, fields });
      const row = fake.rows('gifts').find((g) => g.id === id);
      Object.assign(row, fields);
      return row;
    },
  },
});
mock.module('../services/audit.service.js', { namedExports: { logAuditEvent: async () => {} } });

const { saveDraft } = await import('../services/admin.assistedOnboarding.service.js');

const seed = (gifts = []) => {
  for (const k of Object.keys(fake.tables)) delete fake.tables[k];
  calls.length = 0;
  fake.seed('partners', [{ id: 'p-1', name: 'Bistro', email: 'b@test.invalid', onboarding_status: 'draft', profile_id: null }]);
  fake.seed('locations', [{ id: 'loc-1', partner_id: 'p-1', name: 'Bistro', contact: {} }]);
  fake.seed('gifts', gifts);
};
beforeEach(() => seed());

const NEW_GIFT = { title_nl: 'Diner', title_en: 'Dinner', category: 'eat_drink', type: 'value', price_cents: 5000, value_cents: 5000 };

test('new first Gift without a validity gets the standard 24 months', async () => {
  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: NEW_GIFT });
  assert.equal(calls[0].op, 'create');
  assert.equal(calls[0].fields.validity_days, 731);
});

test('a 365-day period sent by an old form is raised to 24 months', async () => {
  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: { ...NEW_GIFT, validity_days: 365 } });
  assert.equal(calls[0].fields.validity_days, 731);
});

test('a draft saved before the fix (365 days) is healed on the next save', async () => {
  seed([{ id: 'g-old', location_id: 'loc-1', status: 'draft', created_at: '2026-12-01T00:00:00Z', ...NEW_GIFT, validity_days: 365 }]);
  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: { title_nl: 'Diner' } });
  assert.equal(calls[0].op, 'update');
  assert.equal(calls[0].fields.validity_days, 731);
  assert.equal(fake.rows('gifts')[0].validity_days, 731);
});

test('a longer valid choice (36 months) is kept', async () => {
  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: { ...NEW_GIFT, validity_days: 1096 } });
  assert.equal(calls[0].fields.validity_days, 1096);
});

test('an existing valid period is left alone when not sent', async () => {
  seed([{ id: 'g-ok', location_id: 'loc-1', status: 'draft', created_at: '2026-12-01T00:00:00Z', ...NEW_GIFT, validity_days: 1461 }]);
  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: { title_nl: 'Diner 2' } });
  assert.equal(calls[0].op, 'update');
  assert.equal('validity_days' in calls[0].fields, false);
});

// The real blocker: the review submit (Step 4 "submit and approve") runs the same readiness check as the merchant's own submit,
// which refuses a Gift valid for less than 24 months. Reproduce it, then show a save through the guided flow clears it.
test('readiness: a 365-day draft blocks the review; after a guided save it no longer does', async () => {
  const { getOnboardingReadiness } = await import('../services/business.onboarding.service.js');
  const VALIDITY_ISSUE = 'A Gift must be valid for at least 24 months from issue / purchase.';
  seed([{ id: 'g-old', location_id: 'loc-1', status: 'draft', created_at: '2026-12-01T00:00:00Z', ...NEW_GIFT, validity_days: 365 }]);
  const before = await getOnboardingReadiness('p-1');
  assert.equal(before.giftIssue, VALIDITY_ISSUE, `before: ${before.giftIssue}`);

  await saveDraft({ adminId: 'a-1', partnerId: 'p-1', gift: { ...NEW_GIFT, validity_days: 365 } });
  const after = await getOnboardingReadiness('p-1');
  assert.notEqual(after.giftIssue, VALIDITY_ISSUE, `after: ${after.giftIssue}`);
  assert.equal(after.gift.validity_days, 731);
  assert.equal(after.giftIssue, null, `remaining issue: ${after.giftIssue}`);
});
