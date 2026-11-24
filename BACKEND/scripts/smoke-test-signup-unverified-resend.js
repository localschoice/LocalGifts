/**
 * Direct user bug fix — "unverified re-signup wrongly shows 'already
 * exists' instead of resending a verification link."
 *
 * Verifies, for BOTH the customer (`POST /api/auth/register`) and business
 * (`POST /api/business/register`) signup flows:
 *   1. A fresh registration succeeds (201).
 *   2. Re-registering the SAME, still-unverified email returns 200 with
 *      code `unconfirmed_resent` — NOT a 409 "already registered".
 *   3. Once the account is verified (simulated via
 *      `supabaseAdmin.auth.admin.updateUserById(..., { email_confirm: true })`,
 *      the same technique this project's other smoke tests already use),
 *      re-registering the SAME email now correctly returns 409.
 *
 * Usage: node scripts/smoke-test-signup-unverified-resend.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const customerEmail = `signup-fix-customer-${RUN}@example.com`;
const businessEmail = `signup-fix-business-${RUN}@example.com`;
let customerProfileId, businessProfileId, businessPartnerId, businessLocationId;

async function cleanup() {
  console.log('\n── Cleanup ──');
  try {
    if (customerProfileId) {
      await supabaseAdmin.from('activities').delete().eq('customer_id', customerProfileId);
      await supabaseAdmin.from('profiles').delete().eq('id', customerProfileId);
      await supabaseAdmin.auth.admin.deleteUser(customerProfileId).catch(() => {});
    }
    if (businessLocationId) await supabaseAdmin.from('locations').delete().eq('id', businessLocationId);
    if (businessPartnerId) await supabaseAdmin.from('partners').delete().eq('id', businessPartnerId);
    if (businessProfileId) {
      await supabaseAdmin.from('profiles').delete().eq('id', businessProfileId);
      await supabaseAdmin.auth.admin.deleteUser(businessProfileId).catch(() => {});
    }
    console.log('Cleaned up test data.');
  } catch (err) {
    console.error('Cleanup encountered an error (partial cleanup possible):', err.message);
  }
}

async function main() {
  console.log('\n🧪 Direct user bug fix — unverified re-signup, real end-to-end\n');

  // ── Customer flow ────────────────────────────────────────────────────
  console.log('── Customer signup (/api/auth/register) ──');
  const reg1 = await fetch(`${APP_URL}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '[SMOKE TEST] Signup Fix', email: customerEmail, password: 'TestPass123!' }),
  });
  const reg1Body = await reg1.json();
  check('First registration succeeds (201)', reg1.status === 201, JSON.stringify(reg1Body));
  customerProfileId = reg1Body.id;

  const reg2 = await fetch(`${APP_URL}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '[SMOKE TEST] Signup Fix', email: customerEmail, password: 'TestPass123!' }),
  });
  const reg2Body = await reg2.json();
  check('Re-registering the SAME still-unverified email returns 200, code=unconfirmed_resent (NOT 409)', reg2.status === 200 && reg2Body.code === 'unconfirmed_resent', JSON.stringify(reg2Body));

  await supabaseAdmin.auth.admin.updateUserById(customerProfileId, { email_confirm: true });
  const reg3 = await fetch(`${APP_URL}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '[SMOKE TEST] Signup Fix', email: customerEmail, password: 'TestPass123!' }),
  });
  const reg3Body = await reg3.json();
  check('Once verified, re-registering the SAME email correctly returns 409', reg3.status === 409, JSON.stringify(reg3Body));

  // ── Business flow ────────────────────────────────────────────────────
  console.log('\n── Business signup (/api/business/register) ──');
  const bizReg1 = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Signup Fix Owner', email: businessEmail, password: 'TestPass123!',
      businessName: '[SMOKE TEST] Signup Fix Biz', category: 'Eat & Drink',
      address: '1 Signup Fix Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const bizReg1Body = await bizReg1.json();
  check('First business registration succeeds (201)', bizReg1.status === 201, JSON.stringify(bizReg1Body));
  ({ profileId: businessProfileId, partnerId: businessPartnerId, locationId: businessLocationId } = bizReg1Body);

  const bizReg2 = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Signup Fix Owner', email: businessEmail, password: 'TestPass123!',
      businessName: '[SMOKE TEST] Signup Fix Biz', category: 'Eat & Drink',
      address: '1 Signup Fix Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const bizReg2Body = await bizReg2.json();
  check('Re-registering the SAME still-unverified business email returns 200, code=unconfirmed_resent (NOT 409)', bizReg2.status === 200 && bizReg2Body.code === 'unconfirmed_resent', JSON.stringify(bizReg2Body));

  await supabaseAdmin.auth.admin.updateUserById(businessProfileId, { email_confirm: true });
  const bizReg3 = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Signup Fix Owner', email: businessEmail, password: 'TestPass123!',
      businessName: '[SMOKE TEST] Signup Fix Biz', category: 'Eat & Drink',
      address: '1 Signup Fix Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  check('Once verified, re-registering the SAME business email correctly returns 409', bizReg3.status === 409, await bizReg3.text());

  console.log(`\n${passed} passed, ${failed} failed\n`);
}

main()
  .catch((err) => { console.error('FATAL:', err); failed++; })
  .finally(async () => {
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
  });
