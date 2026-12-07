// Store Page Social & Website Links V1.1 (client 7 Dec 2026): the Instagram / Facebook / Website tile that replaces the category tile, the
// "Meer over deze zaak" section below Contact, the Google Maps fallback and the category-tile fallback; NL/EN, 320 / 390 / 1280 px, dark
// mode, accessible names, tap targets, centring, safe external links. Plus the business form (add / normalise / refuse / remove, only sent
// when changed) and, when the Admin app runs, the Admin links panel. Every API call is mocked in the browser; nothing leaves localhost.
//   APP=http://localhost:3300 [A_ADMIN=http://localhost:3472] SHOTS=<dir> node scripts/verify-store-social-links.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3300';
const ADMIN = process.env.A_ADMIN || '';
const SHOTS = process.env.SHOTS || '/tmp/store-social-links-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const IG = 'https://www.instagram.com/bistronoor';
const FB = 'https://www.facebook.com/bistronoor';
const WEB = 'https://bistronoor.nl';
const MAPS = 'https://maps.google.com/?cid=1234567890';
const CASES = {
  all: [{ kind: 'instagram', url: IG }, { kind: 'facebook', url: FB }, { kind: 'website', url: WEB }],
  two: [{ kind: 'facebook', url: FB }, { kind: 'website', url: WEB }],
  website: [{ kind: 'website', url: WEB }],
  maps: [{ kind: 'maps', url: MAPS }],
  none: [],
};
const PLACE = (items) => ({
  id: 'loc-1', slug: 'bistro', name: 'Bistro Noor', category: 'Eat & Drink', category_nl: 'Eten & Drinken', address: 'Schoterweg 30, 2021 HM Haarlem', city: { name: 'Haarlem' },
  coordinates: { lat: 52.39, lng: 4.63 }, images: [], gallery: [], gifts: [], reviews: [], attributes: [], special_dates: [], timezone: 'Europe/Amsterdam',
  weekly_hours: { monday: [{ open: '09:00', close: '17:00' }], tuesday: [{ open: '09:00', close: '17:00' }], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] },
  opening_hours: { monday: '09:00-17:00' }, rating_count: 0, contact: { phone: '023 123 4567' }, website: items.some((i) => i.kind === 'website') ? WEB : null,
  find_here: [{ key: 'lunch', label_nl: 'Lunch', label_en: 'Lunch' }], store_facts: { category_key: 'eat_drink', offer: [{ key: 'lunch', label_nl: 'Lunch', label_en: 'Lunch' }], features: [], options: [] },
  store_links: { items, fallback: items[0]?.kind === 'maps' },
});
const LABEL = { instagram: 'Instagram', facebook: 'Facebook', website: 'Website', maps: 'Google Maps' };
const T = { nl: { title: 'Meer over deze zaak', category: 'Eten & Drinken', group: 'Links van Bistro Noor' }, en: { title: 'More about this business', category: 'Eat & Drink', group: 'Links of Bistro Noor' } };

const browser = await chromium.launch();
const headersFor = (req) => ({ 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });

async function openPlace({ width, locale, items, theme }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg_cookie_consent', 'all');
    if (th) localStorage.setItem('lg-theme', th);
  }, { l: locale, th: theme });
  const leaks = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: headersFor(req), body: JSON.stringify(body) });
    if (url.port !== '3001') {
      if (url.hostname === 'localhost') return route.continue();
      // the merchant's own pages open in a new tab: answered locally, never fetched
      if (/(^|\.)(instagram\.com|facebook\.com|bistronoor\.nl)$/.test(url.hostname)) return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' });
      if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com|ggpht\.com)$/.test(url.hostname)) leaks.push(req.url());
      return route.abort();
    }
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/locations/loc-1') return json(PLACE(items));
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
  await page.getByTestId('place-tiles').waitFor({ timeout: 20000 });
  return { ctx, page, errs, leaks };
}

const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });

for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [320, 390, 1280]) {
    for (const [name, items] of Object.entries(CASES)) {
      if (width !== 390 && !['all', 'maps', 'none'].includes(name)) continue;
      const tag = `${locale} ${width}px ${name}`;
      const { ctx, page, errs, leaks } = await openPlace({ width, locale, items });
      const tiles = await page.locator('[data-testid=place-tiles] > *').evaluateAll((els) => els.map((e) => e.dataset.testid));

      if (!items.length) {
        ok(JSON.stringify(tiles) === JSON.stringify(['place-tile-hours', 'place-tile-location', 'place-tile-category', 'place-find-here']), `${tag}: the original category tile stays (${tiles})`);
        ok((await page.getByTestId('place-tile-category').innerText()).includes(L.category), `${tag}: category label`);
        ok(await page.getByTestId('place-tile-links').count() === 0, `${tag}: no links tile`);
        ok(await page.getByTestId('place-more-links').count() === 0, `${tag}: "${L.title}" hidden`);
        ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
        await ctx.close();
        continue;
      }

      // ── top: the tile ──
      ok(JSON.stringify(tiles) === JSON.stringify(['place-tile-hours', 'place-tile-location', 'place-tile-links', 'place-find-here']), `${tag}: links tile in the category tile's place, other three unchanged (${tiles})`);
      ok(await page.getByTestId('place-tile-category').count() === 0, `${tag}: category tile replaced`);
      const tile = page.getByTestId('place-tile-links');
      ok((await tile.getAttribute('aria-label')) === L.group, `${tag}: tile group name (${await tile.getAttribute('aria-label')})`);
      ok((await tile.innerText()).trim() === '', `${tag}: icons only, no visible text`);
      const anchors = tile.locator('a');
      const meta = await anchors.evaluateAll((els) => els.map((a) => ({ id: a.dataset.testid, href: a.getAttribute('href'), target: a.target, rel: a.rel, name: a.getAttribute('aria-label'), r: a.getBoundingClientRect().toJSON() })));
      ok(JSON.stringify(meta.map((m) => m.id)) === JSON.stringify(items.map((i) => `place-link-${i.kind}`)), `${tag}: fixed order (${meta.map((m) => m.id)})`);
      ok(meta.every((m, i) => m.href === items[i].url && m.target === '_blank' && m.rel === 'noopener noreferrer'), `${tag}: href + target=_blank + rel=noopener noreferrer`);
      ok(meta.every((m, i) => m.name === LABEL[items[i].kind]), `${tag}: accessible names ${meta.map((m) => m.name)}`);
      ok(meta.every((m) => m.r.width >= 44 && m.r.height >= 44), `${tag}: every icon its own >=44px tap target (${meta.map((m) => `${Math.round(m.r.width)}x${Math.round(m.r.height)}`)})`);
      ok(meta.every((m, i) => i === 0 || m.r.x >= meta[i - 1].r.x + meta[i - 1].r.width - 0.5), `${tag}: tap targets do not overlap`);
      const tb = await box(tile);
      const centres = meta.map((m) => m.r.x + m.r.width / 2 - (tb.x + tb.w / 2));
      ok(Math.abs(centres.reduce((a, b) => a + b, 0)) < 2, `${tag}: icons centred in the tile (offsets ${centres.map((c) => Math.round(c))})`);
      const hours = await box(page.getByTestId('place-tile-hours'));
      const find = await box(page.getByTestId('place-find-here'));
      ok(Math.abs(tb.w - hours.w) < 1 && Math.abs(tb.x - hours.x) < 1, `${tag}: same tile width/column as the other tiles (${Math.round(tb.w)} vs ${Math.round(hours.w)})`);
      ok(Math.abs(tb.h - find.h) < 2 && Math.abs(tb.y - find.y) < 1, `${tag}: same row height as its neighbour (${Math.round(tb.h)} vs ${Math.round(find.h)})`);
      const tileStyle = await page.evaluate(() => {
        const s = (id) => { const e = document.querySelector(`[data-testid=${id}]`); const c = getComputedStyle(e); return [c.backgroundColor, c.borderRadius].join('|'); };
        return [s('place-tile-links'), s('place-tile-hours')];
      });
      ok(tileStyle[0] === tileStyle[1], `${tag}: same tile styling (${tileStyle})`);
      const svgs = await anchors.evaluateAll((els) => els.map((a) => a.querySelector('svg')?.getAttribute('class') ?? ''));
      if (name === 'maps') ok(svgs[0].includes('lucide-globe'), `${tag}: Maps fallback uses the globe icon`);
      if (name === 'all') ok(svgs[2].includes('lucide-globe') && !svgs[0].includes('lucide') && !svgs[1].includes('lucide'), `${tag}: brand icons for Instagram / Facebook, globe for Website`);

      // ── bottom: "Meer over deze zaak" directly below Contact ──
      const more = page.getByTestId('place-more-links');
      ok(await more.count() === 1, `${tag}: "${L.title}" shown`);
      ok(await page.evaluate(() => document.querySelector('[data-testid=place-panel-contact]')?.nextElementSibling?.dataset.testid === 'place-more-links'), `${tag}: directly below Contact`);
      ok((await more.locator('h2').innerText()).trim() === L.title, `${tag}: section title`);
      const bottom = await more.locator('a').evaluateAll((els) => els.map((a) => ({ id: a.dataset.testid, href: a.getAttribute('href'), target: a.target, rel: a.rel, text: a.innerText.trim(), r: a.getBoundingClientRect().toJSON() })));
      ok(JSON.stringify(bottom.map((b) => b.text)) === JSON.stringify(items.map((i) => LABEL[i.kind])), `${tag}: icons with labels, same order (${bottom.map((b) => b.text)})`);
      ok(bottom.every((b, i) => b.href === meta[i].href && b.target === '_blank' && b.rel === 'noopener noreferrer'), `${tag}: same resolved links as the tile, opened safely`);
      ok(bottom.every((b) => b.r.width >= 44 && b.r.height >= 44), `${tag}: bottom tap targets >=44px`);
      const mb = await box(more);
      const ul = await box(more.locator('ul'));
      const bc = bottom.map((b) => b.r.x + b.r.width / 2 - (ul.x + ul.w / 2));
      ok(Math.abs(bc.reduce((a, b) => a + b, 0)) < 2 && Math.abs(ul.x + ul.w / 2 - (mb.x + mb.w / 2)) < 1, `${tag}: bottom links centred`);

      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no horizontal scroll`);
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);

      // safe external navigation: a new tab, the Store Page stays
      if (name === 'all' && width === 390) {
        const before = page.url();
        const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null), tile.locator('a').first().click()]);
        ok(popup && popup.url().startsWith('https://www.instagram.com/'), `${tag}: Instagram opens in a new tab (${popup?.url()})`);
        ok(page.url() === before, `${tag}: the LocalGifts page is not replaced`);
        if (popup) ok(await popup.evaluate(() => window.opener === null).catch(() => true), `${tag}: no window.opener in the new tab`);
        await popup?.close().catch(() => {});
      }
      if (name === 'maps' && width === 390) {
        ok(bottom[0].href === MAPS && bottom[0].text === 'Google Maps', `${tag}: Maps label + business place URL`);
      }
      ok(leaks.length === 0, `${tag}: nothing leaves localhost ${leaks.slice(0, 2).join(' ')}`);

      if (width === 390 && name === 'all') {
        await page.getByTestId('place-tiles').screenshot({ path: `${SHOTS}/top-${locale}-390.png` });
        await page.locator('[data-testid=place-panels]').screenshot({ path: `${SHOTS}/bottom-${locale}-390.png` });
        await page.screenshot({ path: `${SHOTS}/page-${locale}-390.png`, fullPage: true });
      }
      if (width === 320 && name === 'all') await page.getByTestId('place-tiles').screenshot({ path: `${SHOTS}/top-${locale}-320.png` });
      if (width === 1280 && name === 'all') await page.screenshot({ path: `${SHOTS}/page-${locale}-1280.png`, fullPage: true });
      if (width === 390 && name === 'maps') await page.locator('[data-testid=place-panels]').screenshot({ path: `${SHOTS}/maps-${locale}-390.png` });
      await ctx.close();
    }
  }
}

// ── dark mode ──
for (const name of ['all', 'maps']) {
  const tag = `dark nl 390px ${name}`;
  const { ctx, page, errs } = await openPlace({ width: 390, locale: 'nl', items: CASES[name], theme: 'dark' });
  ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: dark theme active`);
  const c = await page.evaluate(() => {
    const more = document.querySelector('[data-testid=place-more-links]');
    const label = more.querySelector('a span:last-child');
    const globe = document.querySelector('[data-testid=place-tile-links] .lucide-globe');
    const tile = document.querySelector('[data-testid=place-tile-links]');
    return { moreBg: getComputedStyle(more).backgroundColor, label: getComputedStyle(label).color, title: getComputedStyle(more.querySelector('h2')).color, globe: globe ? getComputedStyle(globe).color : null, tileBg: getComputedStyle(tile).backgroundColor, body: getComputedStyle(document.body).backgroundColor };
  });
  // relative lightness 0..1 of an rgb() or oklab()/oklch() colour
  const lum = (col) => { const m = String(col).match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return /^ok/.test(col) ? m[0] : (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
  ok(lum(c.moreBg) < 0.3 && lum(c.tileBg) < 0.3, `${tag}: dark surfaces (${c.moreBg}, ${c.tileBg})`);
  ok(lum(c.label) > 0.7 && lum(c.title) > 0.7, `${tag}: light labels (${c.label}, ${c.title})`);
  ok(c.globe && lum(c.globe) > 0.5, `${tag}: globe readable on dark (${c.globe})`);
  ok(errs.length === 0, `${tag}: no page errors`);
  await page.getByTestId('place-tiles').screenshot({ path: `${SHOTS}/dark-top-${name}.png` });
  await page.locator('[data-testid=place-panels]').screenshot({ path: `${SHOTS}/dark-bottom-${name}.png` });
  await ctx.close();
}

// ── keyboard: each link is its own focus stop ──
{
  const { ctx, page } = await openPlace({ width: 390, locale: 'nl', items: CASES.all });
  await page.getByTestId('place-tile-location').focus();
  const seen = [];
  for (let i = 0; i < 3; i += 1) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))); }
  ok(JSON.stringify(seen) === JSON.stringify(['Instagram', 'Facebook', 'Website']), `keyboard: Tab reaches each icon in order (${seen})`);
  await ctx.close();
}

// ── business form: Business details (live business) and onboarding ──
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'owner-1', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

async function openProfile({ locale = 'nl', status = 'live', social = {} } = {}) {
  const s = { live: { id: 'loc-a', name: 'Bistro Noor', kvk_number: '12345678', address: 'Kerkstraat 1', coordinates: { lat: 52, lng: 4 }, website: WEB, social_links: social, contact: { phone: '0201234567', email: 'noor@test.invalid' }, description_nl: 'Tekst', description_en: 'Text', images: [], opening_hours: { monday: '09:00-17:00' } }, writes: [] };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(({ session, loc }) => { localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(session)); localStorage.setItem('lg_locale', loc); localStorage.setItem('lg_cookie_consent', 'all'); }, { session: SESSION, loc: locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: headersFor(req), body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/api/business/me') return json({ role: 'owner', permissions: 'all', partnerId: 'partner-a', locale, onboarding_status: status, onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] }, onboarding_readiness: { business_complete: false, gift_complete: false, gift_count: 0 } });
      if (p === '/api/business/locations') return json([{ id: 'loc-a', name: 'Bistro Noor' }]);
      if (p === '/api/business/locations/loc-a/profile/change-request') return json(null);
      if (p === '/api/business/locations/loc-a/profile') {
        if (req.method() === 'PATCH') {
          const body = req.postDataJSON();
          s.writes.push(body);
          if (body.social_links) s.live.social_links = body.social_links;
          return json({ ...s.live, pending_change: null, pending_change_request: status === 'live' ? { id: 'req-1' } : null });
        }
        return json({ ...s.live, pending_change: null });
      }
      return json(null);
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${APP}/business/more/profile`);
  await page.getByTestId('profile-instagram').waitFor({ timeout: 25000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(300);
  return { ctx, page, s, errs };
}
const saveButton = (page) => page.locator('button', { hasText: /Wijzigingen opslaan|Save changes|Opslaan en doorgaan|Save and continue/ }).last();

for (const locale of ['nl', 'en']) {
  const tag = `${locale} business form`;
  const { ctx, page, s, errs } = await openProfile({ locale, social: { facebook: FB } });
  ok((await page.getByTestId('profile-facebook').inputValue()) === FB, `${tag}: saved Facebook link loaded`);
  ok((await page.getByTestId('profile-instagram').inputValue()) === '' && (await page.getByTestId('profile-website').inputValue()) === WEB, `${tag}: Instagram empty, website reused`);
  ok((await page.getByLabel(locale === 'nl' ? 'Instagram-URL' : 'Instagram URL').count()) === 1, `${tag}: labelled Instagram field`);
  if (locale === 'nl') await page.getByTestId('profile-store-links').screenshot({ path: `${SHOTS}/business-form-nl.png` });

  // an unchanged save sends no links change (nothing extra for Admin to review)
  await saveButton(page).click();
  await page.waitForTimeout(800);
  ok(s.writes.length === 1 && !('social_links' in s.writes[0]), `${tag}: unchanged links are not sent`);

  // invalid: inline error, nothing saved
  await page.getByTestId('profile-instagram').fill('https://evil.example/bistronoor');
  ok(await page.getByTestId('profile-instagram-error').isVisible(), `${tag}: invalid Instagram shows an inline error`);
  ok((await page.getByTestId('profile-instagram').getAttribute('aria-invalid')) === 'true', `${tag}: aria-invalid on the field`);
  await saveButton(page).click();
  await page.waitForTimeout(600);
  ok(s.writes.length === 1, `${tag}: an invalid link is never sent`);

  // add: normalised on blur, saved together with the kept Facebook link
  await page.getByTestId('profile-instagram').fill('instagram.com/bistronoor/');
  await page.getByTestId('profile-instagram').blur();
  ok((await page.getByTestId('profile-instagram').inputValue()) === 'https://instagram.com/bistronoor', `${tag}: normalised on blur (${await page.getByTestId('profile-instagram').inputValue()})`);
  await saveButton(page).click();
  await page.waitForTimeout(800);
  ok(JSON.stringify(s.writes.at(-1)?.social_links) === JSON.stringify({ facebook: FB, instagram: 'https://instagram.com/bistronoor' }), `${tag}: add sends both links (${JSON.stringify(s.writes.at(-1)?.social_links)})`);

  // remove
  await page.getByTestId('profile-facebook').fill('');
  await saveButton(page).click();
  await page.waitForTimeout(800);
  ok(JSON.stringify(s.writes.at(-1)?.social_links) === JSON.stringify({ instagram: 'https://instagram.com/bistronoor' }), `${tag}: clearing a field removes that link`);
  ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}
{
  const tag = 'onboarding (draft) business details';
  const { ctx, page, s, errs } = await openProfile({ locale: 'nl', status: 'draft' });
  ok(await page.getByTestId('profile-instagram').isVisible() && await page.getByTestId('profile-facebook').isVisible(), `${tag}: link fields offered`);
  const body = await page.locator('body').innerText();
  ok(!/Instagram-URL \*|Facebook-URL \*/.test(body), `${tag}: links are not marked as required`);
  await saveButton(page).click();
  await page.waitForTimeout(1000);
  ok(s.writes.length === 1 && !('social_links' in s.writes[0]), `${tag}: saving without links works`);
  ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ── Admin: the links panel on the location page (only when the Admin app runs) ──
let adminRan = false;
if (ADMIN && await fetch(`${ADMIN}/`).then(() => true).catch(() => false)) {
  adminRan = true;
  const loc = { id: 'loc-a', name: 'Bistro Noor', slug: 'bistro', address: 'Kerkstraat 1', city: 'Haarlem', active: true, website: WEB, social_links: { instagram: IG }, order_link: null, order_active: false, book_link: null, book_active: false, images: [], menu: {}, contact: {}, partner: { name: 'Noor' }, main_category: { name: 'Eat & Drink' } };
  const puts = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin' });
      if (p === '/api/admin/locations/loc-a') {
        if (req.method() === 'PUT') {
          const body = req.postDataJSON(); puts.push(body);
          if (String(body.social_links?.facebook ?? '').includes('evil')) return json({ status: 'error', errors: { facebook: 'Enter a valid Facebook link, for example facebook.com/yourbusiness' } }, 400);
          Object.assign(loc, { website: body.website, social_links: body.social_links });
          return json(loc);
        }
        return json(loc);
      }
      if (p === '/api/admin/locations') return json([loc]); // the detail page reads the location from the list
      if (p.startsWith('/api/admin/locations/loc-a/')) return json([]);
      return json([]);
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${ADMIN}/admin/locations/loc-a`);
  await page.getByTestId('store-links').waitFor({ timeout: 25000 });
  ok((await page.getByTestId('store-link-instagram-value').innerText()).includes(IG), 'admin: current Instagram link shown');
  await page.getByTestId('store-links-edit').click();
  await page.getByTestId('store-link-facebook').fill('https://evil.example/x');
  await page.getByTestId('store-links-save').click();
  await page.getByTestId('store-link-facebook-error').waitFor({ timeout: 8000 }).catch(() => {});
  ok(await page.getByTestId('store-link-facebook-error').isVisible().catch(() => false), 'admin: the server refusal is shown next to Facebook');
  await page.getByTestId('store-link-facebook').fill('facebook.com/bistronoor');
  await page.getByTestId('store-link-instagram').fill('');
  await page.getByTestId('store-links-save').click();
  await page.getByTestId('store-links-edit').waitFor({ timeout: 8000 }).catch(() => {});
  const last = puts.at(-1);
  ok(last && JSON.stringify(last.social_links) === JSON.stringify({ facebook: 'facebook.com/bistronoor' }) && last.website === WEB, `admin: edit + remove sent (${JSON.stringify(last)})`);
  await page.getByTestId('store-links').screenshot({ path: `${SHOTS}/admin-links.png` });
  ok(errs.length === 0, `admin: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed${adminRan ? '' : ' (Admin app not running: Admin panel not checked)'}  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
