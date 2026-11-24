// Review #5 - recipient verification at checkout. Guest buyer, real browser + real API.
import { chromium } from 'playwright';
const BASE = 'http://localhost:3000';
const API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 170) : ''}`); };

const gifts = await (await fetch(`${API}/api/lg/gifts?limit=5`)).json();
const gift = gifts.gifts.find((g) => !g.is_flexible_value) ?? gifts.gifts[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const email = `smoke.bug5.${Date.now()}@example.com`;

try {
  await page.goto(`${BASE}/checkout/${gift.id}/personalise/now`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('#recipientName', { timeout: 120000 });
  await page.waitForTimeout(1500);

  check('Confirm-email field exists next to the recipient email', (await page.locator('#recipientEmailConfirm').count()) === 1);
  check('Review card ("Check before you pay") is shown with a confirmation checkbox', /Check before you pay/i.test(await body()) && (await page.locator('#detailsConfirmed').count()) === 1);

  await page.fill('#recipientName', 'Lisa Test');
  await page.fill('#recipientEmail', email);
  await page.fill('#personalMessage', 'Happy birthday!');
  // occasion chip
  await page.getByRole('button', { name: /birthday|verjaardag/i }).first().click().catch(() => {});

  // 1. paste is blocked in the confirmation field
  await page.evaluate((e) => navigator.clipboard.writeText(e), email);
  await page.locator('#recipientEmailConfirm').click();
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(400);
  check('Pasting into the confirmation field is blocked', (await page.inputValue('#recipientEmailConfirm')) === '');
  await page.locator('#recipientEmailConfirm').evaluate((el, e) => {
    const dt = new DataTransfer(); dt.setData('text/plain', e);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, email);
  check('...also for a synthetic paste event', (await page.inputValue('#recipientEmailConfirm')) === '');

  // 2. continue with nothing confirmed -> blocked
  const continueBtn = page.locator('button:has-text("afrekenen"), button:has-text("Continue to payment"), button:has-text("Go to checkout")').locator('visible=true').first();
  await continueBtn.click();
  await page.waitForTimeout(1500);
  let t = await body();
  check('Continue without confirmation is blocked (stays on Personalise)', /personalise/.test(page.url()));
  check('...with a "type it again" error and a "confirm details" error', /type the recipient email again|opnieuw/i.test(t) && /confirm the details|Bevestig dat/i.test(t), t.slice(0, 0));

  // 3. mismatch
  await page.locator('#recipientEmailConfirm').pressSequentially('someone.else@example.com', { delay: 10 });
  await page.locator('#detailsConfirmed').check();
  await continueBtn.click();
  await page.waitForTimeout(1500);
  t = await body();
  check('A mismatching confirmation is rejected', /do not match|komen niet overeen/i.test(t) && /personalise/.test(page.url()));

  // 4. the unconfirmed intent cannot be reached at Payment by typing the URL
  console.log('INFO sessionStorage keys before /payment:', await page.evaluate(() => Object.keys(sessionStorage).join(',')));
  await page.goto(`${BASE}/checkout/${gift.id}/payment`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForURL(/personalise/, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  check('Opening /payment directly with an unconfirmed recipient sends the buyer back to Personalise', /personalise/.test(page.url()), page.url());  // (the screen strips the query once it has read it)
  check('...with the "please confirm" notice', /confirm the recipient details|Bevestig de gegevens/i.test(await body()));

  // 5. server refuses payment without a matching confirmation
  const intentId = await page.evaluate(() => {
    for (const k of Object.keys(sessionStorage)) { if (/intent/i.test(k)) return sessionStorage.getItem(k); }
    return null;
  });
  console.log('INFO intent id found in sessionStorage:', !!intentId);
  if (intentId) {
    const pay = async (body) => { const r = await fetch(`${API}/api/lg/checkout/intent/${intentId}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
    let r = await pay({});
    check('SERVER: pay with no confirmation -> 400 recipient_email_not_confirmed', r.s === 400 && r.j.error === 'recipient_email_not_confirmed', JSON.stringify(r.j));
    r = await pay({ recipient_email_confirm: 'wrong@example.com' });
    check('SERVER: pay with a different confirmation -> 400 recipient_email_not_confirmed', r.s === 400 && r.j.error === 'recipient_email_not_confirmed', JSON.stringify(r.j));
  }

  // 6. correct confirmation -> reaches Payment
  await page.waitForSelector('#recipientEmailConfirm', { timeout: 60000 });
  await page.fill('#recipientEmailConfirm', '');
  await page.locator('#recipientEmailConfirm').pressSequentially(email, { delay: 10 });
  await page.locator('#detailsConfirmed').check();
  await page.locator('button:has-text("afrekenen"), button:has-text("Continue to payment"), button:has-text("Go to checkout")').locator('visible=true').first().click();
  await page.waitForURL(/\/payment/, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  t = await body();
  check('Correct, confirmed details reach the Payment step', /\/payment/.test(page.url()), page.url());
  check('Payment step shows the confirmed recipient + message', t.includes('Lisa Test') && t.includes(email) && /Happy birthday/.test(t));

  // 7. "for myself" is unaffected
  const fresh = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  await fresh.goto(`${BASE}/checkout/${gift.id}/personalise/self`, { waitUntil: 'load', timeout: 180000 });
  await fresh.waitForTimeout(6000);
  check('"For myself" (fresh checkout): no confirm-email field, no review card', (await fresh.locator('#recipientEmailConfirm').count()) === 0 && (await fresh.locator('#detailsConfirmed').count()) === 0);
  await fresh.locator('button:has-text("afrekenen"), button:has-text("Continue to payment"), button:has-text("Go to checkout")').locator('visible=true').first().click().catch(() => {});
  await fresh.waitForURL(/\/payment/, { timeout: 30000 }).catch(() => {});
  check('"For myself": Continue goes straight to Payment (no confirmation needed)', /\/payment/.test(fresh.url()), fresh.url());
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
  await page.screenshot({ path: `${process.env.TEMP}/bug5_error.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
}
