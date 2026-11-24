// Client review 22/26 Oct, Give Step 1 (occasion) and Step 2 (preferences): photo tiles, one screen without scrolling, auto-advance,
// selection kept on back, budget the only required answer. Needs local-gifts on :3000 and the backend on :3001.
import { chromium } from 'playwright';

const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const browser = await chromium.launch();

const scrolls = (page) => page.evaluate(() => [...document.querySelectorAll('main, main *')].some((e) => {
  const s = getComputedStyle(e);
  return (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 2;
}) || document.documentElement.scrollHeight > innerHeight + 2);

for (const [w, h] of [[360, 640], [390, 844], [430, 932]]) {
  for (const locale of ['nl', 'en']) {
    const tag = `${w}x${h} ${locale}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
    const page = await ctx.newPage();
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${BASE}/give/wish`, { waitUntil: 'load', timeout: 180000 });
    await page.getByTestId('give1-moment-birthday').waitFor();
    await page.waitForTimeout(1200);
    ok((await page.locator('[data-testid^=give1-moment-]').count()) === 9, `${tag}: nine occasion tiles`);
    ok((await page.locator('[data-testid^=give1-moment-] img').count()) === 9, `${tag}: every occasion tile has a photo`);
    ok(!(await scrolls(page)), `${tag}: Step 1 fits one screen (no scrolling)`);
    ok((await page.getByRole('button', { name: /^(continue|verder|doorgaan)$/i }).count()) === 0, `${tag}: no Continue button on Step 1`);

    await page.getByTestId('give1-moment-love').click();
    await page.waitForURL(/\/give\/personalise/);
    await page.getByTestId('give3-budget').waitFor();
    await page.waitForTimeout(1200);
    ok(true, `${tag}: choosing an occasion goes straight to Step 2`);
    const body = await page.locator('body').innerText();
    ok(locale === 'nl' ? /Verfijnen/.test(body) && /Stap 2 van 3/.test(body) : /Preferences/.test(body) && /Step 2 of 3/.test(body), `${tag}: page is titled Preferences / Verfijnen`);
    ok((await page.locator('[data-testid^=give3-budget-]').count()) === 5, `${tag}: five budget choices`);
    const rows = await page.locator('[data-testid^=give3-budget-]').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
    ok(rows === 1, `${tag}: budget is a single horizontal row`);
    ok((await page.locator('[data-testid^=give1-pref-] img').count()) === 9, `${tag}: nine preference photo tiles`);
    ok(!(await scrolls(page)), `${tag}: Step 2 fits one screen (no scrolling)`);
    ok(await page.getByTestId('give3-show-results').isDisabled(), `${tag}: Show gifts is disabled until a budget is chosen`);
    await page.getByTestId('give3-budget-25_50').click();
    ok(!(await page.getByTestId('give3-show-results').isDisabled()), `${tag}: budget is the only required answer`);
    await page.getByTestId('give1-pref-food').click();
    ok((await page.getByTestId('give1-pref-food').getAttribute('aria-pressed')) === 'true', `${tag}: a preference can be added (optional)`);

    await page.goBack();
    await page.getByTestId('give1-moment-love').waitFor();
    await page.waitForTimeout(500);
    ok((await page.getByTestId('give1-moment-love').getAttribute('aria-pressed')) === 'true', `${tag}: the chosen occasion is still selected after going back`);

    await page.getByTestId('give1-moment-love').click();
    await page.waitForURL(/\/give\/personalise/);
    await page.getByTestId('give3-show-results').waitFor();
    ok((await page.getByTestId('give3-budget-25_50').getAttribute('aria-pressed')) === 'true', `${tag}: the budget is also kept`);
    await page.getByTestId('give3-show-results').click();
    await page.waitForURL(/\/give\/(review|results)/);
    ok(true, `${tag}: Show gifts continues`);
    ok(errors.length === 0, `${tag}: no uncaught page errors`);
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
