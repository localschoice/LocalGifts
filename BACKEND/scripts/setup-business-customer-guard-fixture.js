/**
 * scripts/setup-business-customer-guard-fixture.js
 *
 * Pre-launch QA — "User/Business recognition and routing" gap fix
 * verification. Creates ONE real, confirmed business (partner) account
 * with a real password (no email-confirmation flow needed — same
 * `email_confirm: true` shortcut every other fixture-setup script here
 * uses) so a real Playwright browser can sign in and hit a customer route
 * directly, to confirm BusinessAccountGuard.jsx actually fires.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-business-customer-guard-fixture.js 2>/dev/null | tail -1 > /tmp/business-customer-guard-fixture.json
 *   cd local-gifts && node scripts/verify-business-customer-guard.mjs /tmp/business-customer-guard-fixture.json
 *
 * Cleanup: node scripts/cleanup-business-customer-guard-fixture.js /tmp/business-customer-guard-fixture.json
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();

async function main() {
  console.error('Setting up business/customer-guard fixture…');

  const ownerEmail = `business-customer-guard-owner-${RUN_ID}@example.com`;
  const ownerPassword = `SmokeTest!${RUN_ID}`;
  const { data: ownerAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail,
    password: ownerPassword,
    email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Business Customer Guard Owner' },
  });
  if (authErr) throw new Error(`auth: ${authErr.message}`);

  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Business Customer Guard Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Business Customer Guard Partner ${RUN_ID}`,
    email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'),
    dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id,
    active: true,
    status: 'active',
    onboarding_status: 'live',
  }).select().single();
  if (partnerErr) throw new Error(`partner: ${partnerErr.message}`);

  const fixtures = {
    runId: RUN_ID,
    profileId: ownerAuth.user.id,
    partnerId: partner.id,
    owner: { email: ownerEmail, password: ownerPassword },
  };
  console.log(JSON.stringify(fixtures));
  console.error('✅ Fixture ready.');
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
