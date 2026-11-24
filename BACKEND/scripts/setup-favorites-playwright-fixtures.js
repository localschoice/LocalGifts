/**
 * scripts/setup-favorites-playwright-fixtures.js
 *
 * TASK 29 — creates real, live fixtures for the Playwright-driven frontend
 * verification (`local-gifts/scripts/verify-favorites-flow.mjs`), same
 * pattern as setup-given-playwright-fixtures.js (TASK 28).
 *
 * Creates:
 *   - `owner`: a customer with 1 liked gift + 1 liked location
 *   - `emptyAccount`: a customer with zero likes
 *   - `guestMergeAccount`: a fresh account used to verify guest-merge
 *     (pre-created here so we have credentials to sign in with during the
 *     Playwright run; the guest favorites are set in the browser's own
 *     localStorage by the Playwright script before sign-in)
 *   - `otherAccount`: for cross-account isolation checks
 *   - A real published gift + location to favorite
 *
 * Usage: `config/supabaseAdmin.js` itself logs an init banner via
 * `console.log` (not `console.error`), so a bare `>` redirect captures
 * that banner ahead of this script's own JSON line too — take the LAST
 * line, not the raw file, same as this project's other Playwright fixture
 * setup scripts (e.g. setup-given-playwright-fixtures.js) are actually
 * invoked in practice:
 *   cd BACKEND && node scripts/setup-favorites-playwright-fixtures.js 2>/dev/null | tail -1 > /tmp/fav-fixtures.json
 *   cd local-gifts && node scripts/verify-favorites-flow.mjs /tmp/fav-fixtures.json
 *
 * ⚠️ This script uses `delivered@resend.dev` with `+tag` variants for all
 * test emails — per this project's convention (never @example.com, which
 * Resend rejects outright). Accounts are `email_confirm: true` (admin API)
 * so no email verification flow is needed in the browser.
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-fav-pw-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setupLocationAndGift() {
  // Minimal partner + location + gift to have real favoritable entities
  const ownerEmail = `delivered+lg-fav-pw-partnerowner-${RUN_ID}@resend.dev`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Fav PW Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Fav PW Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Fav PW Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active',
  }).select().single();

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Fav PW QA Location ${RUN_ID}`,
      slug: `smoke-test-fav-pw-qa-${RUN_ID}`,
      category: 'Restaurant',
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
      title_nl: '[SMOKE TEST] Fav QA Cadeau', title_en: '[SMOKE TEST] Fav QA Gift',
      category: 'eat_drink', price_cents: 5000, offer_conditions_en: 'For 2 people.',
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { location, gift };
}

async function likeDirect(customerId, entityType, entityId) {
  // Insert a like row directly via admin — no auth needed for setup
  const { error } = await supabaseAdmin.from('likes').upsert(
    { customer_id: customerId, entity_type: entityType, entity_id: entityId },
    { onConflict: 'customer_id,entity_type,entity_id', ignoreDuplicates: false }
  );
  if (error) throw new Error(`likeDirect(${entityType}, ${entityId}): ${error.message}`);
}

async function main() {
  console.error('Setting up TASK 29 Favorites Playwright fixtures…');

  const { location, gift } = await setupLocationAndGift();

  const owner = await createConfirmedCustomer('owner');
  const emptyAccount = await createConfirmedCustomer('empty');
  const guestMergeAccount = await createConfirmedCustomer('merge');
  const otherAccount = await createConfirmedCustomer('other');

  // Give 'owner' one liked gift + one liked location so we can verify the
  // list screens show real data
  await likeDirect(owner.id, 'gift', gift.id);
  await likeDirect(owner.id, 'location', location.id);

  const fixtures = {
    owner,
    emptyAccount,
    guestMergeAccount,
    otherAccount,
    ids: {
      gift: gift.id,
      giftTitle: gift.title_en,
      location: location.id,
      locationName: location.name,
    },
  };

  console.log(JSON.stringify(fixtures));
  console.error('✅ Fixtures ready.');
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
