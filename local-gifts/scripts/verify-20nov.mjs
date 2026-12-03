// Client handoff 20 Nov 2026 + answers 11/12 + #68, in a real browser. Every API call is mocked in the browser; nothing leaves localhost.
//   Business logo (#71), clickable header logos, Reveal slide-3 ribbon in the logo red, Discover banner + subcategory chip colours,
//   Give Home (hero photo, occasion row -> Give Step 2, calendar, ribbon), My Gifts sorting (#68), deleting drafts (answer 11),
//   Gift Maker leave warning (answer 12).
//   APP=http://localhost:3100 node scripts/verify-20nov.mjs   (WIDTHS=390,1280 default)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/20nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const OCCS = [
  { key: 'kerst', tile_label: { nl: 'Kerst', en: 'Christmas' }, tile_image_url: '/give-home/occ-christmas.jpg', countdown_days: 36 },
  { key: 'verjaardag', tile_label: { nl: 'Verjaardag', en: 'Birthday' }, tile_image_url: '/give-home/occ-birthday.jpg', countdown_days: null },
  { key: 'bedankje', tile_label: { nl: 'Bedankje', en: 'Thank you' }, tile_image_url: '/give-home/occ-thank-you.jpg', countdown_days: null },
  { key: 'sinterklaas', tile_label: { nl: 'Sinterklaas', en: 'Sinterklaas' }, tile_image_url: '/give-home/occ-sinterklaas.jpg', countdown_days: null },
  { key: 'zomerfeest', tile_label: { nl: 'Zomerfeest', en: 'Summer party' }, tile_image_url: '/give-home/occ-newyear.jpg', countdown_days: null },
];
const CATS = [
  { id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1, subcategories: [{ id: 's-shop', name: 'Books', name_nl: 'Boeken', is_active: true }] },
  { id: '9a3dae7b-2340-4373-bc39-fe41027f59f3', name: 'Eat & Drink', name_nl: 'Eten & Drinken', is_active: true, sort_order: 2, subcategories: [{ id: 's-coffee', name: 'Coffee', name_nl: 'Koffie', is_active: true }, { id: 's-bakery', name: 'Bakery', name_nl: 'Bakkerij', is_active: true }] },
  { id: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', name: 'Experiences', name_nl: 'Ervaringen', is_active: true, sort_order: 3, subcategories: [{ id: 's-workshops', name: 'Workshops', name_nl: 'Workshops', is_active: true }] },
  { id: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8', name: 'Services & Care', name_nl: 'Diensten & Zorg', is_active: true, sort_order: 4, subcategories: [] },
];
const day = (n) => new Date(Date.now() + n * 86400000).toISOString();
const LOC = { id: 'l1', name: 'Bistro Noor', city: { name: 'Haarlem' } };
const inst = (id, o) => ({ id, type: 'value', status: 'delivered', value_cents: 2500, balance_cents: 2500, price_paid_cents: 2500, is_gift: true, created_at: day(-10), delivered_at: day(-10), updated_at: day(-10), expires_at: day(300), location: LOC, gift: { title_nl: 'Tegoed', title_en: 'Credit', image_url: null }, ...o });
// newest by date: d (-1) > a (-5) > c (-20) > b (-40); expiry soonest: c (10) < b (50) < a (300), d undated last; value: b 10000 > a 5000 > d 2500 > c 1000
const MY = [
  inst('a', { delivered_at: day(-5), created_at: day(-30), value_cents: 5000, balance_cents: 100, expires_at: day(300) }),
  inst('b', { delivered_at: day(-40), created_at: day(-41), value_cents: 10000, balance_cents: 10000, expires_at: day(50) }),
  inst('c', { delivered_at: day(-20), created_at: day(-21), value_cents: 1000, balance_cents: 1000, expires_at: day(10) }),
  inst('d', { delivered_at: day(-1), created_at: day(-2), value_cents: 2500, balance_cents: 2500, expires_at: null }),
];
const baseGift = { location_id: 'loc-1', type: 'offer', description_nl: 'x', description_en: 'x', images: [], image_url: null, inclusions: [], quantity_sold: 0, validity_days: 731, pending_change: null, review_request: null, title_en: 'x', price_cents: 2500, reference_value_cents: 3000 };
const GIFTS = () => [
  { ...baseGift, id: 'live1', status: 'published', title_nl: 'Live Gift' },
  { ...baseGift, id: 'd1', status: 'draft', title_nl: 'Concept één' },
  { ...baseGift, id: 'd2', status: 'draft', title_nl: 'Concept in review', review_request: { id: 'rr', status: 'pending' } },
  { ...baseGift, id: 'd3', status: 'draft', title_nl: 'Concept afgewezen', review_request: { id: 'rr2', status: 'rejected' } },
];

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', session = false, business = false }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 } });
  const st = { writes: [], gifts: GIFTS() };
  await ctx.addInitScript(({ l, s, signed }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (signed) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION, signed: session || business });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (m !== 'GET') st.writes.push({ m, p });
    if (p === '/api/lg/occasion-pages') return json({ occasions: OCCS });
    if (p === '/api/categories') return json(CATS);
    if (p === '/api/lg/me/gifts') return json({ items: MY.map((i) => ({ ...i, role: 'received' })), page: 1, limit: 20, total: MY.length });
    if (p === '/api/lg/me/cards') return json({ items: [] });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: 'owner@test.invalid', first_name: 'QA', onboarding_completed_at: day(-100) });
    if (p === '/api/business/me') return business ? json({ ...BIZ, locale }) : json({ error: 'not_a_business' }, session ? 403 : 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    if (p === '/api/business/locations/loc-1/lg/gifts' && m === 'GET') return json({ location: { id: 'loc-1', name: 'Bistro Noor' }, gifts: st.gifts });
    const del = p.match(/^\/api\/business\/locations\/loc-1\/lg\/gifts\/([a-z0-9]+)$/);
    if (del && m === 'DELETE') { st.gifts = st.gifts.filter((g) => g.id !== del[1]); return json({ id: del[1] }); }
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/reveal/rv/teaser') return json({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', recipient_name: 'Mark', locale, occasion_reveal: null, opened: false });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}

for (const width of (process.env.WIDTHS || '390,1280').split(',').map(Number)) {
  for (const locale of ['nl', 'en']) {
    const tag = `${width}px ${locale}`;
    // ── Give Home ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      await page.getByTestId('give-occasion-tile-kerst').waitFor({ timeout: 20000 });
      ok((await page.getByTestId('give-hero-photo').getAttribute('src'))?.includes('hero-box'), `${tag} give: supplied gift-box photo is the hero background`);
      ok(await page.getByTestId('give-help-me-choose').isVisible(), `${tag} give: CTA stays real UI`);
      const hero = await page.getByTestId('give-hero').boundingBox(); const occ = await page.getByTestId('give-occasions-widget').boundingBox(); const cal = await page.getByTestId('give-calendar-widget').boundingBox();
      ok(occ.y >= hero.y + hero.height - 1, `${tag} give: occasions sit below the hero`);
      ok(width >= 1024 ? cal.y >= hero.y + hero.height - 1 : cal.y >= occ.y + occ.height - 1, `${tag} give: calendar below the occasions`);
      const row = await page.getByTestId('give-occasions-row').evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, ox: getComputedStyle(e).overflowX }));
      ok(row.ox === 'auto' && (width >= 1024 || row.sw > row.cw), `${tag} give: occasion cards in a horizontal scroll row (${JSON.stringify(row)})`);
      ok(await page.getByTestId('give-occasion-tile-kerst').getAttribute('href') === '/give/wish?occasion=christmas&page=kerst', `${tag} give: Kerst opens Give Step 2 with christmas`);
      ok(await page.getByTestId('give-occasion-tile-verjaardag').getAttribute('href') === '/give/wish?occasion=birthday&page=verjaardag', `${tag} give: Verjaardag -> birthday`);
      ok(await page.getByTestId('give-occasion-tile-bedankje').getAttribute('href') === '/give/wish?occasion=thanks&page=bedankje', `${tag} give: Bedankje -> thanks`);
      ok(await page.getByTestId('give-occasion-tile-zomerfeest').getAttribute('href') === '/give/occasions/zomerfeest', `${tag} give: an occasion without a Give match keeps its page`);
      ok(await page.getByTestId('give-calendar-widget').getAttribute('href') === '/calendar', `${tag} give: calendar opens the existing calendar`);
      ok((await page.getByTestId('give-occasion-countdown').first().innerText()).includes('36'), `${tag} give: Christmas countdown`);
      // the shell scrolls inside its own container (not the window); since 3 Dec the Give home is taller than a phone screen, so scroll that too
      await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); for (const el of document.querySelectorAll('main, main *, body > div, body > div *')) if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight; }); await page.waitForTimeout(300);
      const rib = await page.getByTestId('give-ribbon').boundingBox();
      ok(rib && rib.width >= width - 20, `${tag} give: ribbon full width`);
      if (width < 1024) {
        const navTop = await page.locator('nav').last().evaluate((n) => n.getBoundingClientRect().top);
        ok(rib.y + rib.height <= navTop + 2 && navTop - (rib.y + rib.height) < 30, `${tag} give: ribbon sits directly above the bottom nav (${Math.round(rib.y + rib.height)} vs ${Math.round(navTop)})`);
      }
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} give: no horizontal page scroll`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SHOTS}/give-${width}-${locale}.png`, fullPage: true });
      // customer header logo -> Home
      const logoLink = page.locator(width >= 1024 ? 'header a[aria-label="LocalGifts, Home"]' : 'a[aria-label="LocalGifts, Home"]').first();
      ok(width < 1024 || (await logoLink.getAttribute('href')) === '/home', `${tag} customer header logo -> /home`);
      ok(errs.length === 0, `${tag} give: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // ── Discover: banner + subcategory chips ──
    // Brief 1 Dec 2026 (#7) supersedes the 20 Nov banner and chip colours: no banner on Ontdek; chips unselected = page background +
    // light-grey border, selected = accent tint + darker label; no removable badges (exact colours in verify-discover-1dec.mjs).
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/discover`, { waitUntil: 'networkidle' });
      await page.getByTestId('discover-cat-shops').waitFor({ timeout: 20000 });
      ok(await page.getByTestId('discover-banner').count() === 0, `${tag} discover: no banner (brief 1 Dec #7)`);
      await page.getByTestId('discover-cat-experiences').click();
      await page.getByTestId('discover-cat-eat_drink').click();
      const chip = page.getByTestId('discover-sub-s-workshops');
      await chip.waitFor({ timeout: 8000 });
      const st0 = await chip.evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, w: c.borderTopWidth }; });
      await chip.click(); await page.waitForTimeout(300);
      const st1 = await chip.evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color }; });
      ok(st0.w === '1px' && st1.bg !== st0.bg && st1.fg !== 'rgb(255, 255, 255)', `${tag} discover: selected chip = tint, readable label (${JSON.stringify({ st0, st1 })})`);
      ok(await page.locator('[data-testid^=active-chip-]').count() === 0, `${tag} discover: no removable badges`);
      await page.screenshot({ path: `${SHOTS}/discover-${width}-${locale}.png` });
      ok(errs.length === 0, `${tag} discover: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── Reveal slide 3 ribbon: the logo red ──
{
  const { ctx, page } = await open({});
  await page.goto(`${APP}/gifts/reveal/rv`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const css = await page.evaluate(() => { const out = []; for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) if (r.selectorText && /\.lgr-band\b|lgr-lid-slab::after/.test(r.selectorText)) out.push(r.style.background || r.style.backgroundImage); } catch { /* cross-origin */ } } return out; });
  const painted = css.filter(Boolean);
  ok(painted.length >= 3 && painted.every((b) => b.includes('rgb(236, 0, 5)')), `slide 3 ribbon uses the logo red #EC0005 (${painted.length} painted rules: ${painted.map((b) => b.slice(0, 60)).join(' | ')})`);
  ok(painted.every((b) => !b.includes('122, 20, 36')), 'slide 3 ribbon: no burgundy left');
  await ctx.close();
}

// ── My Gifts sorting (#68) ──
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs } = await open({ locale, session: true });
  await page.goto(`${APP}/my-gifts`, { waitUntil: 'networkidle' });
  const sel = page.getByTestId('mygifts-sort');
  await sel.waitFor({ timeout: 20000 });
  const order = async () => page.getByTestId('mygift-card').evaluateAll((els) => els.map((e) => e.getAttribute('href').split('/').pop()));
  ok((await order()).join() === 'd,a,c,b', `${locale} sort default newest first by date received (${await order()})`);
  const opts = await sel.locator('option').allInnerTexts();
  ok(locale === 'nl' ? opts.join('|') === 'Nieuwste eerst|Oudste eerst|Verloopt binnenkort|Hoogste waarde' : opts.join('|') === 'Newest first|Oldest first|Expiring soon|Highest value', `${locale} sort options (${opts.join('|')})`);
  await sel.selectOption('oldest'); ok((await order()).join() === 'b,c,a,d', `${locale} oldest first (${await order()})`);
  await sel.selectOption('expiry'); ok((await order()).join() === 'c,b,a,d', `${locale} expiring soon, undated last (${await order()})`);
  await sel.selectOption('value'); ok((await order()).join() === 'b,a,d,c', `${locale} highest value = original value, not balance (${await order()})`);
  ok((await page.getByTestId('mygifts-count').innerText()).includes('4'), `${locale} sorting keeps the same Gifts`);
  await page.goto(`${APP}/discover`, { waitUntil: 'networkidle' }); await page.goBack({ waitUntil: 'networkidle' });
  await page.getByTestId('mygifts-sort').waitFor();
  ok(await page.getByTestId('mygifts-sort').inputValue() === 'value' && (await order()).join() === 'b,a,d,c', `${locale} sort kept after navigating back`);
  await page.screenshot({ path: `${SHOTS}/mygifts-sort-${locale}.png` });
  ok(errs.length === 0, `${locale} my gifts: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

// ── Business: logo, delete drafts (answer 11), Gift Maker leave warning (answer 12) ──
for (const locale of ['nl', 'en']) {
  const { ctx, page, st, errs } = await open({ locale, business: true });
  await page.goto(`${APP}/business/gifts`, { waitUntil: 'networkidle' });
  await page.getByTestId('gifts-tab-drafts').waitFor({ timeout: 20000 });
  const bl = page.getByTestId('business-logo-link').first();
  ok(await bl.getAttribute('href') === '/business/home', `${locale} business logo -> Business Home`);
  ok(await bl.locator('img').getAttribute('data-logo') === 'business' && (await bl.locator('img').getAttribute('src')).includes('business-logo'), `${locale} business screens use the Business logo`);
  await page.getByTestId('gifts-tab-drafts').click(); await page.waitForTimeout(300);
  ok(await page.getByTestId('gift-delete-d1').count() === 1 && await page.getByTestId('gift-delete-d3').count() === 1, `${locale} delete on every draft (incl. one whose review asked for changes)`);
  ok(await page.getByTestId('gift-delete-d2').count() === 0, `${locale} no delete on a draft in review`);
  await page.getByTestId('gifts-tab-active').click(); await page.waitForTimeout(200);
  ok(await page.locator('[data-testid^=gift-delete-]').count() === 0, `${locale} no delete on live Gifts`);
  await page.getByTestId('gifts-tab-drafts').click(); await page.waitForTimeout(200);
  await page.getByTestId('gift-delete-d1').click();
  ok(st.writes.filter((w) => w.m === 'DELETE').length === 0, `${locale} delete asks for confirmation first`);
  await page.getByTestId('gift-delete-confirm').click(); await page.waitForTimeout(800);
  ok(st.writes.some((w) => w.m === 'DELETE' && w.p.endsWith('/lg/gifts/d1')), `${locale} confirmed delete removes the draft`);
  ok(await page.getByTestId('gift-delete-d1').count() === 0, `${locale} the deleted draft is gone from the list`);

  // Gift Maker: untouched -> leaves freely; changed -> warning with Stay / Leave
  await page.goto(`${APP}/business/gifts/create/details`, { waitUntil: 'networkidle' });
  const back = page.locator('header a[aria-label=Back]').first();
  await back.waitFor({ timeout: 20000 }); await page.waitForTimeout(500);
  await back.click(); await page.waitForTimeout(800);
  ok(await page.getByTestId('gift-maker-leave').count() === 0 && !page.url().includes('/create/'), `${locale} no warning without changes (${page.url()})`);
  await page.goto(`${APP}/business/gifts/create/details`, { waitUntil: 'networkidle' });
  await page.locator('header a[aria-label=Back]').first().waitFor(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: locale === 'nl' ? /Verrassing/ : /Surprise/ }).first().click(); await page.waitForTimeout(300);
  await page.locator('input[name=name]').fill('Mijn nieuwe Gift');
  await page.locator('header a[aria-label=Back]').first().click(); await page.waitForTimeout(400);
  ok(await page.getByTestId('gift-maker-leave').count() === 1 && page.url().includes('/create/details'), `${locale} changes -> warning, still on the page`);
  const txt = await page.getByTestId('gift-maker-leave').innerText();
  ok(locale === 'nl' ? /Blijven/.test(txt) && /Verlaten zonder opslaan/.test(txt) : /Stay/.test(txt) && /Leave without saving/.test(txt), `${locale} warning offers stay / leave (${txt.replace(/\n/g, ' / ')})`);
  await page.screenshot({ path: `${SHOTS}/leave-${locale}.png` });
  await page.getByTestId('gift-maker-stay').click(); await page.waitForTimeout(200);
  ok(await page.getByTestId('gift-maker-leave').count() === 0 && page.url().includes('/create/details'), `${locale} Stay keeps the Gift Maker open`);
  ok(await page.locator('input[name=name]').inputValue() === 'Mijn nieuwe Gift', `${locale} Stay keeps the typed text`);
  await page.locator('header a[aria-label=Back]').first().click(); await page.waitForTimeout(300);
  await page.getByTestId('gift-maker-leave-confirm').click();
  await page.waitForURL((u) => !u.pathname.includes('/create/'), { timeout: 8000 }).catch(() => {});
  ok(!page.url().includes('/create/'), `${locale} Leave without saving goes on (${page.url()})`);
  ok(errs.length === 0, `${locale} business: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
