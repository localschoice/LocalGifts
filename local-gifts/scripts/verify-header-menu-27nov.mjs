// Header, navigation & logos (client brief LocalGifts_Header_Navigation_and_Logos_FINAL, 27 Nov 2026). API mocked, nothing leaves localhost.
//   - consumer header at 320 / 375 / 390 / 1280: logo visible width (30% of the phone width, 117 px at 390; 30 Nov: 26% below 340 px and
//     28% below 390 px so the location pill fits), logo | location pill | calendar | menu (30 Nov "Header refinement"), 44 x 44 targets,
//     no overlap, no horizontal scroll, header height kept, no NL | EN switch in the header
//   - location labels: none / city / region / several ("Zandvoort +2", then "Haarlem +1" after removing Zandvoort) / nationwide / long name
//   - menu panel NL + EN: both groups collapsed, independent expand, featured tip row above For businesses (pale pink, red pin, chevron),
//     Business Center outbound arrow, exact labels and destinations, slide timing, reduced motion, focus in / trap / return, scroll lock,
//     every close method (X, backdrop, Escape, Back, destination), rapid taps navigate once, language switch inside the open panel
//   - Light/Dark switch (30 Nov: a row in the menu panel): switches, persists across pages and reload, no flash, business routes stay light
//   - logos: sign-in 168 px, full-screen loading 240 px (320 and 390), Business header 125 px at 390
//   APP=http://localhost:3100 node scripts/verify-header-menu-27nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/header-menu-27nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

const L = {
  nl: {
    how: 'Hoe werkt LocalGifts?', about: 'Over LocalGifts', story: 'Het concept', giveExp: 'Voor ieder moment', yourWay: 'Maak iemands dag',
    tip: 'Tip een lokale favoriet', business: 'Voor ondernemers', bizHow: 'Hoe het werkt voor ondernemers', bizPricing: 'Campagnes & voordelen', bizPartner: 'Word partner',
    bc: 'Business Center', faq: 'Veelgestelde vragen', help: 'Hulp & contact', lang: 'Taal', darkMode: 'Donkere modus', terms: 'Voorwaarden', privacy: 'Privacy', cookies: 'Cookies',
    none: 'Locatie', region: 'Regio Haarlem', nation: 'Heel Nederland',
  },
  en: {
    how: 'How does LocalGifts work?', about: 'About LocalGifts', story: 'The concept', giveExp: 'For every moment', yourWay: 'Make someone’s day',
    tip: 'Suggest a local favourite', business: 'For businesses', bizHow: 'How it works for businesses', bizPricing: 'Campaigns & benefits', bizPartner: 'Become a partner',
    bc: 'Business Center', faq: 'Frequently asked questions', help: 'Help & contact', lang: 'Language', darkMode: 'Dark mode', terms: 'Terms & Conditions', privacy: 'Privacy', cookies: 'Cookies',
    none: 'Location', region: 'Haarlem Area', nation: 'Netherlands',
  },
};
const HREFS = {
  'menu-how': '/hoe-localgifts-werkt', 'menu-story': '/ons-verhaal', 'menu-give-experience': '/om-te-geven-en-te-beleven', 'menu-your-way': '/geef-het-op-jouw-manier',
  'menu-tip': '/suggest-a-local-favourite', 'menu-biz-how': '/how-it-works', 'menu-biz-pricing': '/business#campaigns', 'menu-biz-partner': '/sign-up?type=business',
  'menu-business-center': '/business/home', 'menu-faq': '/support', 'menu-help': '/contact', 'menu-terms': '/profile/terms', 'menu-privacy': '/profile/privacy-policy', 'menu-cookies': '/profile/cookies',
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const browser = await chromium.launch();
async function open({ width, locale = 'nl', point = { label: 'Haarlem', lat: 52.38, lng: 4.64 }, theme, signedIn = false, businessDelayMs = 0, reducedMotion = 'no-preference', height = 800 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion });
  await ctx.addInitScript(({ l, p, th, s }) => {
    if (sessionStorage.getItem('__seeded')) return; // seed once: later reloads keep what the page itself saved
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (th) localStorage.setItem('lg-theme', th); else localStorage.removeItem('lg-theme');
    if (p !== undefined) sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: p, defaultReferencePoint: p ?? { label: 'Haarlem', lat: 52.38, lng: 4.64 } }, version: 4 }));
    if (s) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, p: point, th: theme, s: signedIn ? SESSION : null });
  await ctx.addInitScript(() => {
    // what <html> looked like at the very first frame (theme applied before paint = no flash)
    requestAnimationFrame(() => { window.__darkAtFirstFrame = document.documentElement.classList.contains('dark'); });
    document.addEventListener('DOMContentLoaded', () => { window.__darkAtDcl = document.documentElement.classList.contains('dark'); });
  });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') {
      if (businessDelayMs) await new Promise((r) => setTimeout(r, businessDelayMs));
      return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    }
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const box = (page, sel) => page.locator(sel).first().boundingBox();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function gotoHome(page, path = '/home') {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('consumer-header').waitFor({ timeout: 120000 });
  await page.waitForTimeout(400);
}
const label = (page) => page.evaluate(() => {
  const a = document.querySelector('[data-testid=nav-location-pill]');
  return { name: a.querySelector('[data-testid=nav-location-label]')?.textContent, extra: a.querySelector('[data-testid=nav-location-extra]')?.textContent ?? '', aria: a.getAttribute('aria-label') };
});

// ── 1. Header layout per width ──────────────────────────────────────────────────────────────────────────────────────────────────
for (const width of [320, 375, 390, 1280]) {
  for (const locale of ['nl', 'en']) {
    const tag = `${locale} ${width}px`;
    // the brief's tightest case: "Zandvoort +2" at 320 px
    const { ctx, page, errs } = await open({ width, locale, point: { label: 'Zandvoort', places: ['Zandvoort', 'Haarlem', 'Bloemendaal'], lat: 52.37, lng: 4.53 } });
    await gotoHome(page);
    const logo = await box(page, '[data-testid=nav-logo-art]');
    const expected = width >= 1024 ? 140 : width < 340 ? width * 0.26 : width < 390 ? width * 0.28 : Math.min(width * 0.3, 117);
    ok(logo && near(logo.width, expected), `${tag} logo visible width ${logo?.width} (want ${expected})`);
    if (width === 390) ok(logo && near(logo.width, 117), `${tag} logo 117 px at 390`);
    const header = await box(page, '[data-testid=consumer-header]');
    ok(header && near(header.height, width >= 1024 ? 64 : 56, 1), `${tag} header height kept (${header?.height})`);
    const ids = ['nav-location-pill', 'nav-calendar', 'nav-menu'];
    const boxes = [];
    for (const id of ids) {
      const b = await box(page, `[data-testid=${id}]`);
      ok(b && b.width >= 43.5 && b.height >= 43.5, `${tag} ${id} target >= 44x44 (${b?.width}x${b?.height})`);
      ok(b && b.x >= 0 && b.x + b.width <= width + 0.5, `${tag} ${id} inside the viewport`);
      boxes.push(b);
    }
    const order = [logo, ...boxes].map((b) => b?.x ?? 0);
    ok(order.every((x, i) => i === 0 || x > order[i - 1]), `${tag} order logo, location, calendar, menu`);
    ok(await page.locator('[data-testid=consumer-header] [data-testid=nav-theme-toggle], [data-testid=consumer-header] [data-testid=menu-theme-toggle]').count() === 0, `${tag} no Light/Dark toggle in the header`);
    const overlaps = [logo, ...boxes].some((a, i, arr) => arr.some((b, j) => j > i && a && b && a.x + a.width > b.x + 0.5 && b.x + b.width > a.x + 0.5));
    ok(!overlaps, `${tag} no control overlaps another`);
    ok(await page.locator('[data-testid=consumer-header] [data-testid^=lang-toggle]').count() === 0, `${tag} no NL|EN switch in the header`);
    const lbl = await label(page);
    ok(lbl.name?.startsWith('Zandvo') && lbl.extra === '+2', `${tag} "Zandvoort +2" label (${lbl.name} ${lbl.extra})`);
    ok(lbl.aria.includes('Zandvoort, Haarlem, Bloemendaal'), `${tag} full location list in aria-label (${lbl.aria})`);
    // 1 Dec 2026 (brief #3): no pill - red pin centred above the label, dropdown chevron right of it
    const pill = await page.evaluate(() => { const a = document.querySelector('[data-testid=nav-location-pill]'); const [pin, chev] = [...a.querySelectorAll('svg')].map((s) => s.getBoundingClientRect()); const t = a.querySelector('[data-testid=nav-location-label]').getBoundingClientRect(); const cs = getComputedStyle(a.querySelector('[data-testid=nav-location-chip]')); return { stack: pin.bottom <= t.top + 2 && chev && t.right <= chev.left + 1, bg: cs.backgroundColor, svgs: a.querySelectorAll('svg').length }; });
    ok(pill.stack && pill.svgs === 2, `${tag} pin above the label, chevron right of it`);
    ok(/rgba\(0, 0, 0, 0\)|transparent/.test(pill.bg), `${tag} no grey pill (${pill.bg})`);
    ok(await noHScroll(page), `${tag} no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/header-${locale}-${width}.png`, clip: { x: 0, y: 0, width, height: 72 } });
    ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}

// ── 2. Location labels ──────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  const cases = [
    ['empty', null, T.none, ''],
    ['city', { label: 'Drilsmaplein 14B, 2032 VT Haarlem', lat: 52.38, lng: 4.64 }, 'Haarlem', ''],
    ['region', { region: 'Haarlem', lat: 52.38, lng: 4.64 }, T.region, ''],
    ['multiple', { places: ['Zandvoort', 'Haarlem', 'Bloemendaal'], lat: 52.37, lng: 4.53 }, 'Zandvoort', '+2'],
    ['first removed', { places: ['Haarlem', 'Bloemendaal'], lat: 52.37, lng: 4.53 }, 'Haarlem', '+1'],
    ['single left', { places: ['Bloemendaal'], lat: 52.37, lng: 4.53 }, 'Bloemendaal', ''],
    ['nationwide', { nationwide: true, lat: 52.1, lng: 5.1 }, T.nation, ''],
  ];
  for (const [name, point, want, extra] of cases) {
    const { ctx, page } = await open({ width: 390, locale, point });
    if (point === null) await page.route('**/api/lg/reference-location', (r) => r.fulfill({ status: 500, body: '{}' }));
    await gotoHome(page);
    const lbl = await label(page);
    ok(lbl.name === want && lbl.extra === extra, `${locale} location ${name}: "${lbl.name} ${lbl.extra}" (want "${want} ${extra}")`);
    await ctx.close();
  }
  // long name: ellipsis on screen, full name accessible
  const { ctx, page } = await open({ width: 320, locale, point: { places: ['Sint-Michielsgestel-aan-de-Dommel', 'Haarlem'], lat: 52.37, lng: 4.53 } });
  await gotoHome(page);
  const long = await page.evaluate(() => { const el = document.querySelector('[data-testid=nav-location-label]'); const cs = getComputedStyle(el); return { trunc: el.scrollWidth > el.clientWidth && cs.textOverflow === 'ellipsis', aria: el.closest('a').getAttribute('aria-label'), extraVisible: !!document.querySelector('[data-testid=nav-location-extra]')?.offsetWidth }; });
  ok(long.trunc && long.aria.includes('Sint-Michielsgestel-aan-de-Dommel') && long.extraVisible, `${locale} long name truncated with ellipsis, "+1" kept, full name in aria-label`);
  await ctx.close();
}

// ── 3. Menu panel ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function openMenu(page) {
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('consumer-menu').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid=consumer-menu]')?.dataset.state === 'open');
  await page.waitForTimeout(350);
}
const menuGone = (page) => page.waitForFunction(() => !document.querySelector('[data-testid=consumer-menu]'), null, { timeout: 5000 }).then(() => true).catch(() => false);

for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [320, 390, 1280]) {
    const tag = `${locale} ${width}px menu`;
    const { ctx, page, errs } = await open({ width, locale, height: width === 320 ? 560 : 800 });
    await gotoHome(page);
    // timing: measured on the element styles
    await page.getByTestId('nav-menu').click();
    await page.getByTestId('consumer-menu').waitFor();
    const timing = await page.evaluate(() => {
      const p = getComputedStyle(document.querySelector('[data-testid=consumer-menu]'));
      const b = getComputedStyle(document.querySelector('[data-testid=menu-backdrop]'));
      return { panel: parseFloat(p.transitionDuration) * 1000, backdrop: parseFloat(b.transitionDuration) * 1000, prop: p.transitionProperty, easing: p.transitionTimingFunction };
    });
    ok(timing.panel >= 220 && timing.panel <= 280 && timing.prop.includes('transform'), `${tag} panel slides in 220-280 ms (${timing.panel} ${timing.prop})`);
    ok(timing.backdrop < timing.panel, `${tag} backdrop fades faster (${timing.backdrop} < ${timing.panel})`);
    await page.waitForFunction(() => document.querySelector('[data-testid=consumer-menu]')?.dataset.state === 'open');
    await page.waitForTimeout(350);
    const panel = await box(page, '[data-testid=consumer-menu]');
    ok(panel && near(panel.x + panel.width, width, 1), `${tag} panel sits at the right edge`);
    // focus inside, background locked
    ok(await page.evaluate(() => document.querySelector('[data-testid=consumer-menu]').contains(document.activeElement)), `${tag} focus moved into the panel`);
    const lock = await page.evaluate(() => ({ html: getComputedStyle(document.documentElement).overflow, main: [...document.querySelectorAll('main')].every((m) => getComputedStyle(m).overflowY === 'hidden') }));
    ok(lock.html === 'hidden' && lock.main, `${tag} background scroll locked (${JSON.stringify(lock)})`);
    // groups collapsed
    for (const g of ['about', 'business']) {
      ok(await page.getByTestId(`menu-group-${g}`).getAttribute('aria-expanded') === 'false', `${tag} ${g} group starts collapsed`);
      ok(await page.evaluate((id) => document.querySelector(`[data-testid=menu-group-${id}-items]`).hasAttribute('inert') && document.querySelector(`[data-testid=menu-group-${id}-items]`).getBoundingClientRect().height < 1, g), `${tag} ${g} items hidden + not focusable`);
    }
    await page.screenshot({ path: `${SHOTS}/menu-${locale}-${width}-default.png` });
    // order + labels (default view)
    const txt = (id) => page.getByTestId(id).innerText().then((s) => s.replace(/\s+/g, ' ').trim());
    ok(await txt('menu-how') === T.how, `${tag} "${T.how}"`);
    ok(await txt('menu-group-about') === T.about, `${tag} "${T.about}"`);
    ok(await txt('menu-tip') === T.tip, `${tag} "${T.tip}"`);
    ok(await txt('menu-group-business') === T.business, `${tag} "${T.business}"`);
    ok(await txt('menu-business-center') === T.bc, `${tag} "${T.bc}"`);
    ok(await txt('menu-faq') === T.faq, `${tag} "${T.faq}"`);
    ok(await txt('menu-help') === T.help, `${tag} "${T.help}"`);
    ok((await txt('menu-language')).startsWith(T.lang), `${tag} "${T.lang}" row`);
    ok((await txt('menu-theme-toggle')).startsWith(T.darkMode), `${tag} "${T.darkMode}" row (30 Nov: Light/Dark in the menu)`);
    ok(await txt('menu-legal') === `${T.terms} · ${T.privacy} · ${T.cookies}`, `${tag} legal row "${await txt('menu-legal')}"`);
    const order = await page.evaluate(() => ['menu-how', 'menu-group-about', 'menu-tip', 'menu-group-business', 'menu-business-center', 'menu-faq', 'menu-help', 'menu-theme-toggle', 'menu-language', 'menu-legal'].map((id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top));
    ok(order.every((y, i) => i === 0 || y > order[i - 1]), `${tag} rows in the brief's order`);
    const tip = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=menu-tip]'); const cs = getComputedStyle(el); const svgs = el.querySelectorAll('svg');
      const next = el.nextElementSibling?.querySelector('[data-testid=menu-group-business]');
      return { radius: parseFloat(cs.borderRadius), bg: cs.backgroundColor, pin: getComputedStyle(svgs[0]).color, icons: svgs.length, aboveBusiness: !!next };
    });
    ok(tip.radius >= 8 && tip.icons === 2 && tip.aboveBusiness, `${tag} tip row: rounded, pin + chevron, directly above For businesses (${JSON.stringify(tip)})`);
    ok(await page.getByTestId('menu-business-center-arrow').isVisible(), `${tag} Business Center outbound arrow`);
    // hrefs
    for (const [id, href] of Object.entries(HREFS)) ok((await page.getByTestId(id).getAttribute('href')) === href, `${tag} ${id} -> ${href}`);
    // expand independently
    await page.getByTestId('menu-group-about').click(); await page.waitForTimeout(300);
    ok(await page.getByTestId('menu-group-about').getAttribute('aria-expanded') === 'true' && await page.getByTestId('menu-group-business').getAttribute('aria-expanded') === 'false', `${tag} About opens alone`);
    await page.getByTestId('menu-group-business').click(); await page.waitForTimeout(300);
    ok(await page.getByTestId('menu-group-about').getAttribute('aria-expanded') === 'true' && await page.getByTestId('menu-group-business').getAttribute('aria-expanded') === 'true', `${tag} both groups open together`);
    for (const [id, want] of [['menu-story', T.story], ['menu-give-experience', T.giveExp], ['menu-your-way', T.yourWay], ['menu-biz-how', T.bizHow], ['menu-biz-pricing', T.bizPricing], ['menu-biz-partner', T.bizPartner]]) {
      ok(await page.getByTestId(id).isVisible() && await txt(id) === want, `${tag} "${want}" visible when expanded`);
    }
    const chevron = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=menu-group-about] .lg-menu-chevron')).transform);
    ok(chevron && chevron !== 'none', `${tag} chevron rotated when open`);
    // the tip sits directly above For businesses also when About is expanded
    const tipY = await box(page, '[data-testid=menu-tip]'); const bizY = await box(page, '[data-testid=menu-group-business]'); const yourWayY = await box(page, '[data-testid=menu-your-way]');
    ok(tipY.y > yourWayY.y && tipY.y < bizY.y, `${tag} tip between About items and For businesses`);
    // long menu: the body scrolls, the panel header stays
    const scroll = await page.evaluate(() => { const b = document.querySelector('[data-testid=menu-body]'); const before = document.querySelector('[data-testid=menu-close]').getBoundingClientRect().top; b.scrollTop = 9999; const after = document.querySelector('[data-testid=menu-close]').getBoundingClientRect().top; return { scrolls: b.scrollHeight <= b.clientHeight || b.scrollTop > 0, headerStable: before === after }; });
    ok(scroll.scrolls && scroll.headerStable, `${tag} panel body scrolls, header stays (${JSON.stringify(scroll)})`);
    await page.screenshot({ path: `${SHOTS}/menu-${locale}-${width}-expanded.png` });
    // focus trap: Tab many times never leaves the panel
    let trapped = true;
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
      if (!(await page.evaluate(() => document.querySelector('[data-testid=consumer-menu]').contains(document.activeElement)))) { trapped = false; break; }
    }
    ok(trapped, `${tag} focus stays inside the open panel`);
    // targets in the panel
    const small = await page.evaluate(() => [...document.querySelectorAll('[data-testid=consumer-menu] a, [data-testid=consumer-menu] button')].filter((el) => el.offsetParent && !el.closest('[inert]')).filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.dataset.testid || el.textContent));
    ok(small.length === 0, `${tag} every panel control at least 44 px high (${small.join(', ')})`);
    // close: Escape -> focus back on the menu button, scroll unlocked
    await page.keyboard.press('Escape');
    ok(await menuGone(page), `${tag} Escape closes`);
    ok(await page.evaluate(() => document.activeElement?.dataset.testid === 'nav-menu'), `${tag} focus returns to the menu button`);
    ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden'), `${tag} scroll unlocked after closing`);
    // reopen: groups collapsed again
    await openMenu(page);
    ok(await page.getByTestId('menu-group-about').getAttribute('aria-expanded') === 'false', `${tag} groups collapsed again on reopen`);
    // close: X
    await page.getByTestId('menu-close').click();
    ok(await menuGone(page), `${tag} X closes`);
    ok(page.url().endsWith('/home'), `${tag} X keeps the page`);
    // close: backdrop
    await openMenu(page);
    await page.mouse.click(5, 300);
    ok(await menuGone(page), `${tag} backdrop tap closes`);
    // close: Back
    await openMenu(page);
    await page.goBack();
    ok(await menuGone(page), `${tag} Back closes the panel`);
    ok(page.url().endsWith('/home'), `${tag} Back stays on the page (${page.url()})`);
    // language: switch inside the open panel, panel stays open, label changes at once
    await openMenu(page);
    const other = locale === 'nl' ? 'en' : 'nl';
    await page.getByTestId(`menu-lang-${other}`).click();
    await page.waitForFunction((t) => document.querySelector('[data-testid=menu-how]')?.innerText.trim() === t, L[other].how, { timeout: 10000 }).catch(() => {});
    ok(await txt('menu-how') === L[other].how && await page.getByTestId('consumer-menu').isVisible(), `${tag} language switch applies inside the open menu`);
    ok(await page.getByTestId(`menu-lang-${other}`).getAttribute('aria-pressed') === 'true', `${tag} ${other} pressed`);
    ok(await page.evaluate(() => document.documentElement.lang) === other, `${tag} <html lang> follows`);
    await page.getByTestId(`menu-lang-${locale}`).click();
    await page.waitForTimeout(300);
    // destination: rapid taps navigate once; Back returns to the page the menu was opened on
    await page.getByTestId('menu-faq').click({ clickCount: 3, delay: 20 });
    await page.waitForURL('**/support', { timeout: 30000 });
    ok(await menuGone(page), `${tag} destination tap closes the panel`);
    ok(await page.evaluate(() => !document.querySelector('[data-testid=menu-backdrop]')), `${tag} backdrop cleared`);
    await page.goBack();
    await page.waitForURL('**/home', { timeout: 30000 }).catch(() => {});
    ok(page.url().endsWith('/home'), `${tag} rapid taps = one navigation; Back returns to Home (${page.url()})`);
    ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}

// every destination route opens (the page answers, no 404)
for (const href of new Set(Object.values(HREFS).map((h) => h.split('#')[0]))) {
  const res = await fetch(`${APP}${href}`, { redirect: 'manual' });
  ok(res.status < 400, `route ${href} answers ${res.status}`);
}

// reduced motion: no slide
{
  const { ctx, page } = await open({ width: 390, reducedMotion: 'reduce' });
  await gotoHome(page);
  await page.getByTestId('nav-menu').click(); await page.getByTestId('consumer-menu').waitFor();
  const d = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=consumer-menu]')).transitionDuration);
  ok(parseFloat(d) === 0, `reduced motion: panel without slide (${d})`);
  await ctx.close();
}

// ── 4. Light / Dark ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs } = await open({ width: 390, locale });
  await gotoHome(page);
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  ok(!(await isDark()), `${locale} theme defaults to light`);
  await openMenu(page);
  const t = page.getByTestId('menu-theme-toggle');
  ok(await t.getAttribute('aria-checked') === 'false', `${locale} switch off in light`);
  await t.click(); await page.waitForTimeout(400);
  ok(await isDark(), `${locale} toggle switches to dark`);
  ok(await page.evaluate(() => localStorage.getItem('lg-theme')) === 'dark', `${locale} choice saved`);
  ok(await t.getAttribute('aria-checked') === 'true', `${locale} switch on in dark`);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg !== 'rgb(255, 255, 255)', `${locale} dark page background (${bg})`);
  ok(await page.getByTestId('consumer-menu').isVisible() && await t.isVisible(), `${locale} menu stays open, switch visible in dark`);
  await page.keyboard.press('Escape'); await menuGone(page);
  await page.screenshot({ path: `${SHOTS}/theme-dark-home-${locale}.png` });
  // logo art follows the theme
  const art = await page.evaluate(() => { const s = document.querySelector('[data-testid=nav-logo-art]'); return [...s.querySelectorAll('img')].filter((i) => i.offsetWidth > 0).map((i) => i.getAttribute('src')); });
  ok(art.length === 1 && art[0].includes('trim-dark'), `${locale} dark logo artwork shown (${art})`);
  // other page + reload: still dark, already at the first frame
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('consumer-header').waitFor();
  ok(await isDark(), `${locale} dark persists on another page`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('consumer-header').waitFor();
  ok(await page.evaluate(() => window.__darkAtDcl === true && window.__darkAtFirstFrame === true), `${locale} dark applied before the first paint (no flash)`);
  // business + website pages stay light
  await page.goto(`${APP}/business`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  ok(!(await isDark()) && await page.evaluate(() => window.__darkAtFirstFrame === false), `${locale} /business stays light`);
  await page.goto(`${APP}/how-it-works`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  ok(!(await isDark()), `${locale} website page stays light`);
  // back to the consumer app: dark again, then switch back to light and reload
  await gotoHome(page);
  ok(await isDark(), `${locale} back in the consumer app = dark`);
  await openMenu(page);
  await page.getByTestId('menu-theme-toggle').click(); await page.waitForTimeout(400);
  ok(!(await isDark()), `${locale} toggle back to light`);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.getByTestId('consumer-header').waitFor();
  ok(!(await isDark()) && await page.evaluate(() => window.__darkAtFirstFrame === false), `${locale} light persists after reload, no dark flash`);
  ok(errs.length === 0, `${locale} theme no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
// toggle at 320 in dark too
{
  const { ctx, page } = await open({ width: 320, theme: 'dark' });
  await gotoHome(page);
  ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), '320 dark from saved choice');
  await page.screenshot({ path: `${SHOTS}/header-dark-320.png`, clip: { x: 0, y: 0, width: 320, height: 72 } });
  await openMenu(page);
  const b = await box(page, '[data-testid=menu-theme-toggle]');
  ok(b && b.height >= 43.5 && b.x + b.width <= 320, '320 dark: menu Light/Dark row visible, 44 px high');
  await page.getByTestId('menu-group-about').click(); await page.getByTestId('menu-group-business').click(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/menu-dark-320-expanded.png` });
  await ctx.close();
}

// ── 5. Logos ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const width of [320, 390, 1280]) {
  const { ctx, page } = await open({ width });
  await page.goto(`${APP}/sign-in`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('signin-logo').waitFor({ timeout: 60000 });
  const b = await box(page, '[data-testid=signin-logo]');
  const h1 = await box(page, 'h1');
  ok(b && near(b.width, 168), `sign-in ${width}px logo 168 px (${b?.width})`);
  ok(b && h1 && b.y + b.height <= h1.y && near(b.x + b.width / 2, h1.x + h1.width / 2, 4), `sign-in ${width}px logo centred above the heading`);
  await page.screenshot({ path: `${SHOTS}/signin-${width}.png` });
  await ctx.close();
}
for (const width of [320, 390]) {
  // full-screen loading: a signed-in customer opening the shell waits for the account check (delayed here)
  const { ctx, page } = await open({ width, signedIn: true, businessDelayMs: 6000 });
  await page.goto(`${APP}/home`, { waitUntil: 'domcontentloaded' });
  const ld = page.getByTestId('loading-logo').first();
  await ld.waitFor({ timeout: 60000 });
  const b = await ld.boundingBox();
  ok(b && near(b.width, Math.min(240, width - 48)), `loading ${width}px slogan logo 240 px (${b?.width})`);
  ok(b && near(b.x + b.width / 2, width / 2, 1.5), `loading ${width}px logo centred`);
  await page.screenshot({ path: `${SHOTS}/loading-${width}.png` });
  await page.getByTestId('consumer-header').waitFor({ timeout: 60000 });
  // the loader crossfades out over 0.25 s on top of the already mounted page (BusinessAccountGuard), so allow that fade
  ok(await page.getByTestId('loading-logo').first().waitFor({ state: 'detached', timeout: 1500 }).then(() => true, () => false), `loading ${width}px content shown as soon as ready`);
  await ctx.close();
}
// Business header logo: the real Business Home header with a mocked live business session
for (const width of [320, 390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  await ctx.addInitScript((sess) => { localStorage.setItem('lg_locale', 'nl'); localStorage.setItem('lg_business_locale', 'nl'); localStorage.setItem('lg-theme', 'dark'); localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(sess)); }, SESSION);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/business/me') return json({ role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } });
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Soulfood Originals', city: 'Haarlem', active: true }]);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage();
  await page.goto(`${APP}/business/home`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const img = page.locator('[data-testid=business-logo-link] img[data-logo=business]').first();
  await img.waitFor({ timeout: 60000 }).catch(() => {});
  const b = await img.boundingBox();
  const visible = b ? b.width : 0; // the Business SVG is cropped to the artwork
  ok(near(visible, Math.min(width * 0.32, 125)), `business header ${width}px logo visible width ${visible.toFixed(1)} (want ${Math.min(width * 0.32, 125)})`);
  const name = await page.getByText('Soulfood Originals').first().boundingBox().catch(() => null);
  const rowLeft = await page.evaluate(() => document.querySelector('[data-testid=business-logo-link]')?.parentElement.getBoundingClientRect().left ?? 0);
  ok(b && name && b.x - rowLeft < 30 && b.x < name.x && near(b.y + b.height / 2, name.y + name.height / 2, 6), `business header ${width}px logo left-aligned, centred with the business name`);
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), `business header ${width}px stays light with a saved dark choice`);
  await page.screenshot({ path: `${SHOTS}/business-header-${width}.png`, clip: { x: 0, y: 0, width, height: 64 } });
  await ctx.close();
}

await browser.close();
console.log(`\nverify-header-menu-27nov: ${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`screenshots: ${SHOTS}`);
