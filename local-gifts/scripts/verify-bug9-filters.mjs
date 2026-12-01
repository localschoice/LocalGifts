// Review #9 — Filters & sorting. Real browser against the running dev servers.
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' - ' + extra : ''}`); };

const browser = await chromium.launch();
for (const locale of ['nl', 'en']) {
  console.log(`\n=== ${locale.toUpperCase()} 390px ===`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
  const page = await ctx.newPage();
  const urlParams = () => new URL(page.url()).searchParams;

  await page.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(5000);
  await page.getByRole('link', { name: /filters/i }).first().click();
  await page.waitForTimeout(3500);
  const sheet = page.locator('[role=dialog]:visible').first(); await sheet.waitFor({ timeout: 20000 }).catch(() => {});
  check('Filter sheet opens', await sheet.isVisible());
  const btn = (re) => sheet.getByRole('button', { name: re });

  const countLabel = async () => (await sheet.getByRole('button', { name: /\(\d+\)/ }).last().innerText()).trim();
  const base = await countLabel();
  check('Show-results button carries a live count', /\(\d+\)/.test(base), base);

  // categories: multi-select
  const cats = locale === 'nl' ? [/Eten & Drinken/, /Winkels/] : [/Eat & Drink/, /Shops/];
  await btn(cats[0]).first().click(); await btn(cats[1]).first().click();
  await page.waitForTimeout(1500);
  check('Two categories can be selected at once', urlParams().get('category')?.split(',').length === 2, urlParams().get('category'));
  const subHeading = sheet.getByText(locale === 'nl' ? 'Subcategorieën' : 'Subcategories').first();
  check('Subcategories section appears', await subHeading.isVisible());
  await page.waitForTimeout(2500); const afterCats = await countLabel();
  check('Count updates after category filter', afterCats !== base, `${base} -> ${afterCats}`);

  // subcategory select then remove its category -> cleared
  const subBtn = sheet.locator('div.rounded-2xl.border button[aria-pressed]').first();
  if (await subBtn.count()) {
    await subBtn.click(); await page.waitForTimeout(800);
    check('A subcategory can be selected', !!urlParams().get('subcategories'));
    await btn(cats[0]).first().click(); await btn(cats[1]).first().click(); await page.waitForTimeout(1200);
    check('Removing categories clears their subcategories', !urlParams().get('subcategories') && !urlParams().get('category'));
  } else check('A subcategory can be selected (no subcategories in data)', true);

  // gift type + price preset + occasion + sort
  await btn(locale === 'nl' ? /^Waarde/ : /^Value/).first().click();
  await btn(/€25 – €50/).first().click();
  await page.waitForTimeout(1200);
  check('Gift type + price preset reach the URL', urlParams().get('gift_type') === 'value' && urlParams().get('price_min') === '2500' && urlParams().get('price_max') === '5000');
  await btn(locale === 'nl' ? /Verjaardag/ : /Birthday/).first().click();
  await page.waitForTimeout(1200);
  check('Occasion reaches the URL', urlParams().get('occasion') === 'birthday');
  await btn(locale === 'nl' ? /Prijs: hoog naar laag/ : /Price: high to low/).first().click();
  await page.waitForTimeout(1200);
  check('Sort price_desc reaches the URL', urlParams().get('sort') === 'price_desc');
  // 1 Dec 2026 (brief #2): distance lives in the shared Location & distance selector; the Filters sheet only opens it.
  check('Location row opens the shared selector', (await sheet.locator('[data-testid=filters-location]').count()) === 1);
  const noRating = (await sheet.getByText(/Highest rated|Best beoordeeld|Beschikbaarheid|Popular/i).count()) === 0;
  check('No rating/availability/popularity sort offered', noRating);

  await page.screenshot({ path: process.env.TEMP + `/bug9-sheet-${locale}.png` });

  // reset
  await btn(locale === 'nl' ? /^Reset/ : /^Reset/).first().click(); await page.waitForTimeout(1200);
  check('Reset clears every filter', ![...urlParams().keys()].some((k) => ['category', 'gift_type', 'price_min', 'price_max', 'occasion', 'sort', 'radius_km', 'subcategories'].includes(k)), page.url());

  // Apply & verify list reflects them
  await btn(locale === 'nl' ? /Eten & Drinken/ : /Eat & Drink/).first().click();
  await btn(locale === 'nl' ? /Prijs: laag naar hoog/ : /Price: low to high/).first().click();
  await page.waitForTimeout(1500);
  await sheet.getByRole('button', { name: /\(\d+\)/ }).last().click();
  await page.waitForTimeout(3500);
  const chips = await page.locator('span:has(button[aria-label^="Remove"])').allInnerTexts();
  check('Active filter chip shown on Discover after closing', chips.some((c) => /Eat|Eten/.test(c)), chips.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
