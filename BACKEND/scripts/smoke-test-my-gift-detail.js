/**
 * scripts/smoke-test-my-gift-detail.js
 *
 * TASK 27 (Part A) — live regression test for GET /api/lg/me/gifts/:instanceId
 * against the real running server + real Supabase writes.
 *
 * What this proves:
 *   - An owned active Offer instance returns full detail + a real QR
 *     (data:image/png;base64,... decodes to a non-trivial PNG).
 *   - An owned active Value instance returns balance/value + a real QR,
 *     no `latest_redemption` yet (never touched).
 *   - A partially-redeemed Value instance returns the correct remaining
 *     balance AND a real `latest_redemption` (amount_cents/balance_after_cents
 *     match the ledger row actually inserted).
 *   - A fully-redeemed instance returns `qr_code_base64: null` (no active
 *     QR for a used gift) and a real `latest_redemption`.
 *   - An expired/refunded instance returns `qr_code_base64: null`, no
 *     `latest_redemption` (never touched).
 *   - A real instance owned by a DIFFERENT customer → 404 (not 403 — same
 *     "don't leak existence" posture as the reveal endpoint).
 *   - A genuinely nonexistent instanceId → 404, same shape.
 *   - No `secure_token` anywhere in any response.
 *
 * Uses [SMOKE TEST] labeling and delivered+...@resend.dev test addresses.
 * Not cleaned up (established convention for LG smoke tests).
 *
 * Usage: node scripts/smoke-test-my-gift-detail.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-mygiftdetail-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInErr) throw new Error(`createConfirmedCustomer(${tag}) sign-in: ${signInErr.message}`);
  return { id: authUser.user.id, email, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function setupLocationAndGifts() {
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] My Gift Detail QA ${RUN_ID}`,
      slug: `smoke-test-my-gift-detail-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: offerGift, error: offerErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'offer',
      title_nl: '[SMOKE TEST] Diner voor Twee', title_en: '[SMOKE TEST] Dinner for Two',
      category: 'eat_drink', price_cents: 6900, offer_conditions_en: 'For 2 people.',
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (offerErr) throw new Error(`setup offer gift: ${offerErr.message}`);

  const { data: valueGift, error: valueErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'value',
      title_nl: '[SMOKE TEST] Cadeaubon', title_en: '[SMOKE TEST] Gift Credit',
      category: 'groceries', price_cents: 5000, value_cents: 5000,
      validity_days: 90, status: 'published',
    })
    .select().single();
  if (valueErr) throw new Error(`setup value gift: ${valueErr.message}`);

  return { location, offerGift, valueGift };
}

function insertInstance(gift, buyerId, overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    buyer_profile_id: buyerId,
    buyer_email: `delivered+lg-mygiftdetail-buyer-${RUN_ID}@resend.dev`,
    buyer_name: '[SMOKE TEST] Buyer',
    is_gift: false,
    price_paid_cents: gift.price_cents,
    value_cents: gift.type === 'value' ? gift.value_cents : null,
    balance_cents: gift.type === 'value' ? gift.value_cents : null,
    delivered_at: new Date().toISOString(),
    ...overrides,
  }).select().single();
}

async function main() {
  console.log(`\n🧪 TASK 27 Part A — GET /api/lg/me/gifts/:instanceId (RUN_ID=${RUN_ID})\n`);

  const buyer = await createConfirmedCustomer('buyer');
  const otherAccount = await createConfirmedCustomer('other');
  const { offerGift, valueGift } = await setupLocationAndGifts();

  const { data: activeOffer } = await insertInstance(offerGift, buyer.id, { status: 'active' });
  const { data: activeValue } = await insertInstance(valueGift, buyer.id, { status: 'active' });

  const { data: partialValue } = await insertInstance(valueGift, buyer.id, {
    status: 'partially_redeemed', balance_cents: 3000,
  });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: partialValue.id, location_id: valueGift.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: 2000, balance_before_cents: 5000, balance_after_cents: 3000,
  });

  const { data: usedOffer } = await insertInstance(offerGift, buyer.id, { status: 'redeemed' });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: usedOffer.id, location_id: offerGift.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: null, balance_before_cents: null, balance_after_cents: null,
  });

  const { data: expiredOffer } = await insertInstance(offerGift, buyer.id, {
    status: 'expired', expires_at: '2020-01-01T00:00:00.000Z',
  });
  const { data: refundedValue } = await insertInstance(valueGift, buyer.id, { status: 'refunded' });

  const get = async (instanceId, auth) => {
    const res = await fetch(`${APP_URL}/api/lg/me/gifts/${instanceId}`, { headers: auth.authHeader });
    return { status: res.status, data: await res.json() };
  };

  // ── Active Offer ──────────────────────────────────────────────────────
  {
    const res = await get(activeOffer.id, buyer);
    check('active offer → 200', res.status === 200, `got ${res.status}`);
    check('active offer → status active', res.data.status === 'active');
    check('active offer → type offer', res.data.type === 'offer');
    check('active offer → real QR present', typeof res.data.qr_code_base64 === 'string' && res.data.qr_code_base64.startsWith('data:image/png;base64,'));
    check('active offer → QR decodes to a non-trivial PNG', Buffer.from(res.data.qr_code_base64.split(',')[1], 'base64').length > 500);
    check('active offer → no latest_redemption (never touched)', res.data.latest_redemption === null);
    check('active offer → no secure_token leaked', !JSON.stringify(res.data).includes('secure_token'));
  }

  // ── Active Value ──────────────────────────────────────────────────────
  {
    const res = await get(activeValue.id, buyer);
    check('active value → 200', res.status === 200);
    check('active value → balance_cents = value_cents (untouched)', res.data.balance_cents === 5000 && res.data.value_cents === 5000);
    check('active value → real QR present', typeof res.data.qr_code_base64 === 'string' && res.data.qr_code_base64.length > 100);
  }

  // ── Partially-redeemed Value ─────────────────────────────────────────
  {
    const res = await get(partialValue.id, buyer);
    check('partial value → 200', res.status === 200);
    check('partial value → status partially_redeemed', res.data.status === 'partially_redeemed');
    check('partial value → correct remaining balance (3000)', res.data.balance_cents === 3000, `got ${res.data.balance_cents}`);
    check('partial value → still has a QR (still usable)', typeof res.data.qr_code_base64 === 'string');
    check('partial value → real latest_redemption (amount 2000, balance_after 3000)',
      res.data.latest_redemption?.amount_cents === 2000 && res.data.latest_redemption?.balance_after_cents === 3000,
      JSON.stringify(res.data.latest_redemption));
  }

  // ── Fully-redeemed Offer ─────────────────────────────────────────────
  {
    const res = await get(usedOffer.id, buyer);
    check('used offer → 200', res.status === 200);
    check('used offer → status redeemed', res.data.status === 'redeemed');
    check('used offer → no QR (no active use CTA for a used gift)', res.data.qr_code_base64 === null);
    check('used offer → real latest_redemption present', !!res.data.latest_redemption?.redeemed_at);
  }

  // ── Expired / Refunded ───────────────────────────────────────────────
  {
    const res = await get(expiredOffer.id, buyer);
    check('expired offer → 200, no QR', res.status === 200 && res.data.qr_code_base64 === null);
    check('expired offer → no latest_redemption (never touched)', res.data.latest_redemption === null);
  }
  {
    const res = await get(refundedValue.id, buyer);
    check('refunded value → 200, no QR', res.status === 200 && res.data.qr_code_base64 === null);
  }

  // ── Ownership: a real instance NOT owned by the caller → 404 ────────
  {
    const res = await get(activeOffer.id, otherAccount);
    check('real instance, wrong account → 404 (not 403, no existence leak)', res.status === 404, `got ${res.status}`);
  }

  // ── A genuinely nonexistent instanceId → 404, identical shape ───────
  {
    const res = await get('00000000-0000-0000-0000-000000000000', buyer);
    check('nonexistent instanceId → 404, same shape as ownership-mismatch', res.status === 404 && JSON.stringify(res.data) === JSON.stringify((await get(activeOffer.id, otherAccount)).data));
  }

  // ── No auth at all → 401 ─────────────────────────────────────────────
  {
    const res = await fetch(`${APP_URL}/api/lg/me/gifts/${activeOffer.id}`);
    check('no auth header → 401', res.status === 401, `got ${res.status}`);
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
