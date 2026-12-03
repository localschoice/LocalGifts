// Public demo Gift Reveal (/demo-reveal, client request 25 Nov 2026): the real four-part Reveal with fixed sample data, no login, no token,
// no backend. The API (:3001) answers 503 here on purpose, so the page must work with the backend down. NL + EN, 390 + 1280 px, plus a
// reduced-motion run.   APP=http://localhost:3100 node scripts/verify-demo-reveal.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/demo-reveal-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const T = {
  nl: { marker: 'Voorbeeld', title: 'Ontbijt voor twee', business: 'Jouw lokale zaak', forYou: 'Een cadeau voor jou', discover: 'Ontdek cadeaus', replay: 'Opnieuw bekijken', from: 'Van Sanne' },
  en: { marker: 'Example', title: 'Breakfast for two', business: 'Your local business', forYou: 'A gift for you', /* V9 section 13 envelope copy */ discover: 'Discover gifts', replay: 'Watch again', from: 'From Sanne' },
};

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', reducedMotion = 'no-preference', height = 860 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
  const apiCalls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (url.hostname.endsWith('supabase.co')) return route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    apiCalls.push(url.pathname);
    // backend down
    return route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: '{"error":"down"}' });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, apiCalls };
}

const slideOf = (page) => page.getByTestId('demo-reveal').getAttribute('data-slide').catch(() => null);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Plays like a visitor: wait for the card, turn it, unwrap, let the box play (skip after a moment), until slide 4. */
async function playThrough(page) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const s = await slideOf(page);
    if (s === '4') return true;
    for (const id of ['reveal-flip-card', 'reveal-next', 'reveal-unwrap']) {
      const el = page.getByTestId(id).first();
      if (await el.isVisible().catch(() => false) && await el.isEnabled().catch(() => false)) { await el.click().catch(() => {}); break; }
    }
    if (s === '3') {
      await page.waitForTimeout(1500);
      const skip = page.getByTestId('reveal-skip').first();
      if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {});
    }
    await page.waitForTimeout(300);
  }
  return (await slideOf(page)) === '4';
}

for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const L = T[locale];
    // Brand page CTA -> /demo-reveal
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/geef-het-op-jouw-manier`, { waitUntil: 'networkidle' });
      const cta = page.getByTestId('brand-demo-cta');
      await cta.waitFor({ timeout: 20000 }).catch(() => {});
      ok(await cta.getAttribute('href') === '/demo-reveal', `${tag} brand CTA links to /demo-reveal`);
      ok(await page.getByTestId('brand-hero-demo-cta').getAttribute('href') === '/demo-reveal', `${tag} hero CTA "${locale === 'nl' ? 'Ervaar de Gift Reveal' : 'Experience the Gift Reveal'}" links to /demo-reveal`);
      ok(await page.getByTestId('brand-demo-video').count() === 0, `${tag} no video player on the brand page`);
      await cta.scrollIntoViewIfNeeded().catch(() => {});
      await cta.click().catch(() => {});
      await page.waitForURL('**/demo-reveal', { timeout: 15000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/demo-reveal', `${tag} brand CTA click opens /demo-reveal (${page.url()})`);
      ok(errs.length === 0, `${tag} brand: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // The demo itself
    {
      const { ctx, page, errs, apiCalls } = await open({ width, locale });
      await page.goto(`${APP}/demo-reveal`, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('demo-reveal').waitFor({ timeout: 20000 }).catch(() => {});
      // the saved language is applied after the first paint; read the texts once it is
      await page.waitForFunction((l) => document.documentElement.lang === l, locale, { timeout: 10000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/demo-reveal', `${tag} opens without login (no redirect: ${page.url()})`);
      ok(await page.locator('nav[aria-label="Primary"]').count() === 0, `${tag} no bottom navigation`);
      await page.waitForFunction((m) => (document.querySelector('[data-testid=demo-reveal-marker]')?.innerText ?? '').toLowerCase().includes(m), L.marker.toLowerCase(), { timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('demo-reveal-marker').innerText().catch(() => '')).toLowerCase().includes(L.marker.toLowerCase()), `${tag} example marker in the bar`);
      ok(await page.getByTestId('demo-reveal-close').getAttribute('href') === '/geef-het-op-jouw-manier', `${tag} close goes back to the brand page`);
      await page.getByTestId('reveal-envelope-title').waitFor({ timeout: 15000 }).catch(() => {});
      ok((await page.getByTestId('reveal-envelope-title').innerText().catch(() => '')).trim() === L.forYou, `${tag} envelope says "${L.forYou}"`);
      ok((await page.getByTestId('reveal-envelope-from').innerText().catch(() => '')).includes(L.from), `${tag} envelope from the sample sender`);
      ok(await noHScroll(page), `${tag} slide 1 no horizontal scroll`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/demo-1-${locale}.png` });
      await page.waitForFunction(() => document.querySelector('[data-testid=demo-reveal]')?.dataset.slide === '2', null, { timeout: 20000 }).catch(() => {});
      ok(await slideOf(page) === '2', `${tag} envelope hands over to the card`);
      ok((await page.getByTestId('reveal-front-title').innerText().catch(() => '')).length > 0, `${tag} card front shows the occasion title`);
      ok(await noHScroll(page), `${tag} slide 2 no horizontal scroll`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/demo-2-${locale}.png` });

      ok(await playThrough(page), `${tag} plays through to the final slide (at ${await slideOf(page)})`);
      await page.getByTestId('reveal-preview-voucher').waitFor({ timeout: 10000 }).catch(() => {});
      const body = await page.locator('body').innerText();
      ok(body.includes(L.title) || (await page.getByTestId('reveal-preview-details').innerText().catch(() => '')).includes(L.title), `${tag} final slide shows the sample Gift "${L.title}"`);
      ok((await page.getByTestId('reveal-preview-details').innerText().catch(() => '')).includes(`${L.business} · Haarlem`), `${tag} sample business + Haarlem`);
      const markerAfter = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=reveal-preview-voucher]'), '::after').content);
      ok(markerAfter.includes(L.marker), `${tag} Example marker on the Gift card (${markerAfter})`);
      ok((await page.getByTestId('demo-reveal-note').innerText().catch(() => '')).toLowerCase().includes(L.marker.toLowerCase()), `${tag} Example note on the final slide`);
      // nothing redeemable or purchasable
      ok(await page.locator('[data-testid*="qr" i], img[alt*="QR" i], canvas').count() === 0, `${tag} no QR code`);
      ok(await page.locator('[data-testid="reveal-view-voucher"], [data-testid*="claim"], [data-testid*="redeem"], [data-testid*="gift-code"], [data-testid*="checkout"]').count() === 0, `${tag} no voucher / claim / redeem / buy actions`);
      ok(!/\b[0-9a-f]{32,}\b/i.test(body) && !/\bLG-[A-Z0-9]{4,}/.test(body) && !/(Gift ?code|Cadeaucode|QR-code|QR code)/i.test(body), `${tag} no Gift code / QR text`);
      ok(await page.locator('a[href*="checkout"], a[href^="/gift/"]').count() === 0, `${tag} no purchase links`);
      ok(await page.getByTestId('demo-reveal-discover').getAttribute('href') === '/discover', `${tag} CTA to /discover`);
      ok((await page.getByTestId('demo-reveal-discover').innerText()).includes(L.discover), `${tag} discover CTA text`);
      ok(await noHScroll(page), `${tag} slide 4 no horizontal scroll`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/demo-4-${locale}.png`, fullPage: true });
      // focusable controls
      const replay = page.getByTestId('demo-reveal-replay');
      ok((await replay.innerText()).includes(L.replay), `${tag} watch again text`);
      await replay.focus();
      ok(await page.evaluate(() => document.activeElement?.dataset?.testid === 'demo-reveal-replay'), `${tag} watch again is focusable`);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      ok(await slideOf(page) === '1', `${tag} watch again restarts at slide 1`);
      ok(!apiCalls.some((p) => p.startsWith('/api/lg/reveal') || p.startsWith('/api/lg/gifts')), `${tag} no Reveal / Gift API calls (${apiCalls.join(', ')})`);
      ok(errs.length === 0, `${tag} demo: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// 25 Nov 2026: on a phone (390 x 760) the final slide's "Voorbeeld" note and "Ontdek cadeaus" are visible without scrolling.
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs } = await open({ width: 390, height: 760, locale });
  await page.goto(`${APP}/demo-reveal`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('demo-reveal').waitFor({ timeout: 20000 }).catch(() => {});
  ok(await playThrough(page), `${locale} 390x760: reaches the final slide`);
  await page.getByTestId('demo-reveal-discover').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 0));
  const r = await page.evaluate(() => ({ note: document.querySelector('[data-testid=demo-reveal-note]')?.getBoundingClientRect().bottom, cta: document.querySelector('[data-testid=demo-reveal-discover]')?.getBoundingClientRect().bottom, vh: innerHeight }));
  ok(r.note <= r.vh && r.cta <= r.vh, `${locale} 390x760: note + "${T[locale].discover}" above the fold (note ${Math.round(r.note)}, cta ${Math.round(r.cta)}, viewport ${r.vh})`);
  await page.screenshot({ path: `${SHOTS}/demo-4-${locale}-390x760.png` });
  ok(errs.length === 0, `${locale} 390x760: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

// Reduced motion: the Reveal stages skip their motion, the demo still reaches the Gift.
{
  const { ctx, page, errs } = await open({ width: 375, locale: 'nl', reducedMotion: 'reduce' });
  await page.goto(`${APP}/demo-reveal`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('demo-reveal').waitFor({ timeout: 20000 }).catch(() => {});
  const t0 = Date.now();
  ok(await playThrough(page), 'reduced motion: reaches the final slide');
  ok(Date.now() - t0 < 30000, `reduced motion: completes quickly (${Date.now() - t0} ms)`);
  ok(await noHScroll(page), 'reduced motion 375px: no horizontal scroll');
  ok(errs.length === 0, `reduced motion: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
