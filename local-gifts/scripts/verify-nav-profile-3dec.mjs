// Navigation & profile refinement (client brief LocalGifts_Navigation_Profile_FINAL, 3 Dec 2026). API mocked, nothing leaves localhost.
//   1. Hamburger menu, guest + signed in, NL + EN, phone + desktop: the original rows only (no profile / favourites / invitations /
//      sign-out rows), exact labels + order + indicators, every destination, both dropdowns expand (chevron down -> up) and collapse,
//      tip row pale pink with red pin, Business Center outbound arrow, dark mode switch + NL / EN pills (active red, inactive grey).
//   2. Bottom navigation (phone): Home / Ontdek / Geven / Mijn Gifts / Voor jou (Haarlem pilot 10 Dec 2026, was Profiel) with a person icon, red active state per route
//      (Profile on /profile, /favorites, /favorites/wishlist, /invites, /calendar; Give on /invites/new); logged out unchanged.
//      Desktop header pills: Profile active the same way.
//   3. My profile: four groups, rows word for word in order, every row destination (href + a real click), Log out row signs out to Home,
//      no language / dark mode controls on the page, light + dark, NL + EN, phone + desktop, no horizontal scroll.
//   4. Give home: "Uitnodiging maken" card opens /invites/new.
//   5. Language switching from the menu updates the bottom nav + profile at once; dark mode from the menu applies on the profile.
//   APP=http://localhost:3100 node scripts/verify-nav-profile-3dec.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/nav-profile-3dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const L = {
  nl: {
    menu: ['Hoe werkt LocalGifts?', 'Over LocalGifts', 'Tip een lokale favoriet', 'Voor ondernemers', 'Business Center', 'Veelgestelde vragen', 'Hulp & contact'],
    darkMode: 'Donkere modus', lang: 'Taal',
    tabs: ['Home', 'Ontdek', 'Geven', 'Mijn Gifts', 'Voor jou'], tabsOut: ['Home', 'Ontdek', 'Geven', 'Inloggen'],
    groups: ['Account', 'Persoonlijk', 'Ondersteuning', 'Overig'],
    rows: ['Accountgegevens', 'Mijn bestellingen', 'Favorieten', 'Wishlist', 'Mijn uitnodigingen', 'Cadeauagenda', 'Voorkeuren', 'Contactvoorkeuren', 'Hulp & contact', 'Probleem met een Gift', 'Privacy & voorwaarden', 'Uitloggen'],
    invite: 'Uitnodiging maken',
  },
  en: {
    menu: ['How does LocalGifts work?', 'About LocalGifts', 'Suggest a local favourite', 'For businesses', 'Business Center', 'Frequently asked questions', 'Help & contact'],
    darkMode: 'Dark mode', lang: 'Language',
    tabs: ['Home', 'Discover', 'Give', 'My Gifts', 'For you'], tabsOut: ['Home', 'Discover', 'Give', 'Sign in'],
    groups: ['Account', 'Personal', 'Support', 'Other'],
    rows: ['Account details', 'My orders', 'Favourites', 'Wishlist', 'My invitations', 'Gift calendar', 'Preferences', 'Contact preferences', 'Help & contact', 'Problem with a Gift', 'Privacy & terms', 'Log out'],
    invite: 'Create invitation',
  },
};
const MENU_IDS = ['menu-how', 'menu-group-about', 'menu-tip', 'menu-group-business', 'menu-business-center', 'menu-faq', 'menu-help', 'menu-theme-toggle', 'menu-language'];
const MENU_HREFS = {
  'menu-how': '/hoe-localgifts-werkt', 'menu-story': '/ons-verhaal', 'menu-give-experience': '/om-te-geven-en-te-beleven', 'menu-your-way': '/geef-het-op-jouw-manier',
  'menu-tip': '/suggest-a-local-favourite', 'menu-biz-how': '/how-it-works', 'menu-biz-pricing': '/business#campaigns', 'menu-biz-partner': '/sign-up?type=business',
  'menu-business-center': '/business/home', 'menu-faq': '/support', 'menu-help': '/contact',
};
const GONE = ['menu-account', 'menu-profile', 'menu-favorites', 'menu-invites', 'menu-invite-new', 'menu-sign-out'];
const ROWS = [
  ['details', '/profile/details'], ['orders', '/given'], ['favorites', '/favorites'], ['wishlist', '/favorites/wishlist'], ['invites', '/invites'],
  ['calendar', '/calendar'], ['preferences', '/profile/preferences'], ['help', '/contact'], ['gift-problem', '/support?topic=refunds'], ['legal', '/profile/legal'],
];
// route -> active tab key (phone bottom nav + desktop header). /profile/details is a full-screen sub page outside the tab shell
// (no bottom nav, unchanged by the brief), so it is not listed.
const ACTIVE = [
  ['/home', 'home'], ['/discover', 'discover'], ['/give', 'give'], ['/invites/new', 'give'], ['/my-gifts', 'gift'], ['/given', 'gift'],
  ['/voor-jou', 'voorjou'], ['/profile', 'voorjou'], ['/favorites', 'voorjou'], ['/favorites/wishlist', 'voorjou'], ['/invites', 'voorjou'], ['/calendar', 'voorjou'],
];

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const browser = await chromium.launch();
async function open({ width, locale = 'nl', theme = 'light', signedIn = true }) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 } });
  await ctx.addInitScript(({ l, th, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: { label: 'Haarlem', lat: 52.38, lng: 4.64 }, defaultReferencePoint: { label: 'Haarlem', lat: 52.38, lng: 4.64 } }, version: 4 }));
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, th: theme, s: signedIn ? SESSION : null, key: AUTH_KEY });
  let currentLocale = locale;
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : (url.pathname.startsWith('/auth/v1/logout') ? json({}) : route.abort());
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') {
      if (!signedIn) return json({ error: 'x' }, 401);
      if (req.method() === 'PATCH') { try { currentLocale = JSON.parse(req.postData() || '{}').locale || currentLocale; } catch { /* keep */ } }
      return json({ id: USER.id, email: USER.email, name: 'Sophie Jansen', first_name: 'Sophie', locale: currentLocale, onboarding_completed_at: '2026-01-01T00:00:00Z' });
    }
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 120000 });
  await page.waitForTimeout(400);
};
// Chromium reports some theme colours as lab(...): normalise to rgb() before the red check
const toRgb = (page, c) => page.evaluate((c) => { if (!c || c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, c);
const txt = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.replace(/\s+/g, ' ').trim());
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const openMenu = async (page) => {
  await page.getByTestId('nav-menu').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=consumer-menu]')?.dataset.state === 'open');
  await page.waitForTimeout(350);
};
const closeMenu = async (page) => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid=consumer-menu]'), null, { timeout: 5000 }).catch(() => {});
};
const chevronRotated = (page, g) => page.evaluate((id) => {
  const t = getComputedStyle(document.querySelector(`[data-testid=menu-group-${id}] .lg-menu-chevron`)).transform;
  return t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)';
}, g);

// ── 1. Hamburger menu ──────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const signedIn of [false, true]) {
  for (const width of [390, 1280]) {
    for (const locale of ['nl', 'en']) {
      const T = L[locale]; const tag = `menu ${signedIn ? 'signed-in' : 'guest'} ${locale} ${width}px`;
      const { ctx, page, errs } = await open({ width, locale, signedIn });
      await go(page, '/home', 'nav-menu');
      await openMenu(page);
      for (const id of GONE) ok(await page.getByTestId(id).count() === 0, `${tag}: no "${id}" row (profile section removed)`);
      const labels = [];
      for (const id of MENU_IDS.slice(0, 7)) labels.push(await txt(page, id));
      ok(JSON.stringify(labels) === JSON.stringify(T.menu), `${tag}: labels ${labels.join(' | ')}`);
      ok((await txt(page, 'menu-theme-toggle')).startsWith(T.darkMode), `${tag}: "${T.darkMode}" row`);
      ok((await txt(page, 'menu-language')).startsWith(T.lang), `${tag}: "${T.lang}" row`);
      const tops = await page.evaluate((ids) => ids.map((id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top), MENU_IDS);
      ok(tops.every((y, i) => i === 0 || y > tops[i - 1]), `${tag}: rows in the brief's order`);
      // indicators: › on links, ⌄ on groups, ↗ on Business Center, pin + red chevron on the tip row
      const ind = await page.evaluate(() => {
        const svgCls = (id) => [...document.querySelectorAll(`[data-testid=${id}] svg`)].map((s) => s.getAttribute('class') || '');
        const tip = document.querySelector('[data-testid=menu-tip]'); const tipSvgs = tip.querySelectorAll('svg');
        return {
          how: svgCls('menu-how'), faq: svgCls('menu-faq'), help: svgCls('menu-help'), about: svgCls('menu-group-about'), biz: svgCls('menu-group-business'), bc: svgCls('menu-business-center'),
          tipBg: getComputedStyle(tip).backgroundColor, pin: getComputedStyle(tipSvgs[0]).color, chev: getComputedStyle(tipSvgs[1]).color, tipIcons: tipSvgs.length,
          primary: getComputedStyle(document.documentElement).getPropertyValue('--primary'),
        };
      });
      ind.pin = await toRgb(page, ind.pin); ind.chev = await toRgb(page, ind.chev);
      ok(['how', 'faq', 'help'].every((k) => ind[k].length === 1 && ind[k][0].includes('chevron-right')), `${tag}: › on the page links`);
      ok(['about', 'biz'].every((k) => ind[k].length === 1 && ind[k][0].includes('chevron-down')), `${tag}: ⌄ on both dropdowns`);
      ok(ind.bc.length === 1 && ind.bc[0].includes('arrow-up-right'), `${tag}: ↗ on Business Center`);
      ok(ind.tipIcons === 2 && ind.pin === ind.chev && /rgb\((2[0-9]{2}|1[5-9][0-9]), ([0-9]|[1-6][0-9]), ([0-9]|[1-6][0-9])\)/.test(ind.pin), `${tag}: tip row red pin + red chevron (${ind.pin})`);
      ok(ind.tipBg !== 'rgba(0, 0, 0, 0)' && ind.tipBg !== 'rgb(255, 255, 255)', `${tag}: tip row highlighted (${ind.tipBg})`);
      for (const [id, href] of Object.entries(MENU_HREFS)) ok((await page.getByTestId(id).getAttribute('href')) === href, `${tag}: ${id} -> ${href}`);
      // dropdowns: ⌄ -> ⌃ when expanded, back when collapsed; contents visible
      for (const [g, items] of [['about', ['menu-story', 'menu-give-experience', 'menu-your-way']], ['business', ['menu-biz-how', 'menu-biz-pricing', 'menu-biz-partner']]]) {
        ok(await page.getByTestId(`menu-group-${g}`).getAttribute('aria-expanded') === 'false' && !(await chevronRotated(page, g)), `${tag}: ${g} starts collapsed, chevron down`);
        await page.getByTestId(`menu-group-${g}`).click(); await page.waitForTimeout(350);
        ok(await page.getByTestId(`menu-group-${g}`).getAttribute('aria-expanded') === 'true' && await chevronRotated(page, g), `${tag}: ${g} expanded, chevron up`);
        let vis = true; for (const id of items) vis = vis && await page.getByTestId(id).isVisible();
        ok(vis, `${tag}: ${g} submenu items visible`);
        await page.getByTestId(`menu-group-${g}`).click(); await page.waitForTimeout(350);
        ok(await page.getByTestId(`menu-group-${g}`).getAttribute('aria-expanded') === 'false' && !(await chevronRotated(page, g)), `${tag}: ${g} collapsed again, chevron down`);
      }
      // NL / EN pills: active red, inactive grey
      const pills = await page.evaluate((loc) => ['nl', 'en'].map((c) => {
        const b = document.querySelector(`[data-testid=menu-lang-${c}]`); const span = b.querySelector('span');
        return { c, pressed: b.getAttribute('aria-pressed') === 'true', bg: getComputedStyle(span).backgroundColor, active: c === loc };
      }), locale);
      ok(pills.every((p) => p.pressed === p.active), `${tag}: language pill pressed state`);
      for (const pl of pills) pl.bg = await toRgb(page, pl.bg);
      const act = pills.find((p) => p.active); const inact = pills.find((p) => !p.active);
      ok(/rgb\((2[0-9]{2}|1[5-9][0-9]), ([0-9]|[1-6][0-9]), ([0-9]|[1-6][0-9])\)/.test(act.bg) && act.bg !== inact.bg, `${tag}: active pill red (${act.bg}), inactive grey (${inact.bg})`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/menu-${signedIn ? 'in' : 'guest'}-${locale}-${width}.png` });
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// every menu link really navigates (one pass, phone NL, signed in)
{
  const { ctx, page } = await open({ width: 390, locale: 'nl' });
  for (const [id, href] of Object.entries(MENU_HREFS)) {
    await go(page, '/home', 'nav-menu');
    await openMenu(page);
    if (['menu-story', 'menu-give-experience', 'menu-your-way'].includes(id)) { await page.getByTestId('menu-group-about').click(); await page.waitForTimeout(350); }
    if (['menu-biz-how', 'menu-biz-pricing', 'menu-biz-partner'].includes(id)) { await page.getByTestId('menu-group-business').click(); await page.waitForTimeout(350); }
    await page.getByTestId(id).click();
    const want = href.split('#')[0].split('?')[0];
    const reached = await page.waitForURL((u) => u.pathname === want || (want === '/business/home' && u.pathname.startsWith('/business')), { timeout: 60000 }).then(() => true, () => false);
    ok(reached, `menu click ${id} -> ${href} (at ${new URL(page.url()).pathname})`);
  }
  await ctx.close();
}

// ── 2. Bottom navigation + desktop header pills ───────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  const { ctx, page } = await open({ width: 390, locale });
  await go(page, '/home', 'bottom-nav-voorjou');
  const labels = (await page.locator('nav.fixed a, nav.fixed button').allInnerTexts()).map((s) => s.trim());
  ok(JSON.stringify(labels) === JSON.stringify(T.tabs), `bottom nav ${locale}: ${labels.join(' / ')}`);
  ok(await page.getByTestId('bottom-nav-menu').count() === 0, `bottom nav ${locale}: no Menu tab`);
  ok((await page.getByTestId('bottom-nav-voorjou').locator('svg').getAttribute('class')).includes('lucide-user'), `bottom nav ${locale}: Profile uses the person-outline icon`);
  ok(await page.getByTestId('bottom-nav-voorjou').getAttribute('href') === '/voor-jou', `bottom nav ${locale}: Voor jou (Haarlem pilot, replaces Profiel) links to /voor-jou`);
  for (const [path, key] of ACTIVE) {
    await go(page, path, `bottom-nav-${key}`);
    const st = await page.evaluate(() => [...document.querySelectorAll('nav.fixed [data-testid^=bottom-nav-]')].map((a) => ({ key: a.dataset.testid.replace('bottom-nav-', ''), current: a.getAttribute('aria-current') === 'page', bg: getComputedStyle(a.querySelector('span')).backgroundColor })));
    const active = st.filter((s) => s.current).map((s) => s.key);
    const red = await toRgb(page, st.find((s) => s.key === key)?.bg ?? '');
    ok(active.length === 1 && active[0] === key && /rgb\((2[0-9]{2}|1[5-9][0-9]), ([0-9]|[1-6][0-9]), ([0-9]|[1-6][0-9])\)/.test(red), `bottom nav ${locale}: ${path} -> ${key} active in red (${active.join(',')} ${red})`);
  }
  await page.getByTestId('bottom-nav-voorjou').click();
  ok(await page.waitForURL((u) => u.pathname === '/voor-jou', { timeout: 30000 }).then(() => true, () => false), `bottom nav ${locale}: Voor jou tab opens /voor-jou`);
  await page.screenshot({ path: `${SHOTS}/bottom-nav-${locale}.png` });
  await ctx.close();
}
{
  const { ctx, page } = await open({ width: 390, locale: 'nl', signedIn: false });
  await go(page, '/home');
  await page.locator('nav.fixed').waitFor({ timeout: 120000 });
  await page.waitForTimeout(800);
  const labels = (await page.locator('nav.fixed a, nav.fixed button').allInnerTexts()).map((s) => s.trim());
  ok(JSON.stringify(labels) === JSON.stringify(L.nl.tabsOut), `bottom nav logged out unchanged (${labels.join(' / ')})`);
  await go(page, '/profile');
  await page.waitForTimeout(1500);
  ok(await page.getByTestId('profile-row-details').count() === 0, 'signed-out /profile keeps its sign-in state (no rows)');
  await ctx.close();
}
for (const locale of ['nl', 'en']) {
  const { ctx, page } = await open({ width: 1280, locale });
  for (const [path, key] of [['/favorites', 'voorjou'], ['/calendar', 'voorjou'], ['/invites', 'voorjou'], ['/invites/new', 'give'], ['/given', 'gift']]) {
    await go(page, path, 'consumer-header');
    const cur = await page.evaluate(() => [...document.querySelectorAll('header nav[aria-label=Primary] a')].filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.getAttribute('href')));
    const want = { voorjou: '/voor-jou', give: '/give', gift: '/my-gifts' }[key];
    ok(cur.length === 1 && cur[0] === want, `desktop header ${locale}: ${path} -> ${want} active (${cur.join(',')})`);
  }
  await ctx.close();
}

// ── 3. My profile ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const width of [320, 390, 1280]) {
  for (const locale of ['nl', 'en']) {
    for (const theme of ['light', 'dark']) {
      const T = L[locale]; const tag = `profile ${locale} ${width}px ${theme}`;
      const { ctx, page, errs } = await open({ width, locale, theme });
      await go(page, '/profile', 'profile-row-sign-out');
      const groups = await page.locator('main section h2').allInnerTexts();
      ok(JSON.stringify(groups.map((g) => g.trim().toLowerCase())) === JSON.stringify(T.groups.map((g) => g.toLowerCase())), `${tag}: groups ${groups.join(' / ')}`);
      const rows = await page.locator('main section li').allInnerTexts();
      ok(JSON.stringify(rows.map((r) => r.trim())) === JSON.stringify(T.rows), `${tag}: rows ${rows.join(' | ')}`);
      const chevrons = await page.locator('main section li').evaluateAll((lis) => lis.every((li) => li.querySelector('svg.lucide-chevron-right')));
      ok(chevrons, `${tag}: every row has a right chevron`);
      for (const [key, href] of ROWS) ok(await page.getByTestId(`profile-row-${key}`).getAttribute('href') === href, `${tag}: ${key} -> ${href}`);
      // language + dark mode live only in the hamburger menu
      const dup = await page.evaluate(() => ({
        theme: [...document.querySelectorAll('main [data-testid=menu-theme-toggle], main [role=switch]')].length,
        lang: [...document.querySelectorAll('main button, main a')].filter((e) => /^(Taal|Language)\b/.test(e.innerText.trim())).length,
      }));
      ok(dup.theme === 0 && dup.lang === 0, `${tag}: no language / dark mode control on the profile (${JSON.stringify(dup)})`);
      // the version is rendered once per layout (phone / desktop); the hidden copy comes first on phones
      ok(await page.getByText(locale === 'nl' ? 'Versie 1.0.0' : 'Version 1.0.0').evaluateAll((els) => els.some((e) => e.getClientRects().length > 0)), `${tag}: version shown`);
      ok(await page.evaluate(() => document.documentElement.classList.contains('dark')) === (theme === 'dark'), `${tag}: theme applied`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/profile-${locale}-${width}-${theme}.png`, fullPage: true });
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}
// every row really navigates; Log out signs out and lands on Home
{
  const { ctx, page } = await open({ width: 390, locale: 'nl' });
  for (const [key, href] of ROWS) {
    await go(page, '/profile', `profile-row-${key}`);
    await page.getByTestId(`profile-row-${key}`).click();
    const [path, query] = href.split('?');
    const reached = await page.waitForURL((u) => u.pathname === path && (!query || u.search.includes(query)), { timeout: 60000 }).then(() => true, () => false);
    ok(reached, `profile row ${key} navigates to ${href} (at ${new URL(page.url()).pathname}${new URL(page.url()).search})`);
  }
  await go(page, '/profile', 'profile-row-sign-out');
  await page.getByTestId('profile-row-sign-out').click();
  ok(await page.waitForURL((u) => u.pathname === '/home', { timeout: 30000 }).then(() => true, () => false), 'Log out lands on Home');
  await page.waitForTimeout(800);
  ok(await page.evaluate((k) => !localStorage.getItem(k), AUTH_KEY), 'Log out clears the session');
  ok(await page.getByTestId('bottom-nav-voorjou').count() === 0, 'after Log out the bottom nav shows the guest tabs');
  await ctx.close();
}

// ── 4. Give home: Create invitation ────────────────────────────────────────────────────────────────────────────────────────────
for (const width of [390, 1280]) {
  for (const locale of ['nl', 'en']) {
    for (const theme of ['light', 'dark']) {
      const T = L[locale]; const tag = `give ${locale} ${width}px ${theme}`;
      const { ctx, page, errs } = await open({ width, locale, theme });
      await go(page, '/give', 'give-invite-widget');
      ok((await txt(page, 'give-invite-widget')).startsWith(T.invite), `${tag}: "${T.invite}" card`);
      ok(await page.getByTestId('give-invite-widget').getAttribute('href') === '/invites/new', `${tag}: card -> /invites/new`);
      const [cal, inv] = await Promise.all([page.getByTestId('give-calendar-widget').boundingBox(), page.getByTestId('give-invite-widget').boundingBox()]);
      ok(cal && inv && inv.y >= cal.y + cal.height - 1 && Math.abs(inv.x - cal.x) < 1 && Math.abs(inv.width - cal.width) < 1 && inv.height >= 44, `${tag}: card directly under the calendar card, same width`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/give-${locale}-${width}-${theme}.png`, fullPage: true });
      if (width === 390 && theme === 'light') {
        await page.getByTestId('give-invite-widget').click();
        ok(await page.waitForURL((u) => u.pathname === '/invites/new', { timeout: 60000 }).then(() => true, () => false), `${tag}: tapping opens /invites/new`);
      }
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 5. Language switching + dark mode from the menu ───────────────────────────────────────────────────────────────────────────
for (const width of [390, 1280]) {
  const tag = `switch ${width}px`;
  const { ctx, page, errs } = await open({ width, locale: 'nl' });
  await go(page, '/profile', 'profile-row-details');
  ok((await txt(page, 'profile-row-calendar')) === 'Cadeauagenda', `${tag}: starts in Dutch`);
  await openMenu(page);
  await page.getByTestId('menu-lang-en').click();
  await page.waitForTimeout(600);
  ok(await page.getByTestId('consumer-menu').isVisible() && (await txt(page, 'menu-how')) === L.en.menu[0], `${tag}: menu switches to English and stays open`);
  ok(await page.getByTestId('menu-lang-en').getAttribute('aria-pressed') === 'true', `${tag}: EN pill active`);
  await page.getByTestId('menu-theme-toggle').click();
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.documentElement.classList.contains('dark')) && await page.getByTestId('menu-theme-toggle').getAttribute('aria-checked') === 'true', `${tag}: dark mode on from the menu`);
  await closeMenu(page);
  ok((await txt(page, 'profile-row-calendar')) === 'Gift calendar' && (await txt(page, 'profile-row-sign-out')) === 'Log out', `${tag}: profile rows now English`);
  if (width < 1024) ok((await page.locator('nav.fixed a').allInnerTexts()).map((s) => s.trim()).join('/') === L.en.tabs.join('/'), `${tag}: bottom nav now English`);
  else ok((await page.locator('header nav[aria-label=Primary] a').allInnerTexts()).map((s) => s.trim()).join('/') === L.en.tabs.join('/'), `${tag}: desktop header tabs now English`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('profile-row-calendar').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  ok((await txt(page, 'profile-row-calendar')) === 'Gift calendar' && await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: English + dark kept after reload`);
  await page.screenshot({ path: `${SHOTS}/switch-${width}.png`, fullPage: true });
  await openMenu(page);
  await page.getByTestId('menu-lang-nl').click(); await page.waitForTimeout(500);
  await page.getByTestId('menu-theme-toggle').click(); await page.waitForTimeout(300);
  await closeMenu(page);
  ok((await txt(page, 'profile-row-calendar')) === 'Cadeauagenda' && !(await page.evaluate(() => document.documentElement.classList.contains('dark'))), `${tag}: back to Dutch + light`);
  ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(`\nverify-nav-profile-3dec: ${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  FAIL ${f}`).join('\n'));
process.exit(fail ? 1 : 0);
