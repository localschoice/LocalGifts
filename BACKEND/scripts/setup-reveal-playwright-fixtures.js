/**
 * scripts/setup-reveal-playwright-fixtures.js
 *
 * TASK 26 — creates real, live fixtures for the Playwright-driven frontend
 * verification (`local-gifts/scripts/verify-reveal-flow.mjs`), which needs
 * backend-internal access (supabaseAdmin) this task's own working style
 * keeps out of the frontend-side project. Prints one JSON object to stdout
 * with everything the Playwright script needs — real accounts (with
 * plaintext passwords, since Playwright literally types them into the
 * real sign-in form) and real secure_tokens for each state under test.
 *
 * Uses [SMOKE TEST] labeling and resend.dev test addresses. Not cleaned up
 * (established convention).
 *
 * Usage: node scripts/setup-reveal-playwright-fixtures.js
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-reveal-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setupLocationAndGift() {
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Reveal Playwright QA ${RUN_ID}`,
      slug: `smoke-test-reveal-playwright-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor reveal Playwright tests.',
      description_en: 'Test location for reveal Playwright tests.',
      address: 'Test Street 1',
      active: true,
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

function insertInstance(gift, overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    buyer_email: `delivered+lg-reveal-buyer-${RUN_ID}@resend.dev`,
    buyer_name: '[SMOKE TEST] Sender',
    is_gift: true,
    recipient_name: '[SMOKE TEST] Recipient',
    recipient_email: `delivered+lg-reveal-recipient-${RUN_ID}@resend.dev`,
    personal_message: 'Enjoy your dinner! Have a wonderful evening.',
    price_paid_cents: gift.price_cents,
    delivered_at: new Date().toISOString(),
    ...overrides,
  }).select().single();
}

async function main() {
  const { gift } = await setupLocationAndGift();

  const accountA = await createConfirmedCustomer('accountA'); // claims the MAIN instance via the real guest-sign-in-then-auto-claim UI flow
  const accountB = await createConfirmedCustomer('accountB'); // already owns the CONFLICT instance
  const accountC = await createConfirmedCustomer('accountC'); // will attempt to claim the CONFLICT instance too, expecting the honest conflict outcome

  const { data: main } = await insertInstance(gift, { status: 'delivered' });

  const { data: conflict } = await insertInstance(gift, { status: 'delivered' });
  const { error: preClaimErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ recipient_profile_id: accountB.id })
    .eq('id', conflict.id);
  if (preClaimErr) throw new Error(`pre-claim conflict instance: ${preClaimErr.message}`);

  const { data: refunded } = await insertInstance(gift, { status: 'refunded' });
  const { data: expired } = await insertInstance(gift, { status: 'expired', expires_at: '2020-01-01T00:00:00.000Z' });

  const { data: used } = await insertInstance(gift, { status: 'redeemed' });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: used.id, location_id: gift.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: gift.price_cents,
  });

  console.log(JSON.stringify({
    accountA, accountB, accountC,
    tokens: {
      main: main.secure_token,
      conflict: conflict.secure_token,
      refunded: refunded.secure_token,
      expired: expired.secure_token,
      used: used.secure_token,
    },
  }));
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
