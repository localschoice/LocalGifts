/**
 * scripts/smoke-test-audit-events.js
 *
 * Phase 2, TASK 4 — live smoke test of Audit Logging.
 *
 * What this proves, end-to-end against the real running server and real
 * Supabase writes (same pattern as the other scripts/smoke-test-*.js):
 *   1. A real gift publish produces a real, correct audit_events row
 *      (actor=business owner, entity=the gift, action=gift_published).
 *   2. A real team member role change produces a row with a genuine
 *      before/after metadata snapshot.
 *   3. A real admin capability toggle produces a row with actor_type=admin.
 *   4. A real gift redemption via the PUBLIC (unauthenticated, scan_token-
 *      gated) flow produces a row with actor_type=system — proving the
 *      "no login, but still audited" path works.
 *   5. The table is genuinely insert-only: a raw SQL UPDATE and a raw SQL
 *      DELETE against a real row both fail with the DB-level trigger's
 *      exception — not just "no code path happens to call it," an actual
 *      enforced guarantee.
 *   6. GET /api/admin/partners/:id/audit-events lists everything, and its
 *      `action` filter works.
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for every prior smoke-test script in this repo.
 *
 * Usage: node scripts/smoke-test-audit-events.js
 * Requires: the local dev server running on PORT.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const OWNER_EMAIL = `audit-smoketest-owner-${RUN_ID}@example.com`;
const OWNER_PASSWORD = `SmokeTest!${RUN_ID}`;
const ADMIN_EMAIL = `audit-smoketest-admin-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

async function latestEventFor(partnerId, action) {
  const { data } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('partner_id', partnerId)
    .eq('action', action)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function main() {
  console.log('');
  console.log('🧪  TASK 4 — Audit Logging Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const { data: ownerAuth, error: ownerAuthErr } = await supabaseAdmin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
    user_metadata: { name: 'Audit Smoke Test Owner' },
  });
  if (ownerAuthErr) throw new Error(`Failed to create test owner: ${ownerAuthErr.message}`);
  const ownerProfileId = ownerAuth.user.id;

  await supabaseAdmin.from('profiles').insert({ id: ownerProfileId, name: 'Audit Smoke Test Owner', email: OWNER_EMAIL, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerProfileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Audit QA ${RUN_ID}`,
      email: OWNER_EMAIL,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: ownerProfileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`Failed to create test partner: ${partnerErr.message}`);
  console.log(`  Created test partner: ${partner.id}`);

  const scanToken = crypto.randomBytes(32).toString('hex');
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Audit QA Location ${RUN_ID}`,
      slug: `smoke-test-audit-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor audit logging tests.',
      description_en: 'Test location for audit logging smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
      scan_token: scanToken,
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);
  console.log(`  Created test location: ${location.id}`);

  // Pre-enable gifts capability + an active subscription directly, so this
  // smoke test isolates AUDIT LOGGING rather than re-proving Task 2/3's
  // own gates (already proven in their own smoke tests).
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partner.id,
    plan_type: 'regular',
    status: 'active',
    price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });
  console.log('  Pre-enabled gifts capability + active subscription directly (isolating audit logging under test)');

  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  console.log(`  Created test admin: ${adminUser.id}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  if (signInErr) throw new Error(`Owner sign-in failed: ${signInErr.message}`);
  const ownerAuthHeader = { Authorization: `Bearer ${session.session.access_token}` };
  console.log('');

  // ── Test 1: Gift publish → audit_events row ───────────────────────────
  console.log('── Test 1: Gift publish produces a correct audit row ──');

  const createGiftRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: 500,
    }),
  });
  const gift = await createGiftRes.json();
  check('Gift created', createGiftRes.status === 201 && !!gift.id, JSON.stringify(gift));

  const publishRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: ownerAuthHeader,
  });
  check('Gift publish succeeded', publishRes.status === 200, `status=${publishRes.status}`);

  const publishEvent = await latestEventFor(partner.id, AUDIT_ACTION.GIFT_PUBLISHED);
  check(
    'audit_events row: gift_published, entity_type=gift, entity_id=the gift, actor_type=business_owner, actor_id=the owner profile',
    publishEvent?.entity_type === 'gift' &&
      publishEvent?.entity_id === gift.id &&
      publishEvent?.actor_type === 'business_owner' &&
      publishEvent?.actor_id === ownerProfileId &&
      publishEvent?.metadata?.from === 'draft' &&
      publishEvent?.metadata?.to === 'published',
    JSON.stringify(publishEvent)
  );
  console.log('');

  // ── Test 2: Team member role change → before/after metadata ──────────
  console.log('── Test 2: Team member update produces a before/after snapshot ──');

  const inviteRes = await fetch(`${APP_URL}/api/business/team/invite`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Smoke Test Staff', email: `audit-smoketest-staff-${RUN_ID}@example.com`, base_role: 'staff', permission_templates: ['claim_staff'] }),
  });
  const inviteBody = await inviteRes.json();
  check('Team member invited', inviteRes.status === 201 && !!inviteBody?.member?.id, JSON.stringify(inviteBody));
  const memberId = inviteBody?.member?.id;

  const inviteEvent = await latestEventFor(partner.id, AUDIT_ACTION.TEAM_MEMBER_INVITED);
  check('audit_events row for the invite, entity_id=the new member', inviteEvent?.entity_id === memberId, JSON.stringify(inviteEvent));

  const updateRes = await fetch(`${APP_URL}/api/business/team/${memberId}`, {
    method: 'PATCH',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_role: 'staff', permission_templates: ['claim_staff', 'order_staff'] }),
  });
  check('Team member updated', updateRes.status === 200, `status=${updateRes.status}`);

  const updateEvent = await latestEventFor(partner.id, AUDIT_ACTION.TEAM_MEMBER_UPDATED);
  check(
    'audit_events row has a real before/after: before=[claim_staff], after=[claim_staff,order_staff]',
    JSON.stringify(updateEvent?.metadata?.before?.permission_templates) === JSON.stringify(['claim_staff']) &&
      JSON.stringify(updateEvent?.metadata?.after?.permission_templates) === JSON.stringify(['claim_staff', 'order_staff']),
    JSON.stringify(updateEvent?.metadata)
  );
  console.log('');

  // ── Test 3: Admin capability toggle → actor_type=admin ────────────────
  console.log('── Test 3: Admin capability change records actor_type=admin ──');

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminToken = (await adminLoginRes.json()).token;
  check('Admin login succeeds', adminLoginRes.status === 200 && !!adminToken, '');

  const toggleRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/capabilities/gifts`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  check('Admin toggled gifts capability off', toggleRes.status === 200, `status=${toggleRes.status}`);

  const capabilityEvent = await latestEventFor(partner.id, AUDIT_ACTION.CAPABILITY_CHANGED);
  check(
    'audit_events row: actor_type=admin, actor_id=the admin, metadata before=true after=false',
    capabilityEvent?.actor_type === 'admin' && capabilityEvent?.actor_id === adminUser.id && capabilityEvent?.metadata?.before === true && capabilityEvent?.metadata?.after === false,
    JSON.stringify(capabilityEvent)
  );
  console.log('');

  // ── Test 4: Public (unauthenticated) redemption → actor_type=system ──
  console.log('── Test 4: Public scan redemption records actor_type=system ──');

  // Re-enable gifts + republish so the public redeem path has something
  // purchasable to work with — a raw gift_instances insert (no real
  // checkout) is enough since we're testing the redemption audit hook
  // directly, not re-proving the checkout flow (already covered by
  // scripts/smoke-test-lg-webhook.js).
  await supabaseAdmin.from('business_capabilities').update({ enabled: true }).eq('partner_id', partner.id).eq('capability', 'gifts');

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const secureToken = crypto.randomBytes(32).toString('hex');
  const { data: instance, error: instanceErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: secureToken,
      gift_template_id: gift.id,
      location_id: location.id,
      type: 'value',
      buyer_email: OWNER_EMAIL,
      value_cents: 500,
      balance_cents: 500,
      price_paid_cents: 100,
      status: 'delivered',
      delivered_at: new Date().toISOString(),
    })
    .select()
    .single();
  check('Synthetic gift_instances row created for the redemption test', !instanceErr && !!instance, instanceErr?.message);

  const redeemRes = await fetch(`${APP_URL}/api/lg/scan/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scan_token: scanToken, gift_id_public: giftIdPublic, amount_cents: 500 }),
  });
  const redeemBody = await redeemRes.json();
  check('Public redemption succeeded', redeemRes.status === 200 && redeemBody?.result === 'success', JSON.stringify(redeemBody));

  const redeemEvent = await latestEventFor(partner.id, AUDIT_ACTION.GIFT_REDEEMED);
  check(
    'audit_events row: actor_type=system, actor_id=null (no login on the public scan flow)',
    redeemEvent?.actor_type === 'system' && redeemEvent?.actor_id === null && redeemEvent?.entity_id === instance.id,
    JSON.stringify(redeemEvent)
  );
  console.log('');

  // ── Test 5: Genuinely insert-only — raw UPDATE/DELETE both rejected ──
  console.log('── Test 5: Table is insert-only at the DB level (not just app discipline) ──');

  const { error: updateAttemptErr } = await supabaseAdmin
    .from('audit_events')
    .update({ reason: 'tampering attempt' })
    .eq('id', publishEvent.id);
  check('Raw UPDATE against a real row is rejected by the DB trigger', !!updateAttemptErr, updateAttemptErr ? updateAttemptErr.message : '(no error — UPDATE succeeded, this is bad)');

  const { error: deleteAttemptErr } = await supabaseAdmin
    .from('audit_events')
    .delete()
    .eq('id', publishEvent.id);
  check('Raw DELETE against a real row is rejected by the DB trigger', !!deleteAttemptErr, deleteAttemptErr ? deleteAttemptErr.message : '(no error — DELETE succeeded, this is bad)');

  const { data: stillThere } = await supabaseAdmin.from('audit_events').select('id, reason').eq('id', publishEvent.id).maybeSingle();
  check('The row is untouched after both attempts (reason still null, row still exists)', stillThere?.id === publishEvent.id && stillThere?.reason === null, JSON.stringify(stillThere));
  console.log('');

  // ── Test 6: Admin read endpoint + filtering ───────────────────────────
  console.log('── Test 6: GET /api/admin/partners/:id/audit-events ──────');

  const listRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/audit-events`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const listBody = await listRes.json();
  check('Lists at least 5 events (publish, invite, update, capability, redeem)', listRes.status === 200 && listBody.total >= 5, JSON.stringify({ total: listBody.total }));

  const filteredRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/audit-events?action=${AUDIT_ACTION.GIFT_PUBLISHED}`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const filteredBody = await filteredRes.json();
  check('action filter returns only gift_published events', filteredRes.status === 200 && filteredBody.total === 1 && filteredBody.events[0].action === 'gift_published', JSON.stringify(filteredBody));

  const badFilterRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/audit-events?action=not_a_real_action`, { headers: { Authorization: `Bearer ${adminToken}` } });
  check('Unknown action filter is rejected with 400', badFilterRes.status === 400, `status=${badFilterRes.status}`);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    admin:    ${adminUser.id} (${ADMIN_EMAIL})`);
  console.log(`    profile:  ${ownerProfileId} (${OWNER_EMAIL})`);
  console.log(`    partner:  ${partner.id}`);
  console.log(`    location: ${location.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
