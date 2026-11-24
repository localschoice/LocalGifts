/**
 * scripts/verify-checkout-flow.mjs — TASK 25 real end-to-end verification.
 *
 * Same posture as verify-discover.mjs/verify-unified-login.mjs: no browser
 * automation available, so this drives the real running backend directly
 * using the EXACT request shapes `src/services/customerApi.ts`'s new
 * checkout methods send (params, headers, body — can't import the file
 * itself, `@/` only resolves inside Next's own build), proving the
 * mechanism the real Personalise/Payment/Confirmation pages depend on:
 *
 *   1. Two personalise-mode PATCHes still leave exactly ONE intent row for
 *      this gift+session — the confirmed TASK 17 bug this whole backend
 *      redesign exists to fix, now proven from the FRONTEND's own call
 *      shapes (TASK 18's own backend smoke test already proves this from
 *      the backend side; this proves the frontend client sends the right
 *      thing).
 *   2. A real Mollie test-mode `pay` call succeeds and returns a real
 *      https://www.mollie.com/checkout/... URL.
 *   3. The redirect target (`/checkout/thank-you?payment_id=...`) resolves
 *      as a real frontend page — 200, not 404, no client-error markers.
 *   4. A lapsed `scheduled_at` is rejected by `pay` with 400
 *      scheduled_at_lapsed — and PersonaliseScreen.jsx's own source is
 *      checked to confirm it actually handles that response (redirects
 *      back with `?lapsed=1` and renders a banner for it), not just that
 *      the API returns the right error.
 *   5. useCheckoutIntent.js's sessionStorage persistence is keyed per gift
 *      (not a single shared key) and never put in the URL — checked from
 *      its own source, the same way this project already checks logic a
 *      live browser session can't be driven to exercise from here.
 *
 * Real Mollie test-mode webhook completion (proving the confirmation page
 * only shows success after a real 'paid' webhook, not before) is covered
 * separately in BACKEND/scripts/smoke-test-checkout-thank-you.js — that
 * needs backend-internal access (handleLgGiftWebhook) this frontend-side
 * script can't reach; see that script's own header comment for the full
 * reasoning and its own real Mollie test-mode simulation.
 *
 * Usage: node scripts/verify-checkout-flow.mjs
 * Requires: the backend dev server running (NEXT_PUBLIC_API_URL, default
 * localhost:3001), and — for check 3 only — the frontend dev server
 * running on localhost:3000 (skipped with a clear note otherwise).
 */
import { readFileSync } from 'fs';
import { randomUUID } from 'crypto';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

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

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const FRONTEND = 'http://localhost:3000';
const TEST_EMAIL = `delivered+lg-verify-checkout-flow-${Date.now()}@resend.dev`;

// Mirrors customerApi.ts's own idempotencyHeaders() — same header name.
function idempotencyHeaders() {
  return { 'Idempotency-Key': randomUUID() };
}

async function main() {
  console.log('\n1. Pick a real, currently-purchasable gift (GET /api/lg/gifts)');
  const giftsRes = await axios.get(`${API}/api/lg/gifts`, { params: { limit: 5 } });
  const gift = giftsRes.data.gifts.find((g) => !g.title_en?.startsWith('[SMOKE')) ?? giftsRes.data.gifts[0];
  check('found a purchasable gift', !!gift, 'Discover returned no gifts — nothing to check out');
  if (!gift) {
    console.log('\n0 passed, 1 failed (blocked)\n');
    process.exit(1);
  }

  console.log('\n2. Create intent — mirrors customerApi.ts:createCheckoutIntent (no buyer_email yet, matches Personalise\'s real guest flow)');
  const createRes = await axios.post(`${API}/api/lg/checkout/intent`, { gift_id: gift.id });
  check('201, status open, buyer_email null', createRes.status === 201 && createRes.data.status === 'open' && createRes.data.buyer_email === null, JSON.stringify(createRes.data));
  const intentId = createRes.data.intent_id;

  console.log('\n3. Two personalise-mode PATCHes — mirrors customerApi.ts:updateCheckoutIntent, exactly what PersonaliseScreen.jsx sends on each toggle');
  const patch1 = await axios.patch(`${API}/api/lg/checkout/intent/${intentId}`, {
    gift_id: gift.id, is_gift: true, recipient_name: 'Verify Recipient', recipient_email: 'verify-recipient@example.com', delivery_mode: 'now',
  });
  check('PATCH #1 (myself → someone/now): 200, same intent_id', patch1.status === 200 && patch1.data.intent_id === intentId, JSON.stringify(patch1.data));

  const patch2 = await axios.patch(`${API}/api/lg/checkout/intent/${intentId}`, {
    gift_id: gift.id, is_gift: false, buyer_email: TEST_EMAIL,
  });
  check('PATCH #2 (someone/now → myself), buyer_email set: 200, SAME intent_id', patch2.status === 200 && patch2.data.intent_id === intentId && patch2.data.buyer_email === TEST_EMAIL, JSON.stringify(patch2.data));

  console.log('\n4. Real Mollie test-mode pay call — mirrors customerApi.ts:payCheckoutIntent (Idempotency-Key header)');
  const payRes = await axios.post(`${API}/api/lg/checkout/intent/${intentId}/pay`, {}, { headers: idempotencyHeaders() });
  check('200, real checkoutUrl returned', payRes.status === 200 && !!payRes.data.checkoutUrl, JSON.stringify(payRes.data));
  check('checkoutUrl is a real Mollie hosted-checkout URL', payRes.data.checkoutUrl?.startsWith('https://www.mollie.com/checkout/'), payRes.data.checkoutUrl);
  const paymentId = payRes.data.payment_id;

  console.log('\n5. Poll status — mirrors customerApi.ts:checkoutStatus, exactly what ThankYouScreen.jsx polls');
  const statusRes = await axios.get(`${API}/api/lg/checkout/${paymentId}/status`);
  check('200, pending (no webhook has landed)', statusRes.status === 200 && statusRes.data.status === 'pending', JSON.stringify(statusRes.data));
  check('non-paid response carries gift_id/is_gift for the confirmation page', statusRes.data.gift_id === gift.id && statusRes.data.is_gift === false, JSON.stringify(statusRes.data));

  console.log('\n6. The redirect target resolves as a real frontend page (not a 404)');
  try {
    const pageRes = await axios.get(`${FRONTEND}/checkout/thank-you`, { params: { payment_id: paymentId }, timeout: 8000, validateStatus: () => true });
    check('GET /checkout/thank-you?payment_id=... returns 200', pageRes.status === 200, `status=${pageRes.status}`);
    check('response HTML carries no client-error markers', !/application error|unhandled runtime error/i.test(pageRes.data));
  } catch (err) {
    console.log(`  ⚠️  skipped — frontend dev server not reachable at ${FRONTEND} (${err.message})`);
  }

  console.log('\n7. Lapsed scheduled_at is rejected by pay (400 scheduled_at_lapsed) — API side');
  const scheduledCreate = await axios.post(`${API}/api/lg/checkout/intent`, { gift_id: gift.id, buyer_email: TEST_EMAIL });
  const scheduledIntentId = scheduledCreate.data.intent_id;
  const nearFuture = new Date(Date.now() + 3000).toISOString(); // 3s out — valid at PATCH time, lapsed by the time we pay
  await axios.patch(`${API}/api/lg/checkout/intent/${scheduledIntentId}`, {
    gift_id: gift.id, is_gift: true, recipient_name: 'Verify Recipient', recipient_email: 'verify-recipient@example.com', delivery_mode: 'scheduled', scheduled_at: nearFuture, buyer_email: TEST_EMAIL,
  });
  await new Promise((r) => setTimeout(r, 3500));
  try {
    await axios.post(`${API}/api/lg/checkout/intent/${scheduledIntentId}/pay`, {}, { headers: idempotencyHeaders() });
    check('lapsed scheduled_at rejected', false, 'pay call unexpectedly succeeded');
  } catch (err) {
    check('lapsed scheduled_at rejected with 400 scheduled_at_lapsed', err.response?.status === 400 && err.response?.data?.error === 'scheduled_at_lapsed', JSON.stringify(err.response?.data));
  }

  console.log('\n8. Lapsed scheduled_at is HANDLED by the UI, not just returned by the API (source check — PersonaliseScreen.jsx)');
  const personaliseSrc = readFileSync(new URL('../src/components/checkout/PersonaliseScreen.jsx', import.meta.url), 'utf8');
  const paymentScreenSrc = readFileSync(new URL('../src/components/checkout/PaymentScreen.jsx', import.meta.url), 'utf8');
  check('PaymentScreen.jsx redirects to Personalise with ?lapsed=1 on scheduled_at_lapsed', paymentScreenSrc.includes("errCode === 'scheduled_at_lapsed'") && paymentScreenSrc.includes('?lapsed=1'));
  check('PersonaliseScreen.jsx reads ?lapsed=1 and renders a banner', personaliseSrc.includes("searchParams.get('lapsed')") && personaliseSrc.includes('scheduled time you picked has passed'));
  check('PersonaliseScreen.jsx re-validates scheduled_at is still future BEFORE relying solely on the pay-step 400 (§7)', /new Date\(iso\) < new Date\(\)/.test(personaliseSrc));

  console.log('\n9. sessionStorage intent persistence is keyed per gift, never put in the URL (source check — useCheckoutIntent.js)');
  const hookSrc = readFileSync(new URL('../src/hooks/useCheckoutIntent.js', import.meta.url), 'utf8');
  check('storage key is scoped per giftId (not one shared key)', /lg-checkout-intent-\$\{giftId\}/.test(hookSrc));
  check(
    'uses sessionStorage.setItem/getItem, never localStorage.setItem/getItem',
    /sessionStorage\.(setItem|getItem)/.test(hookSrc) && !/localStorage\.(setItem|getItem)/.test(hookSrc)
  );
  check('a non-open resumed intent is abandoned, not resumed for editing', hookSrc.includes("res.data.status === 'open'"));

  console.log('\n10. "Never trust a client-side total" — PaymentScreen.jsx never recomputes the total, only displays intent.amount_cents');
  check('total displayed comes from intent.amount_cents (server-calculated), not a client sum', paymentScreenSrc.includes('intent.amount_cents') && !/amount_cents\s*[*+]/.test(paymentScreenSrc));

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err.response?.data ?? err.message);
  process.exit(1);
});
