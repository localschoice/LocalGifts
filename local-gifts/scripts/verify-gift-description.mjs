/**
 * Review #51 - the real Gift description in its own box right under the title, on Offer and Value Gift Detail, NL/EN, phone+desktop.
 * Expected text comes straight from the public Gift API, so nothing is typed in here.
 */
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
const API = process.env.API || 'http://localhost:3001';
const GIFTS = [['offer', 'b8272e86-02ca-43a4-a381-4568691235ce'], ['value (flexible)', '0e4fb9c6-1f23-45a1-8902-b38317da0e8c'], ['value (fixed)', '34e5cafc-6aca-47bd-bbb1-fd274791ac5d']];
let pass = 0, fail = 0;
const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const b = await chromium.launch();
for (const [kind, id] of GIFTS) {
  const g = await (await fetch(`${API}/api/lg/gifts/${id}`)).json();
  const gift = g.data ?? g;
  for (const loc of ['nl', 'en']) for (const [vn, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, loc);
    const p = await ctx.newPage();
    const tag = `${kind} ${loc}/${vn}`;
    await p.goto(`${BASE}/gift/${id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForSelector('h1', { timeout: 60000 });
    await p.waitForTimeout(1500);
    const expected = norm(loc === 'nl' ? (gift.description_nl || gift.description_en) : (gift.description_en || gift.description_nl));
    const box = p.locator('[data-testid="gift-description"]');
    if (!expected) { check(`${tag}: no description -> no empty box`, (await box.count()) === 0); await ctx.close(); continue; }
    check(`${tag}: description box present with the real text`, (await box.count()) === 1 && norm(await box.innerText()) === expected, `${norm(await box.innerText().catch(() => ''))} != ${expected}`);
    const pos = await p.evaluate(() => {
      const h = document.querySelector('h1').getBoundingClientRect(); const d = document.querySelector('[data-testid="gift-description"]').getBoundingClientRect();
      const place = [...document.querySelectorAll('a[href^="/place/"]')].map((a) => a.getBoundingClientRect()).find((r) => r.height > 0);
      return { below: d.top >= h.bottom - 1, gap: Math.round(d.top - h.bottom), beforePlace: place ? d.top < place.top : true, w: Math.round(d.width), vw: window.innerWidth };
    });
    check(`${tag}: directly under the title, above the business line`, pos.below && pos.beforePlace && pos.gap < 40, JSON.stringify(pos));
    check(`${tag}: fits the screen`, pos.w <= pos.vw && (await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
    if (kind !== 'offer') check(`${tag}: amount selector, price bar and CTA still there`, (await p.locator('[role=radiogroup]').count()) === 1 && (await p.locator('a[href*="/checkout/"]').count()) >= 1);
    await ctx.close();
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
