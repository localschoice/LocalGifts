// Ontdek story timing (client decision 10 Dec 2026, Haarlem pilot / For Kids response V3 section 2.3; regular platform now).
// Real browser, API mocked (scripts/lib/storiesMock.mjs), nothing is written anywhere. NL + EN, 390 / 1280 px (+ 320 px for overflow).
// The clock is the device time a story became fully viewed (saved per story on this device); Playwright's clock fakes "now":
//   0 h  nothing seen: every story coloured, Admin order;
//   full view: the ring turns grey at once (while the viewer is still open), the story sorts last after closing;
//   17 h viewed (grey, full opacity, last);  19 h faded (grey, faded, after the viewed ones);
//   25 h removed from the row (its collection page still opens);  37 h reset (coloured again, back in Admin order);
//   one story walked through 19 / 25 / 37 h by moving the page clock and reloading (no stored timestamps faked).
//   APP=http://localhost:3153 [SHOTS=<dir>] node scripts/verify-stories-timing.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en)
import { mkdirSync } from 'node:fs';
import { HEX, STORIES, launch, noHScroll, openApp } from './lib/storiesMock.mjs';

const APP = process.env.APP || 'http://localhost:3153';
const SHOTS = process.env.SHOTS || '/tmp/stories-timing-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-10T09:00:00Z');
const ADMIN_ORDER = STORIES.themes.map((s) => s.id);
const postIds = (id) => STORIES.themes.find((s) => s.id === id).posts.map((p) => p.id);
/** Saved device state: `id` fully viewed `hoursAgo` hours before T0. */
const viewedAgo = (entries) => JSON.stringify(Object.fromEntries(entries.map(([id, hoursAgo]) => [id, { v: 1, seen: postIds(id), done: T0 - hoursAgo * H }])));
const TITLE = { nl: { 's-workshops': 'Workshops' }, en: { 's-workshops': 'Workshops' } };

const row = (page) => page.getByTestId('discover-theme-item').evaluateAll((els) => els.map((e) => ({
  id: e.dataset.storyId, status: e.dataset.status, opacity: Number(getComputedStyle(e).opacity),
  color: e.querySelector('[data-testid="discover-theme-ring"]')?.dataset.color,
})));
const fmt = (r) => r.map((x) => `${x.id}:${x.status}`).join(' ');

async function load(page, path = '/discover') {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  if (path === '/discover') await page.getByTestId('discover-themes-row').waitFor({ timeout: 120000 });
}

const browser = await launch();
for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
  for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
    const tag = `${locale} ${width}px`;
    const shot = width === 320 ? null : (name, page) => page.screenshot({ path: `${SHOTS}/${name}-${locale}-${width}.png`, clip: { x: 0, y: 0, width, height: 300 } });

    // 0 h: nothing seen
    {
      const { ctx, page, errs } = await openApp(browser, { width, locale });
      await page.clock.install({ time: T0 });
      await load(page);
      const r = await row(page);
      ok(r.length === 6 && r.every((x) => x.status === 'unviewed' && x.opacity === 1), `${tag} 0 h: six unviewed circles (${fmt(r)})`);
      ok(JSON.stringify(r.map((x) => x.id)) === JSON.stringify(ADMIN_ORDER), `${tag} 0 h: Admin order`);
      ok(r.every((x) => x.color !== 'viewed'), `${tag} 0 h: every ring coloured`);
      ok(await noHScroll(page), `${tag} 0 h: no horizontal page scroll`);
      await shot?.('t00h', page);

      // full view: one-slide story, watched past half its time -> grey at once, last after closing
      await page.locator('[data-story-id="s-workshops"] [data-testid="discover-theme-circle"]').click();
      await page.getByTestId('theme-viewer').waitFor();
      await page.waitForFunction(() => { const el = document.querySelector('[data-testid="theme-post-photo"]'); return el && el.complete; });
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 20);
      await page.clock.runFor(3500);
      ok(await page.getByTestId('theme-viewer').count() === 1, `${tag} full view: viewer still open on its slide`);
      const during = await page.locator('[data-story-id="s-workshops"]').evaluate((e) => ({ status: e.dataset.status, color: e.querySelector('[data-testid="discover-theme-ring"]').dataset.color }));
      ok(during.status === 'viewed' && during.color === 'viewed', `${tag} full view: ring grey immediately, viewer still open (${during.status} ${during.color})`);
      const orderDuring = (await row(page)).map((x) => x.id);
      ok(JSON.stringify(orderDuring) === JSON.stringify(ADMIN_ORDER), `${tag} full view: order kept while the viewer is open`);
      if (width === 1280) await page.screenshot({ path: `${SHOTS}/fullview-open-${locale}-${width}.png` });
      await page.getByTestId('theme-viewer-close').click();
      const after = await row(page);
      ok(after.at(-1).id === 's-workshops' && after.at(-1).status === 'viewed' && after.at(-1).opacity === 1, `${tag} full view: grey and last after closing (${fmt(after)})`);
      await shot?.('fullview-closed', page);

      // the same story walked through the steps by moving the device clock (the saved completion time is the real one)
      const step = async (hours) => {
        await page.clock.setSystemTime(now + 20 + 3500 + hours * H);
        await page.clock.resume();
        await load(page);
        return row(page);
      };
      let r2 = await step(19);
      ok(r2.find((x) => x.id === 's-workshops')?.status === 'faded', `${tag} clock +19 h: faded (${fmt(r2)})`);
      r2 = await step(25);
      ok(!r2.some((x) => x.id === 's-workshops') && r2.length === 5, `${tag} clock +25 h: left out of the row (${fmt(r2)})`);
      r2 = await step(37);
      ok(r2.find((x) => x.id === 's-workshops')?.status === 'unviewed' && JSON.stringify(r2.map((x) => x.id)) === JSON.stringify(ADMIN_ORDER), `${tag} clock +37 h: unviewed, back in Admin order (${fmt(r2)})`);
      ok(!errs.length, `${tag} 0 h: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // 17 h viewed, 19 h faded (2 h viewed alongside for the order)
    for (const [hours, expect] of [[17, 'viewed'], [19, 'faded']]) {
      const { ctx, page, errs } = await openApp(browser, { width, locale, views: viewedAgo([['s-workshops', hours], ['s-winkels', 2]]) });
      await page.clock.install({ time: T0 });
      await load(page);
      const r = await row(page);
      const w = r.find((x) => x.id === 's-workshops');
      ok(w?.status === expect && w.color === 'viewed', `${tag} ${hours} h: ${expect}, grey ring (${fmt(r)})`);
      ok(w && (expect === 'faded' ? w.opacity > 0.3 && w.opacity < 0.7 : w.opacity === 1), `${tag} ${hours} h: opacity ${w?.opacity}`);
      ok(r.find((x) => x.id === 's-winkels')?.status === 'viewed', `${tag} ${hours} h: 2 h old one still viewed`);
      const tail = r.slice(-2).map((x) => x.id);
      ok(JSON.stringify(tail) === JSON.stringify(expect === 'faded' ? ['s-winkels', 's-workshops'] : ['s-workshops', 's-winkels']),
        `${tag} ${hours} h: ${expect === 'faded' ? 'faded after the viewed one' : 'viewed ones last in Admin order'} (${fmt(r)})`);
      ok(r.slice(0, 4).every((x) => x.status === 'unviewed'), `${tag} ${hours} h: unseen stories first`);
      ok(await noHScroll(page), `${tag} ${hours} h: no horizontal page scroll`);
      await shot?.(`t${hours}h`, page);
      ok(!errs.length, `${tag} ${hours} h: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // 25 h removed (the collection link keeps working), 37 h reset
    {
      const collection = (slug) => ({ body: { collection: { slug, name: { nl: 'Workshops', en: 'Workshops' }, description: { nl: 'Omschrijving', en: 'Description' }, cover_url: null }, gifts: [], total: 0, page: 1, limit: 100 } });
      const { ctx, page, errs } = await openApp(browser, { width, locale, views: viewedAgo([['s-workshops', 25], ['s-lunch', 37]]), collection });
      await page.clock.install({ time: T0 });
      await load(page);
      const r = await row(page);
      ok(r.length === 5 && !r.some((x) => x.id === 's-workshops'), `${tag} 25 h: removed from the row (${fmt(r)})`);
      const lunch = r.find((x) => x.id === 's-lunch');
      ok(lunch?.status === 'unviewed' && lunch.color === HEX.eat_drink && r.at(-1).id === 's-lunch', `${tag} 37 h: coloured again, Admin position (${fmt(r)})`);
      ok(await noHScroll(page), `${tag} 25 h: no horizontal page scroll`);
      await shot?.('t25h-37h', page);
      await load(page, '/collections/workshops');
      await page.getByTestId('collection-title').waitFor({ timeout: 120000 }).catch(() => {});
      ok((await page.getByTestId('collection-title').innerText().catch(() => '')) === TITLE[locale]['s-workshops'], `${tag} 25 h: the removed story's collection page still opens`);
      ok(!errs.length, `${tag} 25 h: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
for (const f of fails) console.log('FAIL', f);
process.exit(fail ? 1 : 0);
