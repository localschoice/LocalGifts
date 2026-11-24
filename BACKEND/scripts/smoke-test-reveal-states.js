/**
 * scripts/smoke-test-reveal-states.js
 *
 * TASK 26 (Receive/Reveal Landing + Claim-to-My-Gifts) — Part A's fix
 * (distinguishing refunded/cancelled from a genuinely invalid token) plus
 * the full set of dead/alive reveal states GET /api/lg/reveal/:secure_token
 * must now correctly report, against the real running server + real
 * Supabase writes.
 *
 * What this proves:
 *   1. A refunded instance's reveal token returns a REAL, distinct 200
 *      { status: 'refunded', ... } response — not the same 404 a
 *      genuinely nonexistent token gets (the confirmed Part A gap).
 *   2. A cancelled instance behaves the same way.
 *   3. The refunded/cancelled response is genuinely minimal — no
 *      `personal_message`/`value_cents`/`balance_cents`/`qr_code_base64` —
 *      a dead gift's private contents aren't still exposed.
 *   4. A genuinely nonexistent token still gets a real 404 (regression —
 *      the fix must not have widened the minimal-response branch to cover
 *      "not found" too).
 *   5. `expired` and `redeemed` (already-used) were already correctly
 *      revealable before this task — re-confirmed unchanged, plus the new
 *      `redeemed_at` field this task adds for the redeemed case.
 *   6. `delivered` (a normal, alive gift) is unaffected — full payload,
 *      real QR.
 *   7. Pre-launch QA fix (point 18): `scheduled` (not yet due) — a real,
 *      live-confirmed bug where the full reveal endpoint generated and
 *      returned a real, working redemption QR code before the gift's own
 *      scheduled delivery time. Both `getReveal` and `getRevealTeaser` now
 *      gate on the same `isRevealable()` source of truth the service
 *      itself uses — bare status only, no QR/personalisation leak.
 *
 * Uses [SMOKE TEST] labeling. Not cleaned up (established convention).
 *
 * Usage: node scripts/smoke-test-reveal-states.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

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

async function setupLocationAndGift() {
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Reveal States QA ${RUN_ID}`,
      slug: `smoke-test-reveal-states-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor geautomatiseerde reveal-states tests.',
      description_en: 'Test location for automated reveal-states smoke tests.',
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
    buyer_email: `delivered+reveal-states-${RUN_ID}@resend.dev`,
    buyer_name: 'Smoke Test Sender',
    is_gift: true,
    recipient_name: 'Smoke Test Recipient',
    recipient_email: `delivered+reveal-states-recipient-${RUN_ID}@resend.dev`,
    personal_message: 'Enjoy your dinner!',
    price_paid_cents: gift.price_cents,
    delivered_at: new Date().toISOString(),
    ...overrides,
  }).select().single();
}

async function getReveal(token) {
  const res = await fetch(`${APP_URL}/api/lg/reveal/${token}`);
  return { status: res.status, body: await res.json() };
}

async function getRevealTeaser(token) {
  const res = await fetch(`${APP_URL}/api/lg/reveal/${token}/teaser`);
  return { status: res.status, body: await res.json() };
}

async function main() {
  console.log('');
  console.log('🧪  TASK 26 — Reveal States Smoke Test (Part A)');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  console.log('── Setup ─────────────────────────────────────────────');
  const { gift } = await setupLocationAndGift();
  console.log(`  gift: ${gift.id}`);
  console.log('');

  console.log('── Test 1: a genuinely nonexistent token still gets a real 404 ──');
  const fakeToken = crypto.randomBytes(32).toString('hex');
  const notFound = await getReveal(fakeToken);
  check('nonexistent token: 404', notFound.status === 404, JSON.stringify(notFound.body));
  console.log('');

  console.log('── Test 2: refunded instance — distinct 200, not the same 404 ──');
  const { data: refunded } = await insertInstance(gift, { status: 'refunded' });
  const refundedRes = await getReveal(refunded.secure_token);
  check('refunded token: 200 (not 404 — the confirmed Part A gap)', refundedRes.status === 200, JSON.stringify(refundedRes.body));
  check('refunded response reports status: "refunded"', refundedRes.body.status === 'refunded');
  check('refunded response carries gift title/location for the UI card', !!refundedRes.body.gift && !!refundedRes.body.location);
  check('refunded response omits personal_message (dead gift, private content not still exposed)', refundedRes.body.personal_message === undefined);
  check('refunded response omits value_cents/balance_cents', refundedRes.body.value_cents === undefined && refundedRes.body.balance_cents === undefined);
  check('refunded response omits qr_code_base64 (no QR generated for a dead gift)', refundedRes.body.qr_code_base64 === undefined);
  console.log('');

  console.log('── Test 3: cancelled instance — same distinct treatment ──');
  const { data: cancelled } = await insertInstance(gift, { status: 'cancelled' });
  const cancelledRes = await getReveal(cancelled.secure_token);
  check('cancelled token: 200, status: "cancelled"', cancelledRes.status === 200 && cancelledRes.body.status === 'cancelled', JSON.stringify(cancelledRes.body));
  console.log('');

  console.log('── Test 4: expired — already worked before this task, re-confirmed unchanged ──');
  const { data: expired } = await insertInstance(gift, { status: 'expired', expires_at: '2020-01-01T00:00:00.000Z' });
  const expiredRes = await getReveal(expired.secure_token);
  check('expired token: 200, status: "expired", full payload (expires_at present)', expiredRes.status === 200 && expiredRes.body.status === 'expired' && !!expiredRes.body.expires_at, JSON.stringify(expiredRes.body));
  check('expired response still carries personal_message (was already revealable, not the Part A gap)', expiredRes.body.personal_message !== undefined);
  console.log('');

  console.log('── Test 5: redeemed (already used) — already worked before; new redeemed_at field ──');
  const { data: redeemedInstance } = await insertInstance(gift, { status: 'redeemed' });
  const { error: redemptionErr } = await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: redeemedInstance.id,
    location_id: gift.location_id,
    result: 'success',
    redeemed_at: new Date().toISOString(),
    amount_cents: gift.price_cents,
  });
  if (redemptionErr) console.log(`  ⚠️  could not insert gift_redemptions row (${redemptionErr.message}) — redeemed_at check will show null, not a failure of the reveal fix itself`);
  const redeemedRes = await getReveal(redeemedInstance.secure_token);
  check('redeemed token: 200, status: "redeemed"', redeemedRes.status === 200 && redeemedRes.body.status === 'redeemed', JSON.stringify(redeemedRes.body));
  check('redeemed response carries redeemed_at (TASK 26 addition, for mock 052\'s "Used <date>")', !!redeemedRes.body.redeemed_at, JSON.stringify(redeemedRes.body));
  console.log('');

  console.log('── Test 6: delivered (a normal, alive gift) — fully unaffected ──');
  const { data: delivered } = await insertInstance(gift, { status: 'delivered' });
  const deliveredRes = await getReveal(delivered.secure_token);
  check('delivered token: 200, full payload, real QR', deliveredRes.status === 200 && !!deliveredRes.body.qr_code_base64 && deliveredRes.body.personal_message === 'Enjoy your dinner!', JSON.stringify(deliveredRes.body).slice(0, 200));
  console.log('');

  console.log('── Test 7: scheduled (not yet due) — pre-launch QA fix (point 18), real premature-reveal bug ──');
  // Real, live-confirmed bug: this used to fall through getReveal's old
  // DEAD_STATUSES check (only refunded/cancelled) into the full-detail
  // branch, generating and returning a REAL, working redemption QR code
  // before the gift's own scheduled delivery time — confirmed live before
  // the fix, now gated on the same isRevealable() the service itself uses.
  const { data: scheduled } = await insertInstance(gift, { status: 'scheduled', delivered_at: null, scheduled_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
  const scheduledRes = await getReveal(scheduled.secure_token);
  check('scheduled token: 200, status: "scheduled"', scheduledRes.status === 200 && scheduledRes.body.status === 'scheduled', JSON.stringify(scheduledRes.body));
  check('scheduled response omits qr_code_base64 (the real bug this closes — no premature QR)', scheduledRes.body.qr_code_base64 === undefined, JSON.stringify(scheduledRes.body));
  check('scheduled response omits personal_message/recipient_name/sender_name', scheduledRes.body.personal_message === undefined && scheduledRes.body.recipient_name === undefined && scheduledRes.body.sender_name === undefined);
  check('scheduled response omits value_cents/balance_cents', scheduledRes.body.value_cents === undefined && scheduledRes.body.balance_cents === undefined);
  check('scheduled response still carries gift title/location for a "coming soon" style card', !!scheduledRes.body.gift && !!scheduledRes.body.location);

  const scheduledTeaserRes = await getRevealTeaser(scheduled.secure_token);
  check('scheduled teaser: 200, bare status only, no sender/recipient/message leak', scheduledTeaserRes.status === 200 && scheduledTeaserRes.body.status === 'scheduled' && scheduledTeaserRes.body.sender_name === undefined && scheduledTeaserRes.body.recipient_name === undefined && scheduledTeaserRes.body.personal_message === undefined, JSON.stringify(scheduledTeaserRes.body));
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');

  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
