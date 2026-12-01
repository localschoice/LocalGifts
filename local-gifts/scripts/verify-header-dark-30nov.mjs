// 30 Nov 2026: client briefs 05 "Header refinement", 07 "Global dark mode refinement" and the refined logo-with-slogan (12_Logo_Assets).
// API mocked, nothing leaves localhost.   APP=http://localhost:3100 node scripts/verify-header-dark-30nov.mjs
//   1. header, light + dark, NL + EN, 320-430 + 1280 px: logo | subtle vertical line | location pill (light-grey rounded, red pin, dynamic
//      place label, chevron) ... calendar directly left of the menu; no Light/Dark toggle in the header; 44 px targets; no overlap / scroll;
//      long names ("'s-Hertogenbosch") whole down to 320 px; the pill still opens the location selector
//   2. Light/Dark switch in the menu: NL/EN label, role=switch, switches + persists, panel stays open
//   3. dark tokens: near-black page, neutral (no blue / red-brown cast) charcoal surfaces in clear steps, white headings, light-grey
//      secondary text, brand red unchanged, category colours + green Local Impact kept, entrepreneur label neutral light grey
//   4. WCAG AA: every measurable text on the main pages (dark) >= 4.5:1 (>= 3:1 large text); deliberately faint text reported only
//   5. light mode unaffected: the light design tokens and the computed colours of key elements equal the values before this change
//   6. loading screen: the refined logo-with-slogan artwork, light + dark file, 240 px
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/header-dark-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = []; const notes = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const browser = await chromium.launch();
async function open({ width, height = 860, locale = 'nl', theme = 'light', place = 'Haarlem', signedIn = false, businessDelayMs = 0 }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th, s }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
    if (s) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, th: theme, s: signedIn ? SESSION : null });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/reference-location') return json({ label: place, lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') {
      if (businessDelayMs) await new Promise((r) => setTimeout(r, businessDelayMs));
      return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    }
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', last_name: 'Tester', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (p === '/api/lg/calendar') return json({ occasions: [], personal_dates: [], gifts: [], standalone_gifts: [], days: [] });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
async function go(page, path) {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
}
async function settle(page) {
  // scroll once so scroll-reveal sections finish fading in, then back to the top
  await page.evaluate(async () => {
    const sc = [document.scrollingElement, ...document.querySelectorAll('main')].filter((el) => el && el.scrollHeight > el.clientHeight + 4);
    for (const el of sc) { for (let y = 0; y <= el.scrollHeight; y += 400) { el.scrollTop = y; await new Promise((r) => setTimeout(r, 50)); } }
    await new Promise((r) => setTimeout(r, 700));
    for (const el of sc) el.scrollTop = 0;
  });
  await page.waitForTimeout(300);
}

// Colour helpers in the page: any CSS colour -> sRGB through a canvas.
const COLOR_LIB = `
  window.__cv = window.__cv || document.createElement('canvas'); __cv.width = __cv.height = 1;
  window.__cx = window.__cx || __cv.getContext('2d', { willReadFrequently: true });
  window.__rgb = (css) => { if (!css || css === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }; __cx.clearRect(0, 0, 1, 1); __cx.fillStyle = '#000'; __cx.fillStyle = css; __cx.fillRect(0, 0, 1, 1); const d = __cx.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  window.__lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  window.__ratio = (a, b) => { const x = __lum(a); const y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  window.__tok = (name) => __rgb(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
`;
const lib = (page) => page.evaluate(COLOR_LIB);
const chroma = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);

// ── 1. Header ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PLACES = ['Haarlem', "'s-Hertogenbosch", 'Bloemendaal'];
for (const theme of ['light', 'dark']) {
  for (const locale of ['nl', 'en']) {
    for (const place of PLACES) {
      const { ctx, page, errs } = await open({ width: 390, locale, theme, place });
      await go(page, '/home');
      await page.waitForFunction((p) => document.querySelector('[data-testid=nav-location-label]')?.textContent === p, place, { timeout: 20000 }).catch(() => {});
      for (const width of [320, 340, 360, 375, 390, 414, 430, 1280]) {
        await page.setViewportSize({ width, height: 860 }); await page.waitForTimeout(150);
        const tag = `${theme} ${locale} ${width}px "${place}"`;
        const r = await page.evaluate(() => {
          const q = (id) => document.querySelector(`[data-testid=consumer-header] [data-testid=${id}]`);
          const bx = (el) => el?.getBoundingClientRect();
          const logo = bx(q('nav-logo-art')); const line = bx(q('nav-location-divider')); const pill = bx(q('nav-location-pill'));
          const chip = q('nav-location-chip'); const chipBox = bx(chip); const cal = bx(q('nav-calendar')); const menu = bx(q('nav-menu'));
          const label = q('nav-location-label'); const svgs = [...q('nav-location-pill').querySelectorAll('svg')];
          const cs = getComputedStyle(chip); const lcs = getComputedStyle(q('nav-location-divider'));
          return {
            logo, line, pill, chipBox, cal, menu,
            text: label.textContent, whole: label.scrollWidth <= label.clientWidth, font: parseFloat(getComputedStyle(label).fontSize),
            chipBg: cs.backgroundColor, radius: parseFloat(cs.borderTopLeftRadius), lineBg: lcs.backgroundColor,
            pinColor: getComputedStyle(svgs[0]).color,
            // 1 Dec 2026 (brief #3): red pin centred ABOVE the name, small chevron right of it, no pill
            svgRow: svgs.length === 2 && bx(svgs[0]).bottom <= bx(label).top + 2 && Math.abs((bx(svgs[0]).left + bx(svgs[0]).right) / 2 - (bx(label).left + bx(svgs[1]).right) / 2) <= 3 && bx(label).right <= bx(svgs[1]).left + 1,
            chipBorder: cs.borderTopWidth,
            toggles: document.querySelectorAll('[data-testid=consumer-header] [data-testid$=theme-toggle]').length,
            scroll: document.documentElement.scrollWidth <= innerWidth + 1, headerH: bx(q('nav-logo').closest('header')).height,
          };
        });
        ok(r.text === place && r.whole && r.font >= 10, `${tag}: place name whole (${r.font}px)`);
        ok(r.logo.right <= r.line.left && r.line.right <= r.pill.left && r.pill.right <= r.cal.left && r.cal.right <= r.menu.left, `${tag}: order logo | line | pill ... calendar, menu`);
        ok(r.line.left - r.logo.right <= 12 && r.pill.left - r.line.right <= 12, `${tag}: pill directly next to the logo, separated by the line`);
        ok(r.line.width <= 1.5 && r.line.height >= 18 && r.line.height <= 32, `${tag}: subtle vertical line (${r.line.width}x${r.line.height})`);
        ok(r.menu.left - r.cal.right <= 8 && r.menu.right <= width, `${tag}: calendar immediately left of the menu`);
        ok(r.toggles === 0, `${tag}: no Light/Dark toggle in the header`);
        for (const [n, b] of [['pill', r.pill], ['calendar', r.cal], ['menu', r.menu]]) ok(b.width >= 43.5 && b.height >= 43.5, `${tag}: ${n} tap target >= 44 px (${b.width}x${b.height})`);
        ok(r.chipBox.height <= 44 && r.chipBorder === '0px', `${tag}: compact selector without a pill border (${r.chipBox.height}px)`);
        ok(r.svgRow, `${tag}: pin centred above the name, chevron right of it`);
        ok(r.scroll, `${tag}: no horizontal scroll`);
        ok(Math.abs(r.headerH - (width >= 1024 ? 64 : 56)) <= 1, `${tag}: header height kept (${r.headerH})`);
        await lib(page);
        const c = await page.evaluate(({ bg, pin }) => ({ bg: __rgb(bg), pin: __rgb(pin), page: __rgb(getComputedStyle(document.querySelector('[data-testid=consumer-header]')).backgroundColor) }), { bg: r.chipBg, pin: r.pinColor });
        ok(c.bg.a === 0, `${tag}: no grey pill, the plain header background (${JSON.stringify(c.bg)})`);
        ok(c.pin.r > 180 && c.pin.g < 120 && c.pin.b < 120, `${tag}: red pin (${JSON.stringify(c.pin)})`);
        if (place === "'s-Hertogenbosch" || (place === 'Haarlem' && [320, 390, 1280].includes(width))) await page.screenshot({ path: `${SHOTS}/header-${theme}-${locale}-${width}-${place.replace(/\W/g, '')}.png`, clip: { x: 0, y: 0, width, height: 72 } });
      }
      // the pill still opens the location selector
      if (place === 'Haarlem') {
        await page.setViewportSize({ width: 390, height: 860 });
        await page.getByTestId('nav-location-pill').click();
        await page.waitForURL(/\/discover\/location/, { timeout: 15000 }).catch(() => {});
        ok(page.url().includes('/discover/location'), `${theme} ${locale}: pill opens the location selector (${page.url()})`);
      }
      ok(errs.length === 0, `${theme} ${locale} "${place}": no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}

// ── 2. Light/Dark switch in the menu ───────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [320, 1280]) {
    const tag = `${locale} ${width}px menu switch`;
    const { ctx, page, errs } = await open({ width, locale });
    await go(page, '/home');
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
    await page.getByTestId('nav-menu').click();
    await page.waitForFunction(() => document.querySelector('[data-testid=consumer-menu]')?.dataset.state === 'open');
    await page.waitForTimeout(350);
    const sw = page.getByTestId('menu-theme-toggle');
    ok(await sw.getAttribute('role') === 'switch' && await sw.getAttribute('aria-checked') === 'false', `${tag}: role=switch, off in light`);
    ok((await sw.innerText()).trim() === (locale === 'nl' ? 'Donkere modus' : 'Dark mode'), `${tag}: label "${(await sw.innerText()).trim()}"`);
    const b = await sw.boundingBox();
    ok(b && b.height >= 43.5, `${tag}: row is a 44 px target`);
    const order = await page.evaluate(() => ['menu-help', 'menu-theme-toggle', 'menu-language'].map((id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top));
    ok(order[0] < order[1] && order[1] < order[2], `${tag}: directly above the language switch`);
    await sw.click(); await page.waitForTimeout(400);
    ok(await isDark() && await sw.getAttribute('aria-checked') === 'true', `${tag}: switches to dark`);
    ok(await page.getByTestId('consumer-menu').isVisible(), `${tag}: panel stays open`);
    await page.screenshot({ path: `${SHOTS}/menu-dark-${locale}-${width}.png` });
    await sw.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(400);
    ok(!(await isDark()), `${tag}: keyboard (Space) switches back to light`);
    await sw.click(); await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.getByTestId('consumer-header').waitFor();
    ok(await isDark(), `${tag}: dark persists after reload`);
    ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}

// ── 3. Dark tokens + 4. AA contrast ────────────────────────────────────────────────────────────────────────────────────────────
const auditContrast = (page) => page.evaluate(() => {
  const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  function bgOf(el) {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && !n.matches('[data-testid=home-impact]')) return null;
      if (n.tagName === 'IMG' || n.tagName === 'VIDEO') return null;
      const c = __rgb(cs.backgroundColor); // Local Impact (dark): its gradient sits on this solid green, measured against the solid
      if (c.a > 0) { layers.push(c); if (c.a >= 0.99) break; }
    }
    let out = { r: 0, g: 0, b: 0, a: 0 };
    for (let i = layers.length - 1; i >= 0; i -= 1) out = out.a ? blend(layers[i], out) : layers[i];
    return out.a ? out : __rgb(getComputedStyle(document.body).backgroundColor);
  }
  // Media under the text counts only above the text's first opaque own background: a page photo under an opaque panel (the menu over
  // Home) is covered and does not count.
  const overMedia = (el) => {
    const r = el.getBoundingClientRect(); const x = r.left + Math.min(4, r.width / 2); const y = r.top + r.height / 2;
    for (const n of document.elementsFromPoint(x, y)) {
      if (n.tagName === 'IMG' || n.tagName === 'VIDEO' || n.tagName === 'CANVAS' || (getComputedStyle(n).backgroundImage !== 'none' && !n.contains(el) && !n.matches('[data-testid=home-impact]'))) return true;
      if (n.contains(el) && __rgb(getComputedStyle(n).backgroundColor).a >= 0.99) return false;
    }
    return false;
  };
  const out = []; const seen = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const el = w.currentNode.parentElement;
    if (!el || seen.has(el) || !w.currentNode.textContent.trim()) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[aria-hidden=true],.sr-only,[inert],svg,.theme-light')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    const bg = bgOf(el); if (!bg || overMedia(el)) continue;
    let op = 1; for (let n = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    if (op < 0.6 || el.closest(':disabled,[aria-disabled=true]')) continue;
    let fg = __rgb(cs.color); if (fg.a < 1) fg = blend(fg, bg); if (op < 1) fg = blend({ ...fg, a: op }, bg);
    const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 600;
    out.push({ text: w.currentNode.textContent.trim().slice(0, 36), ratio: Math.round(__ratio(fg, bg) * 100) / 100, large: size >= 24 || (size >= 18.66 && bold), faint: /\btext-[a-z-]+\/[1-5]0\b/.test(String(el.className)) || /placeholder/.test(String(el.className)), sel: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')}`, testid: el.closest('[data-testid]')?.dataset.testid ?? '' });
  }
  return out;
});

{
  const { ctx, page } = await open({ width: 390, theme: 'dark' });
  await go(page, '/home'); await settle(page); await lib(page);
  const t = await page.evaluate(() => Object.fromEntries(['--background', '--card', '--popover', '--muted', '--secondary', '--accent', '--foreground', '--muted-foreground', '--navy', '--primary', '--surface-raised'].map((n) => [n, __tok(n)])));
  const L = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  ok(L(t['--background']) <= 14, `dark: near-black page background (${JSON.stringify(t['--background'])})`);
  for (const n of ['--background', '--card', '--popover', '--muted', '--secondary', '--accent', '--surface-raised', '--foreground', '--muted-foreground']) ok(chroma(t[n]) <= 4, `dark: ${n} neutral, no blue / red-brown cast (${JSON.stringify(t[n])})`);
  ok(L(t['--card']) - L(t['--background']) >= 8 && L(t['--surface-raised']) - L(t['--card']) >= 5 && L(t['--accent']) > L(t['--card']), 'dark: page < card < raised surfaces in clear steps');
  ok(t['--navy'].r >= 250 && t['--navy'].g >= 250 && t['--navy'].b >= 250, 'dark: headings (navy token) bright white');
  ok(t['--muted-foreground'].r >= 150 && t['--muted-foreground'].r <= 200, `dark: secondary text light grey (${t['--muted-foreground'].r})`);
  ok(t['--primary'].r === 211 && t['--primary'].g === 0 && t['--primary'].b === 20, `dark: brand red unchanged (${JSON.stringify(t['--primary'])})`);
  const s = await page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const imp = q('[data-testid=home-impact]'); const biz = q('[data-testid=home-business]'); const foot = q('footer');
    const bizLabel = biz?.querySelector('p');
    const cats = [...document.querySelectorAll('[data-testid=home-category-card][data-category]')].map((c) => ({ cat: c.dataset.category, shadow: getComputedStyle(c).boxShadow, bg: __rgb(getComputedStyle(c).backgroundColor) }));
    const h = q('main h1, main h2');
    return {
      impact: imp ? __rgb(getComputedStyle(imp).backgroundColor) : null,
      biz: biz ? __rgb(getComputedStyle(biz).backgroundColor) : null,
      bizLabel: bizLabel ? __rgb(getComputedStyle(bizLabel).color) : null,
      foot: foot ? __rgb(getComputedStyle(foot).backgroundColor) : null,
      cats, heading: h ? __rgb(getComputedStyle(h).color) : null,
    };
  });
  if (s.impact) ok(s.impact.g > s.impact.r + 10 && s.impact.g > s.impact.b + 5, `dark: Local Impact stays green (${JSON.stringify(s.impact)})`);
  if (s.biz) ok(chroma(s.biz) <= 4, `dark: "For businesses" banner neutral charcoal, not navy (${JSON.stringify(s.biz)})`);
  if (s.bizLabel) ok(chroma(s.bizLabel) <= 6 && s.bizLabel.r >= 150, `dark: entrepreneur section label neutral light grey (${JSON.stringify(s.bizLabel)})`);
  if (s.foot) ok(chroma(s.foot) <= 4, `dark: footer neutral charcoal (${JSON.stringify(s.foot)})`);
  const CAT = { shops: [214, 40, 40], eat_drink: [8, 123, 64], experiences: [233, 107, 0], services_care: [8, 117, 181] };
  for (const c of s.cats) {
    ok(chroma(c.bg) <= 4, `dark: category card ${c.cat} charcoal (${JSON.stringify(c.bg)})`);
    const want = CAT[c.cat]; if (want) ok(c.shadow.includes(`rgb(${want.join(', ')})`), `dark: category card ${c.cat} keeps its colour (${c.shadow})`);
  }
  if (s.heading) ok(s.heading.r >= 240, `dark: heading white (${JSON.stringify(s.heading)})`);
  await page.screenshot({ path: `${SHOTS}/dark-home-390-full.png`, fullPage: true });
  await ctx.close();
}

const DARK_PAGES = [['/home', false], ['/discover', false], ['/give', false], ['/hoe-localgifts-werkt', false], ['/sign-in', false], ['/support', false], ['/profile', true], ['/my-gifts', true], ['/favorites', true], ['/calendar', true], ['/profile/settings', true]];
for (const width of [390, 1280]) {
  for (const locale of ['nl', 'en']) {
    for (const [path, signedIn] of DARK_PAGES) {
      const tag = `dark ${locale} ${width}px ${path}`;
      const { ctx, page, errs } = await open({ width, locale, theme: 'dark', signedIn });
      await go(page, path); await settle(page); await lib(page);
      ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: is dark`);
      const res = await auditContrast(page);
      const bad = res.filter((r) => !r.faint && r.ratio < (r.large ? 3 : 4.5));
      const faint = res.filter((r) => r.faint && r.ratio < 4.5);
      ok(res.length > 0, `${tag}: measured text`);
      ok(bad.length === 0, `${tag}: WCAG AA text contrast (${bad.slice(0, 6).map((b) => `"${b.text}" ${b.ratio} ${b.sel} [${b.testid}]`).join(' | ')})`);
      if (faint.length) notes.push(`${tag}: ${faint.length} deliberately faint text(s) below 4.5:1, e.g. ${faint.slice(0, 2).map((f) => `"${f.text}" ${f.ratio}`).join(' | ')}`);
      // menu panel too (navigation surface)
      if (path === '/home') {
        await page.getByTestId('nav-menu').click();
        await page.waitForFunction(() => document.querySelector('[data-testid=consumer-menu]')?.dataset.state === 'open');
        await page.getByTestId('menu-group-about').click(); await page.getByTestId('menu-group-business').click(); await page.waitForTimeout(500);
        const m = (await auditContrast(page)).filter((r) => r.testid.startsWith('menu') || r.testid === 'consumer-menu');
        const mb = m.filter((r) => !r.faint && r.ratio < (r.large ? 3 : 4.5));
        ok(m.length > 5 && mb.length === 0, `${tag}: menu panel AA (${mb.slice(0, 4).map((b) => `"${b.text}" ${b.ratio}`).join(' | ')})`);
        await page.screenshot({ path: `${SHOTS}/dark-menu-${locale}-${width}.png` });
      }
      await page.screenshot({ path: `${SHOTS}/dark-${locale}-${width}-${path.replace(/\W+/g, '_')}.png` });
      ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}

// ── 5. Light mode unaffected ───────────────────────────────────────────────────────────────────────────────────────────────────
// The light token values exactly as they were before the 30 Nov change (globals.css :root), and the computed colours of key elements.
const LIGHT_TOKENS = {
  '--background': 'oklch(1 0 0)', '--foreground': 'oklch(0.15 0.02 265)', '--card': 'oklch(1 0 0)', '--popover': 'oklch(1 0 0)',
  '--primary': 'oklch(0.5451 0.2224 27.32)', '--navy': 'oklch(0.22 0.06 265)', '--secondary': 'oklch(0.97 0 0)', '--muted': 'oklch(0.97 0 0)',
  '--muted-foreground': 'oklch(0.556 0 0)', '--accent': 'oklch(0.96 0.03 27.32)', '--accent-foreground': 'oklch(0.5451 0.2224 27.32)',
  '--border': 'oklch(0.922 0 0)', '--input': 'oklch(0.922 0 0)', '--success': 'oklch(0.52 0.15 145)', '--warning': 'oklch(0.58 0.17 65)',
};
for (const [path, signedIn] of [['/home', false], ['/discover', false], ['/profile', true]]) {
  const { ctx, page } = await open({ width: 390, theme: 'light', signedIn });
  await go(page, path); await settle(page); await lib(page);
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), `light ${path}: not dark`);
  // The production CSS build rewrites oklch() to lab(); compare the resolved sRGB values (canvas), not the strings.
  const tok = await page.evaluate((exp) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
    const rgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    return Object.fromEntries(Object.entries(exp).map(([n, v]) => { const cur = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return [n, { cur, a: rgb(cur), b: rgb(v) }]; }));
  }, LIGHT_TOKENS);
  for (const [n, v] of Object.entries(LIGHT_TOKENS)) ok(tok[n].a.every((x, i) => Math.abs(x - tok[n].b[i]) <= 1), `light ${path}: ${n} unchanged (${tok[n].cur} = ${tok[n].a} vs ${v} = ${tok[n].b})`);
  const c = await page.evaluate(() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
    const norm = (c) => { if (!c || !/^(lab|lch|oklab|oklch|color)\(/.test(c)) return c; g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; };
    const cs = (sel, prop = 'backgroundColor') => { const el = document.querySelector(sel); return el ? (prop === 'boxShadow' ? getComputedStyle(el)[prop] : norm(getComputedStyle(el)[prop])) : null; };
    return { body: cs('body'), text: cs('body', 'color'), header: cs('[data-testid=consumer-header]'), impact: cs('[data-testid=home-impact]'), biz: cs('[data-testid=home-business]'), cat: cs('[data-testid=home-category-card][data-category=shops]'), catShadow: cs('[data-testid=home-category-card]', 'boxShadow'), footer: cs('footer') };
  });
  ok(c.body === 'rgb(255, 255, 255)' && c.header === 'rgb(255, 255, 255)', `light ${path}: white page + header (${c.body} ${c.header})`);
  if (c.impact) ok(c.impact === 'rgb(238, 243, 232)', `light ${path}: Local Impact pale green as before (${c.impact})`);
  if (c.biz) ok(c.biz === 'rgb(16, 22, 34)', `light ${path}: business banner navy as before (${c.biz})`);
  if (c.cat) ok(c.cat === 'rgb(252, 237, 237)' && (c.catShadow === 'none' || !c.catShadow), `light ${path}: shops card pale red, no edge (${c.cat} ${c.catShadow})`);
  await page.screenshot({ path: `${SHOTS}/light-${path.replace(/\W+/g, '_')}.png` });
  await ctx.close();
}

// ── 6. Loading screen: refined logo-with-slogan ────────────────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 390]) {
    const { ctx, page } = await open({ width, theme, signedIn: true, businessDelayMs: 4000 });
    await page.goto(`${APP}/my-gifts`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    const ld = page.getByTestId('loading-logo').first();
    const seen = await ld.waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    ok(seen, `${theme} ${width}px: full-screen loading logo shown`);
    if (seen) {
      const r = await page.evaluate(() => { const s = document.querySelector('[data-testid=loading-logo]'); const vis = [...s.querySelectorAll('img')].filter((i) => i.offsetWidth > 0); return { src: vis.map((i) => i.getAttribute('src')), w: s.getBoundingClientRect().width }; });
      const want = theme === 'dark' ? '/brand/localgifts-logo-slogan-refined-trim-dark.svg' : '/brand/localgifts-logo-slogan-refined-trim.svg';
      ok(r.src.length === 1 && r.src[0] === want, `${theme} ${width}px: refined artwork ${want} (${r.src})`);
      ok(Math.abs(r.w - Math.min(240, width - 48)) <= 1.5, `${theme} ${width}px: 240 px wide (${r.w})`);
      await page.screenshot({ path: `${SHOTS}/loading-${theme}-${width}.png` });
    }
    await ctx.close();
  }
}
for (const f of ['localgifts-logo-slogan-refined-trim.svg', 'localgifts-logo-slogan-refined-trim-dark.svg']) {
  const res = await fetch(`${APP}/brand/${f}`);
  const body = await res.text();
  ok(res.status === 200 && body.includes('viewBox="142 198 1401 468"'), `/brand/${f} served, trimmed artwork box`);
}

await browser.close();
console.log(`\nverify-header-dark-30nov: ${pass} passed, ${fail} failed`);
if (notes.length) console.log(`notes:\n${notes.map((n) => `  ${n}`).join('\n')}`);
console.log(`screenshots: ${SHOTS}`);
if (fails.length) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
