// Business Center refinement (26 Nov 2026): "Mijn Storepagina" on Home and More, and the grouped More menu.
// Every API call is mocked in the browser (logged-in live business).   APP=http://localhost:3300 node scripts/verify-business-center.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3300';
const SHOTS = process.env.SHOTS || '/tmp/business-center-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const PHOTO = '/brand-pages/01/02_Verrassingsontbijt.webp';
const PLACE = { id: 'loc-1', slug: 'bistro-noor', name: 'Bistro Noor', category: 'Eat & Drink', address: 'Schoterweg 30, Haarlem', city: { name: 'Haarlem' }, coordinates: { lat: 52.39, lng: 4.63 }, images: [], gallery: [], gifts: [], reviews: [], attributes: [], special_dates: [], opening_hours: {}, rating_count: 0, logo_url: null, timezone: 'Europe/Amsterdam', contact: {} };

// The menu as it was before this change (captured from the old page, delivery on, owner): every destination must still be there.
const BEFORE_HREFS = [
  '/business/orders', '/business/menu', '/business/more/profile', '/business/more/business-preferences', '/business/more/delivery',
  '/business/more/preferences#notifications', '/business/more/account', '/business/more/help', '/business/more/hours', '/business/more/gallery',
  '/business/more/promote', '/business/more/team', '/business/more/payments', '/business/more/payouts', '/business/more/billing', '/business/more/reviews',
  '/business/more/customers', // Haarlem pilot (10 Dec 2026): Klanten, owners and managers
  '/business/more/usage-preferences', // Gebruik & Contact V2.6 (18 Dec 2026): the new Zaakvoorkeuren page
];
const L = {
  nl: {
    title: 'Mijn Storepagina', subtitle: 'Jouw zaak zoals klanten die zien.', view: 'Bekijken', manage: 'Beheren', signOut: 'Uitloggen',
    groups: ['Bedrijfsvoering', 'Zaakbeheer', 'Account & instellingen'],
    operations: ['Bestellingen', 'Promoten', 'Recensies', 'Klanten'],
    management: ['Zaakgegevens', 'Fotogalerij beheren', 'Menu & Prijzen', 'Openingstijden', 'Kenmerken', 'Zaakvoorkeuren', 'Thuisbezorging'],
    account: ['Meldingen', 'Account', 'Team & beveiliging', 'Mollie', 'Betalingen & uitbetalingen', 'Abonnement & facturering', 'Hulp'],
    shortcuts: ['Nieuwe Gift', 'Mijn Storepagina', 'Menu & Prijzen', 'Openingstijden'], // client 30 Nov 2026: four tiles
    hidden: 'Je Storepagina is nu niet zichtbaar voor klanten.',
  },
  en: {
    title: 'My Store Page', subtitle: 'Your business as customers see it.', view: 'View', manage: 'Manage', signOut: 'Sign out',
    groups: ['Business operations', 'Business management', 'Account & settings'],
    operations: ['Orders', 'Promote', 'Reviews', 'Customers'],
    management: ['Business details', 'Manage photo gallery', 'Menu & Prices', 'Opening hours', 'Features', 'Business preferences', 'Home delivery'],
    account: ['Notifications', 'Account', 'Team & security', 'Mollie', 'Payments & payouts', 'Plan & billing', 'Help'],
    shortcuts: ['New Gift', 'My Store Page', 'Menu & Prices', 'Opening hours'], // client 30 Nov 2026: four tiles
    hidden: 'Your Store Page is not visible to customers right now.',
  },
};
const HREFS = {
  operations: ['/business/orders', '/business/more/promote', '/business/more/reviews', '/business/more/customers'],
  management: ['/business/more/profile', '/business/more/gallery', '/business/menu', '/business/more/hours', '/business/more/business-preferences', '/business/more/usage-preferences', '/business/more/delivery'], // V2.6: Kenmerken + Zaakvoorkeuren
  account: ['/business/more/preferences#notifications', '/business/more/account', '/business/more/team', '/business/more/payments', '/business/more/payouts', '/business/more/billing', '/business/more/help'],
};

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', delivery = true, active = true, photo = PHOTO, role = 'owner' }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript(({ l, s, k }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (!sessionStorage.getItem('bc-seeded')) { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('bc-seeded', '1'); }
  }, { l: locale, s: SESSION, k: AUTH_KEY });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) {
      if (url.pathname === '/auth/v1/user') return json(USER);
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      return route.abort();
    }
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    // Real shapes: GET /api/business/me (business.controller getSession), /locations (getPartnerLocations), profile (business.profile), delivery-settings ({available, settings}).
    if (p === '/api/business/me') return json({ role, permissions: 'all', partnerId: 'p1', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } });
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active, card_slogan_nl: null, card_slogan_en: null }]);
    if (p === '/api/business/locations/loc-1/profile') return json({ id: 'loc-1', name: 'Bistro Noor', address: 'Schoterweg 30, Haarlem', images: photo ? [photo] : [], opening_hours: {}, contact: {}, description_nl: 'x', pending_change: null });
    if (p.endsWith('/lg/delivery-settings')) return json({ available: true, settings: { enabled: delivery } });
    if (p.endsWith('/lg/dashboard')) return json({ payments_received_cents: 0, value_redeemed_cents: 0, payable_cents: 0, active_gifts_count: 0, recent_sales: [] });
    if (p.endsWith('/lg/delivery-requests')) return json({ requests: [] });
    if (p === '/api/lg/locations/loc-1') return active ? json(PLACE) : json({ error: 'not_found' }, 404);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const go = (page, path) => page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
const waitMore = (page) => page.getByTestId('more-store-card').waitFor({ timeout: 60000 }).catch(() => {});
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const inViewport = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return !!r && r.top >= -2 && r.top < window.innerHeight * 0.6; }, sel);
// The section's first visible element is not hidden under the sticky top bar.
const notCovered = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); const r = el?.getBoundingClientRect(); if (!r) return false; const hit = document.elementFromPoint(r.left + 12, r.top + 8); return !!hit && el.contains(hit); }, sel);
const texts = async (page, testId) => (await page.getByTestId(testId).locator('[data-testid=more-item]').allInnerTexts()).map((s) => s.trim());
const hrefs = (page, testId) => page.getByTestId(testId).locator('[data-testid=more-item]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));

for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [320, 390, 1280]) {
    const tag = `${locale} ${width}px`;

    // ── Home: Store Page shortcut -> More, Store Page card in view ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, '/business/home');
      await page.getByTestId('home-shortcut').first().waitFor({ timeout: 60000 }).catch(() => {});
      const labels = (await page.getByTestId('home-shortcut').allInnerTexts()).map((s) => s.trim());
      ok(JSON.stringify(labels) === JSON.stringify(T.shortcuts), `${tag} Home shortcuts ${labels.join(' | ')}`);
      ok(await page.getByTestId('home-shortcut').nth(1).getAttribute('href') === '/business/more#store-page', `${tag} Store Page shortcut href`);
      ok(await noHScroll(page), `${tag} Home no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/home-${locale}-${width}.png` });
      await page.getByTestId('home-shortcut').nth(1).click();
      await page.waitForURL(/\/business\/more/, { timeout: 60000 }).catch(() => {});
      await waitMore(page); await page.waitForTimeout(900);
      ok(new URL(page.url()).pathname === '/business/more', `${tag} shortcut opens More (${page.url()})`);
      ok(await inViewport(page, '[data-testid=more-store-card]') && await notCovered(page, '[data-testid=more-store-card]'), `${tag} Store Page card in view after the shortcut`);
      ok(errs.length === 0, `${tag} Home no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── More: card, groups, labels, hrefs, touch targets, Manage ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, '/business/more');
      await waitMore(page); await page.waitForTimeout(800);
      const card = page.getByTestId('more-store-card');
      const cardText = await card.innerText();
      ok(cardText.includes(T.title) && cardText.includes(T.subtitle), `${tag} card title + subtitle`);
      ok(await page.getByTestId('more-store-photo').getAttribute('src') === PHOTO, `${tag} card shows the business photo`);
      ok((await page.getByTestId('more-store-view').innerText()).trim() === T.view && (await page.getByTestId('more-store-manage').innerText()).trim() === T.manage, `${tag} View / Manage labels`);
      ok(await page.getByTestId('more-store-view').getAttribute('href') === '/place/loc-1', `${tag} View opens the business's own Store Page`);
      const groups = await page.locator('main h2').allInnerTexts();
      ok(T.groups.every((g) => groups.map((x) => x.trim()).includes(g)), `${tag} group titles ${groups.join(' | ')}`);
      ok(JSON.stringify(await texts(page, 'more-operations')) === JSON.stringify(T.operations), `${tag} operations ${(await texts(page, 'more-operations')).join(' | ')}`);
      ok(JSON.stringify(await texts(page, 'more-management')) === JSON.stringify(T.management), `${tag} management ${(await texts(page, 'more-management')).join(' | ')}`);
      ok(JSON.stringify(await texts(page, 'more-account')) === JSON.stringify(T.account), `${tag} account ${(await texts(page, 'more-account')).join(' | ')}`);
      ok(JSON.stringify(await hrefs(page, 'more-operations')) === JSON.stringify(HREFS.operations), `${tag} operations hrefs`);
      ok(JSON.stringify(await hrefs(page, 'more-management')) === JSON.stringify(HREFS.management), `${tag} management hrefs`);
      ok(JSON.stringify(await hrefs(page, 'more-account')) === JSON.stringify(HREFS.account), `${tag} account hrefs`);
      const all = await page.locator('[data-testid=more-item]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      ok(all.length === BEFORE_HREFS.length && BEFORE_HREFS.every((h) => all.includes(h)), `${tag} all ${BEFORE_HREFS.length} earlier destinations kept, none added (${all.length})`);
      const signOut = page.getByTestId('more-sign-out');
      ok((await signOut.innerText()).trim() === T.signOut, `${tag} sign out last, label`);
      const heights = await page.locator('[data-testid=more-item], [data-testid=more-sign-out], [data-testid=more-store-view], [data-testid=more-store-manage], [data-testid=home-shortcut]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      ok(heights.length >= 18 && heights.every((h) => h >= 44), `${tag} touch targets >= 44px (min ${Math.min(...heights).toFixed(0)})`);
      ok(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=more-sign-out]')).color) !== await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=more-item]')).color), `${tag} sign out in red`);
      ok(await noHScroll(page), `${tag} More no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/more-${locale}-${width}.png`, fullPage: true });
      await page.getByTestId('more-store-manage').click();
      await page.waitForTimeout(1200);
      ok(await inViewport(page, '#zaakbeheer') && await notCovered(page, '#more-management'), `${tag} Manage scrolls to Zaakbeheer (title visible)`);
      await page.screenshot({ path: `${SHOTS}/more-manage-${locale}-${width}.png` });
      ok(errs.length === 0, `${tag} More no page errors ${errs.slice(0, 2).join(' | ')}`);

      // View -> public Store Page of this business, then back to the Business Center.
      await page.getByTestId('more-store-view').click();
      await page.waitForURL(/\/place\/loc-1/, { timeout: 60000 }).catch(() => {});
      await page.getByText('Bistro Noor').first().waitFor({ timeout: 60000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/place/loc-1' && await page.getByText('Bistro Noor').count() > 0, `${tag} View opens /place/loc-1 with the business (${page.url()})`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/store-page-${locale}.png` });
      await page.getByRole('button', { name: locale === 'nl' ? 'Terug' : 'Back', exact: true }).first().click();
      await page.waitForURL(/\/business\/more/, { timeout: 60000 }).catch(() => {});
      await waitMore(page);
      ok(new URL(page.url()).pathname === '/business/more' && await page.getByTestId('more-store-card').count() === 1, `${tag} Store Page back button returns to More (${page.url()})`);
      ok(errs.length === 0, `${tag} View/back no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }

  // ── Every destination opens the same page as before (clicked, then back) ──
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const { ctx, page, errs } = await open({ width, locale });
    for (const href of BEFORE_HREFS) {
      await go(page, '/business/more');
      await waitMore(page); await page.waitForTimeout(400);
      const before = errs.length;
      await page.locator(`[data-testid=more-item][href="${href}"]`).click();
      const path = href.split('#')[0];
      await page.waitForURL((u) => u.pathname === path, { timeout: 90000 }).catch(() => {});
      await page.waitForLoadState('domcontentloaded');
      const broken = await page.getByText(/Application error|This page could not be found/).count();
      ok(new URL(page.url()).pathname === path && broken === 0 && errs.length === before, `${tag} ${href} opens (${new URL(page.url()).pathname}) ${errs.slice(before).join(' | ')}`);
    }
    await ctx.close();
  }

  // ── Delivery off: no Bestellingen (unchanged rule); placeholder photo; location not public; staff has no Team ──
  {
    const tag = `${locale} variants`;
    const { ctx, page, errs } = await open({ width: 390, locale, delivery: false, active: false, photo: null, role: 'staff' });
    await go(page, '/business/more');
    await waitMore(page); await page.waitForTimeout(800);
    ok(JSON.stringify(await texts(page, 'more-operations')) === JSON.stringify(T.operations.slice(1, 3)), `${tag} delivery off: no orders tile; staff: no Klanten tile`);
    ok(await page.getByTestId('more-store-placeholder').count() === 1 && await page.getByTestId('more-store-photo').count() === 0, `${tag} neutral placeholder without a photo`);
    ok(await page.getByTestId('more-store-view').isDisabled() && (await page.getByTestId('more-store-hidden').innerText()).trim() === T.hidden, `${tag} not public: View disabled with a note, no broken link`);
    ok(!(await hrefs(page, 'more-account')).includes('/business/more/team'), `${tag} staff: no Team (owner only, unchanged)`);
    ok(await noHScroll(page), `${tag} no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/more-variants-${locale}.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  // ── Logout ──
  {
    const tag = `${locale} logout`;
    const { ctx, page, errs } = await open({ width: 390, locale });
    await go(page, '/business/more');
    await waitMore(page); await page.waitForTimeout(500);
    await page.getByTestId('more-sign-out').click();
    await page.waitForURL(/sign-in/, { timeout: 60000 }).catch(() => {});
    const token = await page.evaluate((k) => localStorage.getItem(k), AUTH_KEY);
    ok(/sign-in/.test(page.url()) && !token, `${tag} sign out ends the session and opens sign-in (${page.url()})`);
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}

await browser.close();
console.log(`verify-business-center: ${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  FAIL ${f}`).join('\n'));
console.log(`screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
