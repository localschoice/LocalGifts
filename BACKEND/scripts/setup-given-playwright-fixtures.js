/**
 * scripts/setup-given-playwright-fixtures.js
 *
 * TASK 28 — creates real, live fixtures for the Playwright-driven frontend
 * verification (`local-gifts/scripts/verify-given-flow.mjs`), same pattern
 * as setup-mygifts-playwright-fixtures.js (TASK 27).
 *
 * Usage: node scripts/setup-given-playwright-fixtures.js
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-given-pw-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setupLocationAndGift() {
  const ownerEmail = `delivered+lg-given-pw-partnerowner-${RUN_ID}@resend.dev`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Given PW Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Given PW Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Given PW Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active',
  }).select().single();

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Given Playwright QA ${RUN_ID}`,
      slug: `smoke-test-given-playwright-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true, partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'offer',
      title_nl: '[SMOKE TEST] Diner voor Twee', title_en: '[SMOKE TEST] Dinner for Two',
      category: 'eat_drink', price_cents: 6900, offer_conditions_en: 'For 2 people.',
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { location, gift };
}

function insertInstance(gift, buyerId, overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    buyer_profile_id: buyerId,
    buyer_email: `delivered+lg-given-pw-buyer-${RUN_ID}@resend.dev`,
    buyer_name: '[SMOKE TEST] Buyer',
    is_gift: true,
    recipient_name: '[SMOKE TEST] Recipient',
    recipient_email: `delivered+lg-given-pw-recipient-${RUN_ID}@resend.dev`,
    personal_message: 'Enjoy a wonderful evening!',
    price_paid_cents: gift.price_cents,
    ...overrides,
  }).select().single();
}

async function main() {
  const owner = await createConfirmedCustomer('owner');
  const emptyAccount = await createConfirmedCustomer('empty');
  const otherAccount = await createConfirmedCustomer('other');
  const { gift } = await setupLocationAndGift();

  const { data: sentInstance } = await insertInstance(gift, owner.id, { status: 'delivered', delivered_at: new Date().toISOString() });
  const { data: failedInstance } = await insertInstance(gift, owner.id, { status: 'delivery_failed', delivery_attempts: 1 });
  const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data: scheduledInstance } = await insertInstance(gift, owner.id, { status: 'scheduled', scheduled_at: future });

  console.log(JSON.stringify({
    owner: { email: owner.email, password: owner.password },
    emptyAccount: { email: emptyAccount.email, password: emptyAccount.password },
    otherAccount: { email: otherAccount.email, password: otherAccount.password },
    ids: { sentInstance: sentInstance.id, failedInstance: failedInstance.id, scheduledInstance: scheduledInstance.id },
  }));
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
