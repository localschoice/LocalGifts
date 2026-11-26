// #3 business logo (upload -> Admin approval; Store Page shows only the approved logo; address "street number, city") and the three
// brand pages (V12). Every API call is mocked in the browser.   APP=http://localhost:3100 node scripts/verify-3-logo-brand.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/3-logo-brand-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const LOGO_PNG = '/tmp/3-logo-test.png';
writeFileSync(LOGO_PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
const PLACE = (logo) => ({ id: 'loc-1', slug: 'bistro-noor', name: 'Bistro Noor', category: 'Eat & Drink', address: 'Bistro Noor, 30, Schoterweg, Frans Halsbuurt, Haarlem, Noord-Holland, Nederland, 2021 HM, Nederland', city: { name: 'Haarlem' }, coordinates: { lat: 52.39, lng: 4.63 }, images: [], gallery: [], gifts: [], reviews: [], attributes: [], special_dates: [], opening_hours: {}, rating_count: 0, logo_url: logo, timezone: 'Europe/Amsterdam', contact: {} });

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', business = false, logo = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  const st = { logo: { logo_url: null, pending_url: null, status: 'none', review_note: null }, uploads: 0, removes: [] };
  await ctx.addInitScript(({ l, s, biz }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION, biz: business });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/business/me') return business ? json({ ...BIZ, locale }) : json({ error: 'x' }, 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    if (p === '/api/business/locations/loc-1/profile/logo') {
      if (m === 'POST') { st.uploads += 1; st.logo = { ...st.logo, pending_url: '/brand/localgifts-business-logo.png', status: 'pending', review_note: null }; }
      if (m === 'DELETE') { st.removes.push(url.searchParams.get('which')); st.logo = { ...st.logo, pending_url: null, status: st.logo.logo_url ? 'approved' : 'none' }; }
      return json(st.logo);
    }
    if (p === '/api/business/locations/loc-1/profile') return json({ id: 'loc-1', name: 'Bistro Noor', address: 'Schoterweg 30, Haarlem', images: [], opening_hours: {}, contact: {}, description: 'x' });
    if (p === '/api/lg/locations/loc-1') return json(PLACE(logo));
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}

for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    // Store Page: approved logo + "street number, city"
    {
      const { ctx, page, errs } = await open({ width, locale, logo: '/brand/localgifts-business-logo.png' });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.getByTestId('place-logo').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('place-logo').count() === 1, `${tag} store page shows the approved logo`);
      ok((await page.getByTestId('place-logo').locator('img').getAttribute('alt'))?.includes('Bistro Noor'), `${tag} logo has alt text`);
      const addr = page.getByTestId('place-address').first();
      if (!(await addr.isVisible().catch(() => false))) await page.getByText(locale === 'nl' ? 'Praktische informatie' : 'Practical information').first().click().catch(() => {});
      ok((await addr.innerText().catch(() => '')).trim() === 'Schoterweg 30, Haarlem', `${tag} address = street number, city (${await addr.innerText().catch(() => '')})`);
      if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/store-logo-${locale}.png` });
      ok(errs.length === 0, `${tag} store: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    {
      const { ctx, page } = await open({ width, locale, logo: null });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.locator('h1').first().waitFor({ timeout: 20000 });
      ok(await page.getByTestId('place-logo').count() === 0, `${tag} no logo -> nothing rendered`);
      await ctx.close();
    }
    // Business profile: upload -> pending, withdraw
    {
      const { ctx, page, st, errs } = await open({ width, locale, business: true });
      await page.goto(`${APP}/business/more/profile`, { waitUntil: 'networkidle' });
      const card = page.getByTestId('business-logo-card');
      await card.waitFor({ timeout: 20000 });
      ok(await card.getAttribute('data-status') === 'none', `${tag} logo card starts empty`);
      await page.getByTestId('business-logo-input').setInputFiles(LOGO_PNG);
      await page.waitForFunction(() => document.querySelector('[data-testid=business-logo-card]')?.dataset.status === 'pending', null, { timeout: 8000 }).catch(() => {});
      ok(st.uploads === 1 && await card.getAttribute('data-status') === 'pending', `${tag} upload -> waiting for approval`);
      ok((await page.getByTestId('business-logo-status').innerText()).includes(locale === 'nl' ? 'Wacht op goedkeuring' : 'Waiting for approval'), `${tag} status text`);
      ok(await page.getByTestId('business-logo-pending').count() === 1 && await page.getByTestId('business-logo-live').count() === 0, `${tag} pending logo shown, nothing live`);
      if (locale === 'nl' && width === 390) await card.screenshot({ path: `${SHOTS}/business-logo-${locale}.png` });
      await page.getByTestId('business-logo-withdraw').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=business-logo-card]')?.dataset.status === 'none', null, { timeout: 8000 }).catch(() => {});
      ok(st.removes.at(-1) === 'pending' && await card.getAttribute('data-status') === 'none', `${tag} withdraw the pending upload`);
      ok(errs.length === 0, `${tag} business: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // Brand pages (also at 320 px, the smallest phone)
    for (const width2 of (width === 390 ? [320, 390] : [width])) for (const [path, key, tiles] of [['/ons-verhaal', 'story', ['brand-inspiration-tile', 6]], ['/om-te-geven-en-te-beleven', 'give', ['brand-category-tile', 4]], ['/geef-het-op-jouw-manier', 'your-way', ['brand-reveal-tile', 4]]]) {
      const width = width2; const tag = `${locale} ${width}px`;
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
      await page.getByTestId('brand-page').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('brand-page').getAttribute('data-page') === key, `${tag} ${path} renders`);
      ok(await page.locator('h1').count() === 1 && await page.getByTestId('brand-hero').count() === 1, `${tag} ${path} one h1 + hero`);
      ok(await page.getByTestId(tiles[0]).count() === tiles[1], `${tag} ${path} ${tiles[1]} ${tiles[0]}`);
      ok(await page.locator('[data-brand-cta]').count() >= 1, `${tag} ${path} CTAs`);
      const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
      ok(broken.length === 0, `${tag} ${path} no broken images ${broken.join(' ')}`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} ${path} no horizontal scroll`);
      // 25 Nov 2026: the hero photo is its own banner; the text sits below it, so the subject (florist + bouquet, person + phone) is
      // never covered. The h1 starts in the lower part of the photo at most (the pill may overlap its faded bottom edge).
      {
        const [img, h1] = await Promise.all([page.getByTestId('brand-hero-image').boundingBox(), page.locator('h1').boundingBox()]);
        ok(img && img.width >= Math.min(width, 960) - 2 && img.height > 150, `${tag} ${path} hero photo shown as a full-width banner (${img && Math.round(img.width)}x${img && Math.round(img.height)})`);
        ok(img && h1 && h1.y >= img.y + img.height * 0.8, `${tag} ${path} hero text below the photo's subject`);
      }
      if (key === 'your-way') {
        // 25 Nov 2026: the demo CTA opens the interactive demo Reveal page (scripts/verify-demo-reveal.mjs covers the page itself)
        ok(await page.getByTestId('brand-demo-cta').getAttribute('href') === '/demo-reveal', `${tag} demo CTA links to /demo-reveal`);
        // Implementation_EN: "Demo CTA opens the existing guest-accessible example Reveal" -> the hero CTA too
        ok(await page.getByTestId('brand-hero-demo-cta').getAttribute('href') === '/demo-reveal', `${tag} hero CTA links to /demo-reveal`);
        // tile 03: label and sentence never repeat the same words (EN spec has "The excitement of unwrapping" for both)
        const tiles = await page.getByTestId('brand-reveal-tile').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('p')].map((p) => p.innerText.replace(/\s+/g, ' ').trim())));
        const norm = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        ok(tiles.every((ps) => new Set(ps.map(norm)).size === ps.length), `${tag} reveal tiles: no repeated text (${JSON.stringify(tiles)})`);
        ok(tiles[2].join(' ').includes(locale === 'nl' ? 'Spannend uitpakken' : 'The excitement of unwrapping'), `${tag} tile 03 label`);
        if (locale === 'nl') ok(tiles[2].join(' ').includes('De spanning van het uitpakken.'), `${tag} tile 03 NL sentence kept`);
        // tile 02: the small portrait art is shown whole over a blurred fill, not letterboxed with dark bars
        ok(await page.getByTestId('brand-reveal-tile-portrait').count() === 1 && await page.locator('[data-testid=brand-reveal-tile] img.object-contain').count() === 0, `${tag} tile 02 portrait art without side bars`);
        const p2 = await page.getByTestId('brand-reveal-tile-portrait').boundingBox();
        ok(p2 && p2.height <= 129 * 1.25, `${tag} tile 02 art not blown up (${p2 && Math.round(p2.height)} px tall, source 129)`);
      }
      if (width === 390) await page.screenshot({ path: `${SHOTS}/brand-${key}-${locale}.png`, fullPage: true });
      if (width !== 390) await page.screenshot({ path: `${SHOTS}/brand-${key}-${locale}-${width}.png` });
      ok(errs.length === 0, `${tag} ${path}: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
