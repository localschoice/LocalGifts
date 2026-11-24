/**
 * scripts/setup-give-admin-business-ui-fixture.js
 *
 * Give Admin (track 02) — TASK 2's frontend Playwright pass fixture setup.
 * Same split as TASK 1's setup-give-admin-taxonomy-ui-fixture.js (admin/
 * has neither bcrypt nor playwright reachable from its own node_modules) —
 * this creates a real admin account PLUS a real partner/location/gift
 * (LIVE + geocoded + one Give-eligible Gift, i.e. fully selectable) and
 * prints everything the UI script needs as JSON.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-give-admin-business-ui-fixture.js 2>/dev/null | tail -1 > /tmp/give-admin-business-ui-fixture.json
 *   cd local-gifts && node scripts/verify-give-admin-business-ui.mjs /tmp/give-admin-business-ui-fixture.json
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();

async function main() {
  console.error('Setting up TASK 2 Give Admin Business Detail UI fixture…');

  const adminEmail = `give-admin-business-ui-smoketest-${RUN_ID}@example.com`;
  const adminPassword = `SmokeTest!${RUN_ID}`;
  const passwordHash = await bcrypt.hash(adminPassword, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: passwordHash }).select().single();
  if (adminErr) throw new Error(`admin: ${adminErr.message}`);

  const ownerEmail = `give-admin-business-ui-owner-${RUN_ID}@example.com`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: `SmokeTest!${RUN_ID}`, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Give T2 UI Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Give T2 UI Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Give T2 UI Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active', onboarding_status: 'live',
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Give T2 UI Business ${RUN_ID}`, slug: `smoke-give-t2-ui-${RUN_ID}`,
    category: 'Restaurant', description_nl: 'Test.', description_en: 'Test.',
    address: 'Grote Markt 1, Haarlem', active: true, partner_id: partner.id,
    coordinates: { lat: 52.3805, lng: 4.6373 },
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();

  const { data: foodDrink } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('system_key', 'food_drink').single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Give T2 UI Gift ${RUN_ID}`, title_en: `[SMOKE TEST] Give T2 UI Gift ${RUN_ID}`,
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();
  await supabaseAdmin.from('gift_give_category').insert({ gift_id: gift.id, category_id: foodDrink.id });

  const fixtures = {
    runId: RUN_ID,
    admin: { id: adminUser.id, email: adminEmail, password: adminPassword },
    partnerId: partner.id,
    profileId: ownerAuth.user.id,
    locationId: location.id,
    giftId: gift.id,
  };
  console.log(JSON.stringify(fixtures));
  console.error('✅ Fixture ready.');
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
