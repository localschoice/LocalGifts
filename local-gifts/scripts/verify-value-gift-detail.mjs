/**
 * Review #38 (+#45/#49) - real browser check of the shared Value Gift Detail amount selector and the uniform Gift cards.
 * Needs the real flexible Gift 0e4fb9c6... (Loci Gifts, +EUR 20 markup) and the fixed "EUR 50 Gift Voucher" c84a3579...
 */
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
const FLEX = '0e4fb9c6-1f23-45a1-8902-b38317da0e8c';
const FIXED = process.env.FIXED || '34e5cafc-6aca-47bd-bbb1-fd274791ac5d'; // EUR 50 Gift Voucher (must be published + not expired)
let pass = 0, fail = 0;
const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const checked = () => p.locator('[role=radio][aria-checked=true]').allInnerTexts();
const barText = () => p.locator('div.fixed.inset-x-0.bottom-0').innerText();

// --- flexible Value Gift
await p.goto(`${BASE}/gift/${FLEX}?amount=2500`, { waitUntil: 'networkidle' });
await p.waitForSelector('[role=radiogroup]');
let sel = await checked();
check('flexible: clicked amount (25) is preselected + highlighted', sel.length === 1 && sel[0].includes('45'), JSON.stringify(sel)); // 25 + 20 markup shown as the price
check('flexible: real Gift title kept', (await p.locator('h1').innerText()).includes('Gift Voucher'), await p.locator('h1').innerText());
check('flexible: bottom bar shows the selected price', (await barText()).includes('45'), await barText());
await p.click('[data-testid="amount-5000"]');
sel = await checked();
check('changing the amount switches the highlight', sel.length === 1 && sel[0].includes('70'));
check('...and instantly updates the price in the bottom bar', (await barText()).includes('70'));
const cta = await p.locator('div.fixed.inset-x-0.bottom-0 a').getAttribute('href');
check('CTA carries the chosen amount to checkout', cta.includes('amount=5000'), cta);

await p.goto(`${BASE}/gift/${FLEX}?amount=3333`, { waitUntil: 'networkidle' });
await p.waitForSelector('[role=radiogroup]');
sel = await checked();
check('an invalid ?amount falls back to the default (lowest) amount', sel.length === 1 && sel[0].includes('30'), JSON.stringify(sel));
await p.goto(`${BASE}/gift/${FLEX}`, { waitUntil: 'networkidle' });
await p.waitForSelector('[role=radiogroup]');
check('no ?amount: default amount preselected and CTA enabled', (await checked()).length === 1 && (await p.locator('div.fixed.inset-x-0.bottom-0 a').getAttribute('aria-disabled')) !== 'true');

// carry through personalise (desktop: the order summary column is always visible)
await p.setViewportSize({ width: 1280, height: 900 });
await p.goto(`${BASE}/gift/${FLEX}?amount=5000`, { waitUntil: 'networkidle' });
await p.waitForSelector('[role=radiogroup]');
await p.locator('a[href*="/personalise/now"]:visible').first().click();
await p.waitForURL(/personalise\/now/, { timeout: 30000 });
await p.waitForTimeout(2500);
const pt = await p.locator('body').innerText();
check('personalise screen shows the chosen amount (EUR 70 incl. markup)', pt.includes('70'), pt.slice(0, 200).replace(/\n/g, ' | '));

// --- fixed Value Gift: same selector, one amount
await p.goto(`${BASE}/gift/${FIXED}`, { waitUntil: 'networkidle' });
await p.waitForSelector('[role=radiogroup]');
sel = await checked();
check('fixed: same selector, its one amount preselected', sel.length === 1 && sel[0].includes('50') && (await p.locator('[role=radio]').count()) === 1, JSON.stringify(sel));
check('fixed: real Gift title kept', (await p.locator('h1').innerText()).includes('Gift Voucher'));
check('fixed: bottom bar price + CTA enabled', (await barText()).includes('50') && (await p.locator('div.fixed.inset-x-0.bottom-0 a').getAttribute('aria-disabled')) !== 'true', await barText());

// --- card links + uniform heights
for (const [label, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
  const q = await b.newContext({ viewport: vp });
  const d = await q.newPage();
  await d.goto(`${BASE}/discover`, { waitUntil: 'networkidle' });
  await d.waitForSelector('a[href^="/gift/"]', { timeout: 30000 });
  await d.waitForTimeout(1500);
  const cards = await d.$$eval('a[href^="/gift/"]', (as) => as.filter((a) => a.querySelector('img,svg') && a.getBoundingClientRect().height > 120).map((a) => ({ href: a.getAttribute('href'), h: Math.round(a.getBoundingClientRect().height), w: Math.round(a.getBoundingClientRect().width) })));
  const hs = [...new Set(cards.map((c) => c.h))];
  check(`${label}: all ${cards.length} Discover cards share one height`, cards.length > 2 && hs.length === 1, JSON.stringify(hs));
  if (label === 'mobile') {
    const flex = cards.find((c) => c.href.startsWith(`/gift/${FLEX}`));
    check('flexible card links with its advertised amount', !flex || flex.href.includes('?amount=1000'), flex?.href);
  }
  await q.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
