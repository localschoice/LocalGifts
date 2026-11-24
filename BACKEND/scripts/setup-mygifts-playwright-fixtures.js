/**
 * scripts/setup-mygifts-playwright-fixtures.js
 *
 * TASK 27 — creates real, live fixtures for the Playwright-driven frontend
 * verification (`local-gifts/scripts/verify-mygifts-flow.mjs`), same
 * pattern as `setup-reveal-playwright-fixtures.js` (TASK 26) — this script
 * has backend-internal (supabaseAdmin) access the frontend project
 * deliberately doesn't; prints one JSON object to stdout.
 *
 * Creates ONE customer account owning a full spread of real gift_instances:
 * active Offer, active Value (untouched), partially-redeemed Value, fully-
 * redeemed Offer, expired Offer, refunded Value — plus a second, EMPTY
 * account for the empty-state check.
 *
 * Uses [SMOKE TEST] labeling and resend.dev test addresses. Not cleaned up
 * (established convention).
 *
 * Usage: node scripts/setup-mygifts-playwright-fixtures.js
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-mygifts-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setupLocationAndGifts() {
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] My Gifts Playwright QA ${RUN_ID}`,
      slug: `smoke-test-mygifts-playwright-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: offerGift, error: offerErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'offer',
      title_nl: '[SMOKE TEST] Diner voor Twee', title_en: '[SMOKE TEST] Dinner for Two',
      category: 'eat_drink', price_cents: 6900, offer_conditions_en: 'For 2 people.',
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (offerErr) throw new Error(`setup offer gift: ${offerErr.message}`);

  const { data: valueGift, error: valueErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'value',
      title_nl: '[SMOKE TEST] Cadeaubon', title_en: '[SMOKE TEST] Gift Credit',
      category: 'groceries', price_cents: 5000, value_cents: 5000,
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (valueErr) throw new Error(`setup value gift: ${valueErr.message}`);

  return { location, offerGift, valueGift };
}

function insertInstance(gift, buyerId, overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    buyer_profile_id: buyerId,
    buyer_email: `delivered+lg-mygifts-buyer-${RUN_ID}@resend.dev`,
    buyer_name: '[SMOKE TEST] Buyer',
    is_gift: false,
    price_paid_cents: gift.price_cents,
    value_cents: gift.type === 'value' ? gift.value_cents : null,
    balance_cents: gift.type === 'value' ? gift.value_cents : null,
    delivered_at: new Date().toISOString(),
    ...overrides,
  }).select().single();
}

async function main() {
  const owner = await createConfirmedCustomer('owner');
  const emptyAccount = await createConfirmedCustomer('empty');
  const { offerGift, valueGift } = await setupLocationAndGifts();

  const { data: activeOffer } = await insertInstance(offerGift, owner.id, { status: 'active' });
  const { data: activeValue } = await insertInstance(valueGift, owner.id, { status: 'active' });

  const { data: partialValue } = await insertInstance(valueGift, owner.id, { status: 'partially_redeemed', balance_cents: 3000 });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: partialValue.id, location_id: valueGift.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: 2000, balance_before_cents: 5000, balance_after_cents: 3000,
  });

  const { data: usedOffer } = await insertInstance(offerGift, owner.id, { status: 'redeemed' });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: usedOffer.id, location_id: offerGift.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: null, balance_before_cents: null, balance_after_cents: null,
  });

  const { data: expiredOffer } = await insertInstance(offerGift, owner.id, { status: 'expired', expires_at: '2020-01-01T00:00:00.000Z' });
  const { data: refundedValue } = await insertInstance(valueGift, owner.id, { status: 'refunded', refunded_at: new Date().toISOString() });

  // A SECOND active Value instance, used by the "live balance-refresh"
  // check — Playwright loads its Use screen, then this same process
  // redeems part of it server-side (simulating staff on another device),
  // then Playwright refocuses the tab and confirms the balance updates.
  const { data: liveRefreshValue } = await insertInstance(valueGift, owner.id, { status: 'active' });

  console.log(JSON.stringify({
    owner: { email: owner.email, password: owner.password },
    emptyAccount: { email: emptyAccount.email, password: emptyAccount.password },
    ids: {
      activeOffer: activeOffer.id,
      activeValue: activeValue.id,
      partialValue: partialValue.id,
      usedOffer: usedOffer.id,
      expiredOffer: expiredOffer.id,
      refundedValue: refundedValue.id,
      liveRefreshValue: liveRefreshValue.id,
    },
    liveRefreshValueGiftTemplateId: valueGift.id,
    liveRefreshLocationId: valueGift.location_id,
  }));
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
