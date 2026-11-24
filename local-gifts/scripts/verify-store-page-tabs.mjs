// Store Page 4-tab check (client review 2023-10-26). Needs local-gifts on :3000 and backend on :3001.
import { chromium } from 'playwright';

const API = 'http://localhost:3001';
const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const list = await (await fetch(`${API}/api/lg/places?limit=50`)).json();
const places = list.data ?? list.places ?? list;
let pick = null;
for (const p of places) {
  const d = (await (await fetch(`${API}/api/lg/locations/${p.id}`)).json());
  const loc = d.data ?? d;
  if (loc.gifts?.length && loc.images?.length > 1) { pick = loc; break; }
  pick ??= loc.gifts?.length ? loc : null;
}
if (!pick) { console.log('no suitable place'); process.exit(1); }
console.log('Using place', pick.name, pick.id, 'gifts', pick.gifts.length, 'images', pick.images?.length);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { if (!localStorage.getItem('lg_locale')) localStorage.setItem('lg_locale', 'en'); });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${APP}/place/${pick.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.locator('[role=tab]').first().waitFor({ timeout: 120000 });
const tabs = await page.locator('[role=tab]').allInnerTexts();
ok(tabs.length === 4, `exactly 4 tabs (${tabs.join(' | ')})`);
ok(await page.locator('h1').innerText() === pick.name, 'name shown');
ok(await page.locator('img[alt=LocalGifts]').count() === 1, 'logo in header');
await page.screenshot({ path: process.env.SHOTS + '/overview.png', fullPage: false });

const headerBox = async () => JSON.stringify(await page.locator('h1').boundingBox());
await page.locator('h1').waitFor();
await page.waitForTimeout(1500); // the header fades in first
const h0 = await headerBox();
for (const tab of ['gifts', 'reviews', 'menu']) {
  await page.locator(`#place-tab-${tab}`).click();
  await page.waitForTimeout(2500);
  ok(page.url().includes(`tab=${tab}`), `${tab}: url has ?tab=${tab}`);
  ok(await headerBox() === h0, `${tab}: header position unchanged`);
  await page.screenshot({ path: `${process.env.SHOTS}/${tab}.png` });
}

await page.goto(`${APP}/place/${pick.id}/menu`, { waitUntil: 'domcontentloaded', timeout: 120000 });
ok(page.url().includes(`/place/${pick.id}?tab=menu`), 'old /menu route redirects to ?tab=menu');
await page.goto(`${APP}/place/${pick.id}?tab=gifts`, { waitUntil: 'domcontentloaded', timeout: 120000 });
ok(await page.locator('#place-tab-gifts').getAttribute('aria-selected') === 'true', 'deep link opens Gifts tab');

// Dutch
await page.evaluate(() => localStorage.setItem('lg_locale', 'nl'));
await page.goto(`${APP}/place/${pick.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.locator('[role=tab]').first().waitFor();
await page.waitForTimeout(800);
const nl = await page.locator('[role=tab]').allInnerTexts();
ok(nl.join('|').includes('Cadeaus') && nl.join('|').includes('Menukaart'), `NL tabs (${nl.join(' | ')})`);
await page.screenshot({ path: process.env.SHOTS + '/overview-nl.png' });

// no horizontal overflow at phone width
ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal page scroll');

// desktop
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${APP}/place/${pick.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: process.env.SHOTS + '/desktop.png' });

ok(errors.length === 0, `no page errors ${errors.join(';')}`);
console.log(`${pass} pass, ${fail} fail`);
await browser.close();
