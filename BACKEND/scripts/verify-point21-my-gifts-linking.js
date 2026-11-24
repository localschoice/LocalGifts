/**
 * Pre-launch QA point 21 — "My Gifts": if the recipient later registers/logs
 * in, is the received Gift correctly linked to My Gifts?
 *
 * Verifies BOTH real mechanisms live against the running dev server:
 *  1. Reveal-link claim (pre-existing, RCV-02) — recipient visits their
 *     reveal link while signed in -> recipient_profile_id set -> shows in My Gifts.
 *  2. NEW fix — recipient independently registers/logs in with the SAME
 *     email the gift was sent to, WITHOUT ever visiting the reveal link ->
 *     claimGuestReceivedGifts backfill -> shows in My Gifts.
 *  3. Negative control — a scheduled (not-yet-delivered) gift must NOT be
 *     auto-claimed by the email backfill.
 *
 * Usage: node scripts/verify-point21-my-gifts-linking.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function setupLocationAndGift() {
  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point21 QA ${RUN_ID}`,
    slug: `smoke-test-point21-qa-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie.', description_en: 'Test location.',
    address: 'Test Street 1', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value',
    title_nl: '[SMOKE TEST] Cadeaukaart', title_en: '[SMOKE TEST] Gift card',
    category: 'eat_drink', price_cents: 2000, value_cents: 2000, validity_days: 365, status: 'published',
  }).select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { location, gift };
}

async function insertInstance(gift, location, overrides) {
  const { data, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_template_id: gift.id,
    location_id: location.id,
    type: 'value',
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    value_cents: 2000, balance_cents: 2000, price_paid_cents: 2000,
    is_gift: true,
    buyer_email: `delivered+point21-buyer-${RUN_ID}@resend.dev`,
    ...overrides,
  }).select().single();
  if (error) throw new Error(`insertInstance: ${error.message}`);
  return { data };
}

async function registerCustomer(email, tag) {
  const res = await fetch(`${APP_URL}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `[SMOKE TEST] ${tag}`, email, password: PASSWORD, locale: 'en' }),
  });
  const body = await res.json();
  if (res.status !== 201) throw new Error(`register(${tag}) failed: ${res.status} ${JSON.stringify(body)}`);
  return body;
}

async function getMyGifts(customerId) {
  const { data: session, error } = await supabaseAnon.auth.signInWithPassword({ email: session_email_map.get(customerId), password: PASSWORD });
  if (error) throw error;
  const res = await fetch(`${APP_URL}/api/lg/me/gifts?status=active`, {
    headers: { Authorization: `Bearer ${session.session.access_token}` },
  });
  return res.json();
}

const session_email_map = new Map();

async function main() {
  console.log('\n🧪  Point 21 — My Gifts linking on register/login\n');
  const { location, gift } = await setupLocationAndGift();

  // ── Case 2 (the fix): independent registration, same recipient_email, never visits link ──
  const email2 = `delivered+point21-recipient2-${RUN_ID}@resend.dev`;
  const { data: inst2 } = await insertInstance(gift, location, {
    recipient_email: email2, status: 'delivered',
  });
  const user2 = await registerCustomer(email2, 'recipient2');
  session_email_map.set(user2.id, email2);
  await supabaseAdmin.auth.admin.updateUserById(user2.id, { email_confirm: true });

  // give the fire-and-forget backfill a moment
  await new Promise((r) => setTimeout(r, 1500));

  const { data: reread2 } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', inst2.id).single();
  check('Independent register (same recipient_email, no link visit) sets recipient_profile_id', reread2.recipient_profile_id === user2.id, `got ${reread2.recipient_profile_id}`);

  const myGifts2 = await getMyGifts(user2.id);
  const found2 = (myGifts2.gifts || myGifts2.data || myGifts2 || []).some?.((g) => g.id === inst2.id || g.gift_instance_id === inst2.id) ?? JSON.stringify(myGifts2).includes(inst2.id);
  check('That gift now appears in My Gifts via GET /api/lg/me/gifts', found2, JSON.stringify(myGifts2).slice(0, 300));

  // ── Case 3 (negative control): scheduled (not yet delivered) gift must NOT be auto-claimed ──
  const email3 = `delivered+point21-recipient3-${RUN_ID}@resend.dev`;
  const { data: inst3 } = await insertInstance(gift, location, {
    recipient_email: email3, status: 'scheduled', delivery_mode: 'scheduled', scheduled_at: new Date(Date.now() + 86400000).toISOString(),
  });
  const user3 = await registerCustomer(email3, 'recipient3');
  session_email_map.set(user3.id, email3);
  await supabaseAdmin.auth.admin.updateUserById(user3.id, { email_confirm: true });
  await new Promise((r) => setTimeout(r, 1500));
  const { data: reread3 } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id, status').eq('id', inst3.id).single();
  check('A not-yet-delivered (scheduled) gift is NOT auto-claimed by the email backfill', reread3.recipient_profile_id === null, `got ${JSON.stringify(reread3)}`);

  // ── Case 1 (pre-existing, regression check): reveal-link claim still works for a fresh account via login trigger ──
  const email1 = `delivered+point21-recipient1-${RUN_ID}@resend.dev`;
  const { data: inst1 } = await insertInstance(gift, location, {
    recipient_email: email1, status: 'delivered',
  });
  // Register with a DIFFERENT email first (so email-backfill doesn't apply), then claim by token, matching RCV-02 style.
  const otherEmail = `delivered+point21-recipient1-other-${RUN_ID}@resend.dev`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: otherEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] recipient1-other' } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] recipient1-other', email: otherEmail, locale: 'en' });
  const { data: sess1 } = await supabaseAnon.auth.signInWithPassword({ email: otherEmail, password: PASSWORD });
  const claimRes = await fetch(`${APP_URL}/api/lg/reveal/${inst1.secure_token}/claim`, {
    method: 'POST', headers: { Authorization: `Bearer ${sess1.session.access_token}` },
  });
  const claimBody = await claimRes.json();
  check('Reveal-link claim (RCV-02, pre-existing) still works after this change', claimRes.status === 200, `${claimRes.status} ${JSON.stringify(claimBody)}`);
  const { data: reread1 } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', inst1.id).single();
  check('recipient_profile_id set to the claiming (different-email) account', reread1.recipient_profile_id === authUser.user.id, `got ${reread1.recipient_profile_id}`);

  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`Test data (not cleaned up per project convention): location/gift under run ${RUN_ID}, instances ${inst1.id}, ${inst2.id}, ${inst3.id}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
