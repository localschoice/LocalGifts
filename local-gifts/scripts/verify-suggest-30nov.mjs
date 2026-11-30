// "Suggest a Local Favourite" redesign (client brief 06, 30 Nov 2026). API mocked, nothing leaves localhost.
//   - page at 320 / 390 / 1280, NL + EN, light + dark: logo (light/dark artwork), storefront illustration, title, mode buttons, footer
//     line, ribbons, no horizontal scroll, EN says "Optional" (never "Optionel"), dark page really dark
//   - Google search: business-only search (kind=business), pick -> selected card (name, "city · category"), clear, required pick,
//     posts name/city/category + Place ID + address + optional reason to the existing /api/lg/local-tips
//   - search unavailable (server without Google: address rows without place_id) -> message + switch to manual
//   - Google result without a city -> manual with the name filled in and a city error
//   - manual entry: name + city required, category optional, failure keeps input, success
//   - confirmation: title/body, "Keep Exploring" -> /discover, "Suggest Another Business" -> fresh form, focus on the title
//   - close (X) leaves the page; Coming Soon dialog shows the same form
//   APP=http://localhost:3100 node scripts/verify-suggest-30nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/suggest-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const L = {
  en: { title: 'Suggest a Local Favourite', sub: 'Know a great local business that should be on LocalGifts? Let us know!', google: 'Search with Google', manual: 'Enter Manually',
    special: 'What makes this business special?', optional: 'Optional', submit: 'Send Suggestion', footer: 'A small suggestion. A big local impact.',
    selected: 'Selected business', doneTitle: 'Thank you for your suggestion!', doneBody: 'Thanks to you, we’ve discovered another great local business. You might see your favourite on LocalGifts soon.',
    explore: 'Keep Exploring', another: 'Suggest Another Business', errName: 'Please enter the business name.', errCity: 'Please enter the city.',
    errPick: 'Choose a business from the search results, or enter it manually.', unavailable: 'Searching with Google is not available right now.' },
  nl: { title: 'Tip een lokale favoriet', sub: 'Ken je een geweldige lokale zaak die op LocalGifts hoort? Laat het ons weten!', google: 'Zoek met Google', manual: 'Zelf invullen',
    special: 'Wat maakt deze zaak bijzonder?', optional: 'Optioneel', submit: 'Tip versturen', footer: 'Een kleine tip. Een grote lokale impact.',
    selected: 'Geselecteerde zaak', doneTitle: 'Bedankt voor je tip!', doneBody: 'Dankzij jou hebben we weer een mooie lokale zaak ontdekt. Misschien zie je jouw favoriet binnenkort op LocalGifts.',
    explore: 'Verder ontdekken', another: 'Nog een zaak tippen', errName: 'Vul de naam van de zaak in.', errCity: 'Vul de plaats in.',
    errPick: 'Kies een zaak uit de zoekresultaten, of vul de zaak zelf in.', unavailable: 'Zoeken met Google is nu niet beschikbaar.' },
};

const GOOGLE_ROWS = [
  { label: 'Bakkerij De Hoek, Botermarkt 3, Haarlem', place_id: 'ChIJbakery0001', lat: null, lng: null, provider: 'google' },
  { label: 'Bakkerij Van Vessem, Haarlem', place_id: 'ChIJbakery0002', lat: null, lng: null, provider: 'google' },
];
const PLACES = {
  ChIJbakery0001: { place_id: 'ChIJbakery0001', label: 'Botermarkt 3, 2011 XL Haarlem', name: 'Bakkerij De Hoek', city: 'Haarlem', category: 'Bakery', lat: 52.38, lng: 4.63, is_business: true },
  ChIJbakery0002: { place_id: 'ChIJbakery0002', label: 'Somewhere', name: 'Bakkerij Van Vessem', city: null, category: 'Bakery', lat: 52.38, lng: 4.63, is_business: true },
};

const browser = await chromium.launch();
async function open({ width, locale = 'en', theme, height = 860, search = 'google', failPost = false }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (th) localStorage.setItem('lg-theme', th); else localStorage.removeItem('lg-theme');
  }, { l: locale, th: theme });
  const state = { posts: [], searches: [], failPost, search };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/geocode/search') {
      state.searches.push(Object.fromEntries(url.searchParams));
      if (state.search === 'nominatim') return json([{ label: 'Botermarkt, Haarlem', lat: 52.38, lng: 4.63 }]);
      if (state.search === 'empty') return json([]);
      return json(GOOGLE_ROWS);
    }
    if (p.startsWith('/api/geocode/place/')) return json(PLACES[decodeURIComponent(p.split('/').pop())] ?? {}, PLACES[decodeURIComponent(p.split('/').pop())] ? 200 : 404);
    if (p === '/api/lg/local-tips' && req.method() === 'POST') {
      state.posts.push(JSON.parse(req.postData() || '{}'));
      return state.failPost ? json({ status: 'error' }, 500) : json({ status: 'success' }, 201);
    }
    if (p === '/api/lg/website-phase') return json({ phase: 'PRE_LAUNCH' });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') return json({}, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs, state };
}
async function go(page, path = '/suggest-a-local-favourite') {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('suggest-title').waitFor({ timeout: 120000 });
  await page.waitForTimeout(300);
}
const text = (page, sel = '[data-testid=tip-dialog]') => page.locator(sel).first().innerText();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const lum = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g)?.map(Number) ?? [255, 255, 255]; return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };

// ── 1. Layout: widths x locales x themes ─────────────────────────────────────────────────────────────────────────────────────────
for (const width of [320, 390, 1280]) {
  for (const locale of ['en', 'nl']) {
    for (const theme of ['light', 'dark']) {
      const tag = `${locale} ${width}px ${theme}`;
      const c = L[locale];
      const { ctx, page, errs } = await open({ width, locale, theme });
      await go(page);
      const t = await text(page);
      ok(t.includes(c.title) && t.includes(c.sub), `${tag}: title + intro`);
      ok(t.includes(c.google) && t.includes(c.manual), `${tag}: Search with Google / Enter Manually`);
      ok(t.includes(c.special) && t.includes(c.optional) && t.includes(c.submit) && t.includes(c.footer), `${tag}: recommendation, Optional, CTA, footer line`);
      ok(t.includes('0/250'), `${tag}: counter 0/250`);
      if (locale === 'en') ok(!/Optionel\b/.test(await page.locator('body').innerText()), `${tag}: no "Optionel"`);
      ok(await page.getByTestId('suggest-art-store').isVisible(), `${tag}: storefront illustration`);
      ok(await page.getByTestId('suggest-ribbons').count() === 1, `${tag}: ribbons`);
      ok(await page.locator('[data-testid=sg-mode-google][aria-pressed=true]').count() === 1, `${tag}: Google search selected first`);
      const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      ok(dark === (theme === 'dark'), `${tag}: theme followed (dark=${dark})`);
      const logoArt = theme === 'dark' ? '.brand-art-dark' : '.brand-art-light';
      ok(await page.locator(`[data-testid=suggest-logo] ${logoArt}`).isVisible(), `${tag}: ${theme} logo artwork visible`);
      // production CSS writes lab(); resolve to rgb through a canvas
      const bg = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('[data-testid=suggest-page] > div')).backgroundColor; if (c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; });
      ok(theme === 'dark' ? lum(bg) < 0.3 : lum(bg) > 0.9, `${tag}: page surface ${bg}`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      const close = await page.getByTestId('suggest-close').boundingBox();
      ok(close && close.width >= 44 && close.height >= 44, `${tag}: close target 44 px`);
      if (width === 1280) {
        const card = await page.locator('[data-testid=suggest-page] > div').boundingBox();
        ok(card && card.width <= 481 && card.x > 300, `${tag}: centred card on desktop (${card?.x}, ${card?.width})`);
      }
      await page.screenshot({ path: `${SHOTS}/form-${locale}-${width}-${theme}.png`, fullPage: true });
      ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}

// ── 2. Google search flow (EN 390) + confirmation ────────────────────────────────────────────────────────────────────────────────
{
  const c = L.en;
  const { ctx, page, errs, state } = await open({ width: 390, locale: 'en' });
  await go(page);
  await page.getByTestId('sg-submit').click();
  ok((await text(page)).includes(c.errPick), 'google: a pick is required');
  await page.getByTestId('sg-search').fill('Bakk');
  await page.getByTestId('sg-result').first().waitFor();
  ok(state.searches.at(-1)?.kind === 'business' && state.searches.at(-1)?.lang === 'en', `google: business-only search (${JSON.stringify(state.searches.at(-1))})`);
  ok(await page.getByTestId('sg-result').count() === 2, 'google: results listed');
  await page.getByTestId('sg-result').first().click();
  await page.getByTestId('sg-selected').waitFor();
  ok((await page.getByTestId('sg-selected-name').innerText()) === 'Bakkerij De Hoek', 'google: selected name');
  ok((await page.getByTestId('sg-selected-meta').innerText()) === 'Haarlem · Bakery', 'google: "city · category"');
  ok((await text(page)).includes(c.selected), 'google: "Selected business" label');
  await page.screenshot({ path: `${SHOTS}/google-selected-en-390.png`, fullPage: true });
  // clear and pick again
  await page.getByTestId('sg-clear').click();
  ok(await page.getByTestId('sg-search').isVisible(), 'google: clear returns to the search');
  await page.getByTestId('sg-search').fill('Bakkerij');
  await page.getByTestId('sg-result').first().click();
  await page.getByTestId('sg-selected').waitFor();
  await page.getByTestId('sg-reason').fill('Best croissants!');
  ok((await page.getByTestId('sg-count').innerText()) === '16/250', 'reason counter');
  await page.getByTestId('sg-submit').click();
  await page.getByTestId('tip-success').waitFor();
  const body = state.posts.at(-1);
  ok(body && body.business_name === 'Bakkerij De Hoek' && body.city === 'Haarlem' && body.category === 'Bakery', `google: posts name/city/category (${JSON.stringify(body)})`);
  ok(body?.google_place_id === 'ChIJbakery0001' && body?.address === 'Botermarkt 3, 2011 XL Haarlem', 'google: posts Place ID + address');
  ok(body?.reason === 'Best croissants!' && body?.locale === 'en' && body?.website === '', 'google: reason, locale, empty honeypot');
  const s = await text(page, '[data-testid=tip-success]');
  ok(s.includes(c.doneTitle) && s.includes(c.doneBody), 'confirmation: title + body');
  ok(s.includes(c.explore) && s.includes(c.another), 'confirmation: both buttons');
  ok(await page.getByTestId('suggest-art-thanks').isVisible(), 'confirmation: illustration');
  ok(await page.evaluate(() => document.activeElement?.dataset?.testid === 'suggest-done-title'), 'confirmation: focus on the title');
  ok(await noHScroll(page), 'confirmation: no horizontal scroll');
  await page.screenshot({ path: `${SHOTS}/done-en-390.png`, fullPage: true });
  // another -> fresh form
  await page.getByTestId('suggest-another').click();
  await page.getByTestId('sg-search').waitFor();
  ok(await page.getByTestId('sg-search').inputValue() === '' && await page.getByTestId('sg-reason').inputValue() === '' && await page.getByTestId('sg-selected').count() === 0, 'another: fresh form');
  ok(await page.locator('[data-testid=sg-mode-google][aria-pressed=true]').count() === 1, 'another: back on Google search');
  // submit again (manual) then keep exploring
  await page.getByTestId('sg-mode-manual').click();
  await page.locator('[data-testid=sg-manual] input').nth(0).fill('Cafe Twee');
  await page.locator('[data-testid=sg-manual] input').nth(1).fill('Haarlem');
  await page.getByTestId('sg-submit').click();
  await page.getByTestId('suggest-explore').click();
  await page.waitForURL((u) => u.pathname === '/discover', { timeout: 120000 });
  ok(new URL(page.url()).pathname === '/discover', 'Keep Exploring -> /discover');
  ok(errs.length === 0, `google flow: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 3. Manual entry (NL 390), failure keeps input ────────────────────────────────────────────────────────────────────────────────
{
  const c = L.nl;
  const { ctx, page, errs, state } = await open({ width: 390, locale: 'nl', failPost: true });
  await go(page);
  await page.getByTestId('sg-mode-manual').click();
  await page.getByTestId('sg-submit').click();
  const t = await text(page);
  ok(t.includes(c.errName) && t.includes(c.errCity), 'manual: name + city required');
  ok((await page.locator('[data-testid=sg-manual]').innerText()).includes(c.optional), 'manual: category marked optional');
  await page.locator('[data-testid=sg-manual] input').nth(0).fill('Bakkerij De Hoek');
  await page.locator('[data-testid=sg-manual] input').nth(1).fill('Haarlem');
  await page.getByTestId('sg-submit').click();
  await page.locator('[data-testid=tip-dialog] [role=alert]').first().waitFor();
  ok(await page.locator('[data-testid=sg-manual] input').nth(0).inputValue() === 'Bakkerij De Hoek', 'manual: input survives a failure');
  state.failPost = false;
  await page.getByTestId('sg-submit').click();
  await page.getByTestId('tip-success').waitFor();
  const body = state.posts.at(-1);
  ok(body.business_name === 'Bakkerij De Hoek' && body.city === 'Haarlem' && body.category === '' && body.reason === '' && !('google_place_id' in body), `manual: posts without Google fields (${JSON.stringify(body)})`);
  ok((await text(page, '[data-testid=tip-success]')).includes(c.doneTitle), 'manual: NL confirmation');
  await page.screenshot({ path: `${SHOTS}/done-nl-390.png`, fullPage: true });
  ok(errs.length === 0, `manual: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 4. Search unavailable / no city / switching keeps the pick ───────────────────────────────────────────────────────────────────
{
  const { ctx, page, state } = await open({ width: 390, locale: 'en', search: 'nominatim' });
  await go(page);
  await page.getByTestId('sg-search').fill('Botermarkt');
  await page.getByTestId('sg-unavailable').waitFor();
  ok((await page.getByTestId('sg-unavailable').innerText()).includes(L.en.unavailable), 'unavailable: message');
  ok(await page.getByTestId('sg-result').count() === 0, 'unavailable: address rows not offered as businesses');
  await page.getByTestId('sg-unavailable').locator('button').click();
  ok(await page.getByTestId('sg-manual').isVisible(), 'unavailable: switches to manual entry');

  state.search = 'google';
  await page.getByTestId('sg-mode-google').click();
  await page.getByTestId('sg-search').fill('Vessem');
  await page.getByTestId('sg-result').nth(1).click();
  await page.getByTestId('sg-manual').waitFor();
  ok(await page.locator('[data-testid=sg-manual] input').nth(0).inputValue() === 'Bakkerij Van Vessem', 'no city: name carried to manual');
  ok((await text(page)).includes(L.en.errCity), 'no city: asks for the city');

  await page.getByTestId('sg-mode-google').click();
  await page.getByTestId('sg-search').fill('Hoek');
  await page.getByTestId('sg-result').first().click();
  await page.getByTestId('sg-selected').waitFor();
  await page.getByTestId('sg-mode-manual').click();
  ok(await page.locator('[data-testid=sg-manual] input').nth(1).inputValue() === 'Haarlem', 'switching to manual keeps the Google pick');
  await ctx.close();
}

// ── 5. Close + Coming Soon dialog ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open({ width: 390, locale: 'en' });
  await go(page);
  await page.getByTestId('suggest-close').click();
  await page.waitForURL((u) => u.pathname !== '/suggest-a-local-favourite', { timeout: 120000 });
  ok(new URL(page.url()).pathname !== '/suggest-a-local-favourite', 'close leaves the page');
  await page.goto(`${APP}/coming-soon`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/coming-soon' && await page.getByTestId('tip-open').count()) {
    await page.getByTestId('tip-open').first().click();
    await page.getByTestId('suggest-title').waitFor();
    ok((await text(page)).includes(L.en.title), 'Coming Soon: dialog shows the redesigned form');
    await page.getByTestId('sg-mode-manual').click();
    await page.locator('[data-testid=sg-manual] input').nth(0).fill('Cafe Drie');
    await page.locator('[data-testid=sg-manual] input').nth(1).fill('Haarlem');
    await page.getByTestId('sg-submit').click();
    await page.getByTestId('suggest-explore').click();
    ok(await page.getByTestId('tip-dialog').count() === 0, 'Coming Soon: Keep Exploring closes the dialog');
  } else {
    console.log('(Coming Soon redirected: website phase LIVE on this backend, dialog check skipped)');
  }
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  FAIL ${f}`).join('\n'));
process.exit(fail ? 1 : 0);
