/**
 * scripts/setup-point46-responsive-fixture.js
 *
 * Pre-launch 50-point check #46, "Responsive + visual consistency" — a
 * real `live` business (owner login, real published Gift, real
 * lg_menu_items row) + a real admin_users account, so the verification
 * script can sign into all three real apps (customer, business, admin)
 * and check real, authenticated critical pages, not just guest-accessible
 * ones.
 *
 * Usage:
 *   node scripts/setup-point46-responsive-fixture.js 2>/dev/null | tail -1 > /tmp/point46-fixture.json
 * Cleanup: node scripts/cleanup-point46-responsive-fixture.js /tmp/point46-fixture.json
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();

async function main() {
  console.error('Setting up point 46 responsive-check fixture…');

  const ownerEmail = `point46-owner-${RUN_ID}@example.com`;
  const ownerPassword = `SmokeTest!${RUN_ID}`;
  const { data: ownerAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: ownerPassword, email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Point46 Owner' },
  });
  if (authErr) throw new Error(`auth: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Point46 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point46 Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  if (partnerErr) throw new Error(`partner: ${partnerErr.message}`);

  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point46 Biz ${RUN_ID}`, slug: `smoke-point46-${RUN_ID}`, category: 'Eat & Drink',
    description_nl: '[SMOKE TEST] Test.', description_en: '[SMOKE TEST] Test.', address: '1 Point46 St',
    active: true, partner_id: partner.id, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false, coordinates: { lat: 52.3805, lng: 4.6373 },
  }).select().single();
  if (locErr) throw new Error(`location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point46 Gift', title_en: '[SMOKE TEST] Point46 Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();
  if (giftErr) throw new Error(`gift: ${giftErr.message}`);

  const adminEmail = `point46-admin-${RUN_ID}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const { error: adminErr } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  if (adminErr) throw new Error(`admin: ${adminErr.message}`);

  const fixtures = {
    runId: RUN_ID,
    profileId: ownerAuth.user.id,
    partnerId: partner.id,
    locationId: location.id,
    locationSlug: location.slug,
    giftId: gift.id,
    owner: { email: ownerEmail, password: ownerPassword },
    admin: { email: adminEmail, password: adminPassword },
  };
  console.log(JSON.stringify(fixtures));
  console.error('✅ Fixture ready.');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
