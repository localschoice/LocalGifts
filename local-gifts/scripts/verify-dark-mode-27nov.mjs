// Consumer dark mode (client brief "Header, navigation & logos", 27 Nov 2026, page 6). API mocked, nothing leaves localhost.
// Opens the main consumer pages with the saved choice "dark" (guest and signed in), NL + EN, 390 and 1280 px, takes a screenshot of each and
// checks the text contrast: every visible text element against the colour actually behind it (text on photos / gradients is skipped).
//   hard fail: contrast < 3:1 for any text; reported (not failed): 3 - 4.5:1 for small text, and text styled faint on purpose (text-x/10..50).
// Also checks that the page really is dark, that light-only pages (business, website, Gift Reveal) stay light, and no page errors.
//   APP=http://localhost:3100 node scripts/verify-dark-mode-27nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/dark-mode-27nov-shots';
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number);
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = []; const warnings = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const GUEST_PAGES = ['/home', '/discover', '/discover?tab=places', '/give', '/hoe-localgifts-werkt', '/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier', '/sign-in', '/sign-up', '/forgot-password', '/support', '/profile/privacy-policy', '/profile/cookies', '/profile/terms', '/my-gifts'];
const SIGNED_IN_PAGES = ['/my-gifts', '/my-gifts/given', '/favorites', '/profile', '/profile/settings', '/profile/details', '/calendar'];
const LIGHT_ONLY = ['/business', '/how-it-works', '/about', '/demo-reveal'];

const browser = await chromium.launch();
async function open({ width, locale, signedIn }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', 'dark');
    if (s) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: signedIn ? SESSION : null });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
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

// Contrast of every visible text element against its effective background. Text over an image / gradient is skipped (not measurable).
const auditContrast = (page) => page.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  // canvas converts any CSS colour (oklch, lab, color-mix) to sRGB
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const toRgb = (css) => { if (!css || css === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }; const direct = parse(css); if (direct && /^rgba?\(/.test(css)) return direct; cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  function bgOf(el) {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; // gradient / photo
      if (n.tagName === 'IMG' || n.tagName === 'VIDEO') return null;
      const c = toRgb(cs.backgroundColor);
      if (c.a > 0) { layers.push(c); if (c.a >= 0.99) break; }
    }
    let out = { r: 0, g: 0, b: 0, a: 0 };
    for (let i = layers.length - 1; i >= 0; i -= 1) out = out.a ? blend(layers[i], out) : layers[i];
    return out.a ? out : toRgb(getComputedStyle(document.body).backgroundColor);
  }
  // an element with a picture / video positioned behind it (absolute siblings) is not measurable either
  const overMedia = (el) => { const r = el.getBoundingClientRect(); const x = r.left + Math.min(4, r.width / 2); const y = r.top + r.height / 2; return document.elementsFromPoint(x, y).some((n) => n.tagName === 'IMG' || n.tagName === 'VIDEO' || n.tagName === 'CANVAS' || (getComputedStyle(n).backgroundImage !== 'none' && !n.contains(el))); };
  const results = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; const el = t.parentElement;
    if (!el || seen.has(el) || !t.textContent.trim()) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0 || el.closest('[aria-hidden=true],.sr-only,[inert],svg')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const bg = bgOf(el); if (!bg || overMedia(el)) continue;
    let fg = toRgb(cs.color); if (fg.a < 1) fg = blend(fg, bg);
    let op = 1; for (let n = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    if (op < 0.6 || el.closest(':disabled,[aria-disabled=true]')) continue; // still fading in (scroll reveal) or a disabled control
    if (op < 1) fg = blend({ ...fg, a: op }, bg);
    const L1 = lum(fg); const L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 600;
    const large = size >= 24 || (size >= 18.66 && bold);
    results.push({ text: t.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100, large, faint: /\btext-[a-z-]+\/[1-5]0\b/.test(String(el.className)), sel: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 4).join('.')}`, testid: el.closest('[data-testid]')?.dataset.testid ?? '' });
  }
  return results;
});

async function check({ path, width, locale, signedIn }) {
  const tag = `${signedIn ? 'signed-in' : 'guest'} ${locale} ${width}px ${path}`;
  const { ctx, page, errs } = await open({ width, locale, signedIn });
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const dark = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('dark'), bg: getComputedStyle(document.body).backgroundColor }));
  ok(dark.cls, `${tag} is dark`);
  // scroll through once so scroll-reveal sections finish fading in, then back to the top for the screenshot
  await page.evaluate(async () => {
    const sc = [document.scrollingElement, ...document.querySelectorAll('main')].filter((el) => el && el.scrollHeight > el.clientHeight + 4);
    for (const el of sc) { for (let y = 0; y <= el.scrollHeight; y += 400) { el.scrollTop = y; await new Promise((r) => setTimeout(r, 60)); } }
    await new Promise((r) => setTimeout(r, 800));
    for (const el of sc) el.scrollTop = 0;
  });
  await page.waitForTimeout(400);
  const res = await auditContrast(page);
  const bad = res.filter((r) => r.ratio < 3 && !r.faint); // faint = deliberately de-emphasised in both themes (e.g. text-muted-foreground/40)
  const faint = res.filter((r) => r.ratio < 3 && r.faint);
  if (faint.length) warnings.push(`${tag}: ${faint.length} deliberately faint text(s) < 3:1, e.g. ${faint.slice(0, 2).map((w) => `"${w.text}" ${w.ratio} ${w.sel}`).join(' | ')}`);
  const weak = res.filter((r) => r.ratio >= 3 && r.ratio < 4.5 && !r.large);
  ok(res.length > 0, `${tag} measured some text`);
  ok(bad.length === 0, `${tag} text contrast >= 3:1 (${bad.slice(0, 6).map((b) => `"${b.text}" ${b.ratio} ${b.sel} [${b.testid}]`).join(' | ')})`);
  if (weak.length) warnings.push(`${tag}: ${weak.length} small text(s) 3-4.5:1, e.g. ${weak.slice(0, 3).map((w) => `"${w.text}" ${w.ratio} ${w.sel}`).join(' | ')}`);
  const safe = path.replace(/[/?=&]+/g, '_').replace(/^_/, '') || 'root';
  await page.screenshot({ path: `${SHOTS}/dark-${signedIn ? 'in' : 'guest'}-${locale}-${width}-${safe}.png`, fullPage: false });
  ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    for (const path of GUEST_PAGES) await check({ path, width, locale, signedIn: false });
    for (const path of SIGNED_IN_PAGES) await check({ path, width, locale, signedIn: true });
  }
}

// light-only routes stay light with the saved choice "dark"
for (const path of LIGHT_ONLY) {
  const { ctx, page } = await open({ width: 390, locale: 'nl', signedIn: false });
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(1500);
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), `${path} stays light`);
  await ctx.close();
}

await browser.close();
console.log(`\nverify-dark-mode-27nov: ${pass} passed, ${fail} failed`);
if (warnings.length) console.log(`contrast notes (3-4.5:1, small text):\n${warnings.map((w) => `  ${w}`).join('\n')}`);
console.log(`screenshots: ${SHOTS}`);
if (fails.length) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
