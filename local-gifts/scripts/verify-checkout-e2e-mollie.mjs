// #42 / #43 - complete checkout through the REAL Mollie test checkout (and the real webhook via ngrok).
// Scenarios: paid (mobile + desktop), failed, cancelled, expired, and a rapid double-click on Pay.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000';
const GIFT = process.env.E2E_GIFT_ID || 'ef554beb-a2e6-4a2a-b17f-7135af902c9c';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 170) : ''}`); };
const stamp = Date.now();
const buyers = [];
const browser = await chromium.launch();

const intentsFor = async (buyerEmail) => (await db.from('lg_checkout_intents').select('id, status, amount_cents, recipient_email, delivery_mode, is_gift').eq('buyer_email', buyerEmail)).data ?? [];
const paymentsFor = async (intentIds) => (intentIds.length ? (await db.from('payments').select('id, status, amount_cents, mollie_payment_id, checkout_intent_id').in('checkout_intent_id', intentIds)).data : []) ?? [];
const instancesFor = async (paymentIds) => (paymentIds.length ? (await db.from('gift_instances').select('id, status, recipient_email, gift_template_id, price_paid_cents, delivered_at, is_gift').in('payment_id', paymentIds)).data : []) ?? [];
const waitFor = async (fn, ms = 60000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 2000)); } };

// Gift page -> Personalise -> Payment, returns the page parked on the payment page with details filled in.
async function toPayment(viewport, tag) {
  const buyerEmail = `delivered+e2e-${stamp}-${tag}@resend.dev`;
  buyers.push(buyerEmail);
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/gift/${GIFT}`, { waitUntil: 'load', timeout: 150000 });
  await p.getByRole('button', { name: 'Choose this Gift' }).last().click();
  await p.waitForURL(/personalise/, { timeout: 60000 });
  await p.locator('#recipientEmailConfirm').waitFor({ timeout: 90000 });
  await p.locator('#recipientName').fill('Noa E2E');
  await p.locator('#recipientEmail').fill(`delivered+e2e-rec-${stamp}-${tag}@resend.dev`);
  await p.locator('#recipientEmailConfirm').fill(`delivered+e2e-rec-${stamp}-${tag}@resend.dev`);
  await p.getByRole('button', { name: /^(continue|doorgaan)$/i }).last().click(); // step 1 -> 2
  await p.getByText(/^(Birthday|Verjaardag)$/).first().click();
  await p.getByRole('button', { name: /^(continue|doorgaan)$/i }).last().click(); // step 2 -> 3 (review)
  await p.locator('#detailsConfirmed').check();
  await p.getByRole('button', { name: /continue to payment|doorgaan naar betalen/i }).last().click();
  await p.waitForURL(/payment/, { timeout: 60000 });
  await p.locator('#buyerName').fill('E2E Buyer');
  await p.locator('#buyerEmail').fill(buyerEmail);
  return { p, buyerEmail };
}

async function payOnMollie(p, finalState) {
  await p.waitForURL(/mollie\.com\/checkout\/(select-method|ideal)/, { timeout: 60000 }); // iDEAL is preselected on our Payment step
  await p.waitForURL(/select-issuer/, { timeout: 30000 });
  await p.getByText('ING', { exact: true }).first().click();
  await p.locator(`input[name="final_state"][value="${finalState}"]`).waitFor({ timeout: 30000 });
  await p.locator(`input[name="final_state"][value="${finalState}"]`).check();
  await p.getByRole('button', { name: /continue/i }).click();
}

try {
  for (const [label, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    console.log(`\n=== PAID, iDEAL, ${label} ===`);
    const { p, buyerEmail } = await toPayment(vp, `paid-${label}`);
    const review = await p.locator('body').innerText();
    check('Review shows gift price, service fee and the total', /€\s?59,00/.test(review) && /Service fee/i.test(review) && /€\s?61,29/.test(review));
    await p.getByRole('button', { name: /^(pay|betaal) /i }).last().click();
    await payOnMollie(p, 'paid');
    await p.waitForURL(/localhost:3000\/checkout\/thank-you/, { timeout: 60000 }).catch(() => {});
    check('Back on the thank-you page after paying', /thank-you/.test(p.url()), p.url());
    const success = await p.getByText(/on its way|gift (sent|scheduled)|payment (received|successful)|thank you|bedankt|onderweg|cadeau (verstuurd|gepland)/i).first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
    check('Thank-you page confirms success', success, (await p.locator('h1').first().innerText().catch(() => '')));
    const intents = await intentsFor(buyerEmail);
    const pays = await paymentsFor(intents.map((i) => i.id));
    const insts = await waitFor(async () => { const r = await instancesFor(pays.map((x) => x.id)); return r.length ? r : null; });
    check('Exactly one payment, marked paid, for the right total', pays.length === 1 && pays[0].status === 'paid' && pays[0].amount_cents === 6129, JSON.stringify(pays.map((x) => [x.status, x.amount_cents])));
    check('Exactly one Gift was created (no duplicates)', insts?.length === 1, insts?.length);
    check('The Gift has the right recipient, price and gift', insts?.[0]?.recipient_email === `delivered+e2e-rec-${stamp}-paid-${label}@resend.dev` && insts[0].gift_template_id === GIFT && insts[0].price_paid_cents === 5900 && insts[0].is_gift === true, JSON.stringify(insts?.[0]));
    check('The Gift was delivered to the recipient', !!insts?.[0]?.delivered_at && insts[0].status === 'delivered', insts?.[0]?.status);
    await p.screenshot({ path: `scripts/_e2e-thankyou-${label}.png`, fullPage: true });
    // reloading the thank-you page must not create anything new
    await p.reload({ waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 4000));
    const again = await instancesFor(pays.map((x) => x.id));
    check('Reloading the confirmation page creates no second Gift', again.length === 1, again.length);
  }

  for (const state of ['failed', 'canceled', 'expired']) {
    console.log(`\n=== ${state.toUpperCase()} payment (mobile) ===`);
    const { p, buyerEmail } = await toPayment({ width: 390, height: 844 }, state);
    await p.getByRole('button', { name: /^(pay|betaal) /i }).last().click();
    await payOnMollie(p, state);
    // Mollie reports the status to our webhook, then sends the buyer back to our confirmation page.
    await new Promise((r) => setTimeout(r, 6000));
    const early = await paymentsFor((await intentsFor(buyerEmail)).map((i) => i.id));
    await p.goto(`${BASE}/checkout/thank-you?payment_id=${early[0]?.id}`, { waitUntil: 'load', timeout: 60000 });
    await p.waitForTimeout(6000);
    const txt = (await p.locator('body').innerText()).split('\n').filter(Boolean).join(' | ');
    console.log('   page says:', txt.slice(0, 220));
    const intents = await intentsFor(buyerEmail);
    const pays = await paymentsFor(intents.map((i) => i.id));
    await new Promise((r) => setTimeout(r, 6000));
    const insts = await instancesFor(pays.map((x) => x.id));
    check(`No Gift is created for a ${state} payment`, insts.length === 0, insts.length);
    check(`The payment is not marked paid`, pays.length >= 1 && pays.every((x) => x.status !== 'paid'), JSON.stringify(pays.map((x) => x.status)));
    check('The page does not claim success', !/gift (sent|scheduled)|payment successful/i.test(txt));
    check('The buyer is offered a way to try again', /try again|retry|opnieuw|back to|return|cancel|failed|not completed|mislukt|geannuleerd/i.test(txt));
    await p.screenshot({ path: `scripts/_e2e-${state}.png`, fullPage: true });
  }

  console.log('\n=== DOUBLE-CLICK on Pay (mobile) ===');
  {
    const { p, buyerEmail } = await toPayment({ width: 390, height: 844 }, 'dbl');
    const pay = p.getByRole('button', { name: /^(pay|betaal) /i }).last();
    await Promise.all([pay.dblclick({ delay: 0 }).catch(() => {}), pay.click({ delay: 0, force: true }).catch(() => {})]);
    await p.waitForURL(/mollie\.com/, { timeout: 60000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 4000));
    const intents = await intentsFor(buyerEmail);
    const pays = await paymentsFor(intents.map((i) => i.id));
    check('Rapid repeated taps on Pay create only ONE payment', pays.length === 1, `payments=${pays.length}`);
    check('...and only one checkout intent', intents.length === 1, `intents=${intents.length}`);
  }
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
} finally {
  // remove the test rows (payments/instances/intents tagged with this run's buyer emails)
  try {
    const intentIds = [];
    for (const e of buyers) intentIds.push(...(await intentsFor(e)).map((i) => i.id));
    const pays = await paymentsFor(intentIds);
    const insts = await instancesFor(pays.map((x) => x.id));
    for (const i of insts) { await db.from('gift_delivery_attempts').delete().eq('gift_instance_id', i.id); await db.from('gift_instances').delete().eq('id', i.id); }
    if (pays.length) await db.from('payments').delete().in('id', pays.map((x) => x.id));
    if (intentIds.length) await db.from('lg_checkout_intents').delete().in('id', intentIds);
    console.log(`\ncleaned up: ${insts.length} gifts, ${pays.length} payments, ${intentIds.length} intents`);
  } catch (e) { console.log('cleanup problem:', e.message); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
