/**
 * TASK 34 — DIS-04, real first-time coverage: "Gift reaches cutoff/limit
 * while the user is viewing -> payment commit blocks safely, no extra paid
 * IssuedGift is created."
 *
 * `getPurchasableGift()` (services/lg.checkout.service.js) already
 * re-validates `status`/`end_date`/`quantity_limit` at the actual pay-
 * commit step (`controllers/lg.checkout.controller.js`'s `/pay` handler),
 * confirmed by direct code read — but no existing script exercised this
 * live. This creates a real intent while the gift is still purchasable,
 * then simulates it reaching its quantity_limit (as if another buyer just
 * took the last unit) WHILE the intent is still open, and confirms the
 * real /pay endpoint blocks safely with zero gift_instances created.
 *
 * Also covers the `end_date` cutoff (a gift's sales period ending) the
 * same way, as a second real case.
 *
 * Usage: node scripts/smoke-test-dis-04-cutoff.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

let pass = 0, fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function createIntent(giftId, buyerEmail) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_id: giftId, is_gift: false, buyer_email: buyerEmail }),
  });
  return { status: res.status, body: await res.json() };
}

async function payIntent(intentId) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  return { status: res.status, body: await res.json() };
}

async function main() {
  console.log('\n🧪 DIS-04 — cutoff/limit reached mid-session -> safe payment block\n');

  // Real fixture location + gift (quantity_limit=1, quantity_sold=0 at first)
  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] DIS-04 Location ${RUN_ID}`,
    slug: `smoke-test-dis04-loc-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie.', description_en: 'Test location.',
    address: 'Test Street 1', active: true,
    scan_token: randomHex(32),
  }).select().single();
  if (locErr) throw new Error(`location insert failed: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] DIS-04 Gift', title_en: '[SMOKE TEST] DIS-04 Gift',
    category: 'eat_drink', price_cents: 2000, status: 'published', quantity_limit: 1, quantity_sold: 0,
  }).select().single();
  if (giftErr) throw new Error(`gift insert failed: ${giftErr.message}`);

  console.log('── Case 1: quantity_limit reached while intent is open ──');
  const created1 = await createIntent(gift.id, `delivered+dis04-1-${RUN_ID}@resend.dev`);
  check('Intent created while gift still purchasable', created1.status === 201, JSON.stringify(created1.body));

  // Simulate another buyer taking the last unit WHILE this intent is open
  await supabaseAdmin.from('gifts').update({ quantity_sold: 1 }).eq('id', gift.id);

  const { count: beforeCount } = await supabaseAdmin.from('gift_instances').select('*', { count: 'exact', head: true }).eq('gift_template_id', gift.id);
  const payRes1 = await payIntent(created1.body.intent_id);
  check('Pay is blocked with a real 404, not silently allowed', payRes1.status === 404, JSON.stringify(payRes1.body));
  check('Error message is honest ("no longer available"), not a generic failure', payRes1.body.error === 'This gift is no longer available');
  const { count: afterCount } = await supabaseAdmin.from('gift_instances').select('*', { count: 'exact', head: true }).eq('gift_template_id', gift.id);
  check('Zero new gift_instances created by the blocked payment attempt', afterCount === beforeCount, `before=${beforeCount} after=${afterCount}`);

  console.log('\n── Case 2: sales end_date passes while intent is open ──');
  await supabaseAdmin.from('gifts').update({ quantity_sold: 0, quantity_limit: null }).eq('id', gift.id);
  const created2 = await createIntent(gift.id, `delivered+dis04-2-${RUN_ID}@resend.dev`);
  check('Second intent created while gift still purchasable', created2.status === 201, JSON.stringify(created2.body));

  // Simulate the merchant's sales cutoff passing WHILE this intent is open
  await supabaseAdmin.from('gifts').update({ end_date: new Date(Date.now() - 60_000).toISOString() }).eq('id', gift.id);

  const payRes2 = await payIntent(created2.body.intent_id);
  check('Pay is blocked with a real 404 once end_date has passed', payRes2.status === 404, JSON.stringify(payRes2.body));
  const { count: afterCount2 } = await supabaseAdmin.from('gift_instances').select('*', { count: 'exact', head: true }).eq('gift_template_id', gift.id);
  check('Still zero gift_instances for this gift after both blocked attempts', afterCount2 === 0, `count=${afterCount2}`);

  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`  Test data: location=${location.id} gift=${gift.id}\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌', err);
  process.exit(1);
});
