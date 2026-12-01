// Client brief 1 Dec 2026 (LocalGifts_Development_Brief_1-12_FINAL_V13): #4 "Waarom LocalGifts?" original photos, #5 "How LocalGifts works"
// original images left of the step text, #12 dark mode red consistency. Every API call is mocked in the browser.
//   APP=http://localhost:3100 node scripts/verify-home-dark-1dec.mjs
//   1. the six images load (client originals), no stretching (object-fit cover), and the framing rules hold in the frame actually rendered
//      at 320 / 390 / 1280 px (visible part of the source computed from the frame box, natural size and object-position)
//   2. step layout: image left of the text on phones and desktop, equal image-column widths, phones at a matching scale
//   3. "why" cards: photo left on phones, 4:3 photo on top on desktop (layout kept); titles / CTAs / links unchanged
//   4. dark: official red #D30014 for fills, icons, ring, destructive; small red text = same-hue AA red (#FF473F, hue ~27, >= 4.5:1);
//      no pinkish red left on Home; light mode tokens and computed reds unchanged
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/home-dark-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

// Source-image regions (fractions of the original) that must stay inside the rendered frame, per brief #4 / #5.
const WHY = [
  { file: 'why-concept-shop-owner', need: { x0: 0.27, x1: 0.62, y0: 0.13, y1: 0.3 }, what: 'face + raised hand' },
  { file: 'why-moment-lunch', need: { x0: 0.18, x1: 0.86, y0: 0.15, y1: 0.85 }, what: 'both faces + lunch table' },
  { file: 'why-day-gift-reveal', need: { x0: 0.36, x1: 0.68, y0: 0.18, y1: 0.7 }, what: 'logo + gift box + red bow' },
];
const HOW = [
  { file: 'how-step-1-discover', need: { x0: 0.14, x1: 0.82, y0: 0.42, y1: 0.95 }, phone: 0.81, what: 'story circles + four category tiles' },
  { file: 'how-step-2-buy-give', need: { x0: 0.24, x1: 0.84, y0: 0.55, y1: 0.89 }, phone: 0.73, what: 'Lunchplek, Lunch voor 2, EUR 15, both buttons' },
  { file: 'how-step-3-enjoy', need: { x0: 0.15, x1: 0.85, y0: 0.13, y1: 0.84 }, phone: 0.95, what: 'title, full QR code + Gift code' },
];
const LIGHT_TOKENS = {
  '--background': 'oklch(1 0 0)', '--foreground': 'oklch(0.15 0.02 265)', '--primary': 'oklch(0.5451 0.2224 27.32)', '--accent': 'oklch(0.96 0.03 27.32)',
  '--accent-foreground': 'oklch(0.5451 0.2224 27.32)', '--destructive': 'oklch(0.577 0.245 27.325)', '--ring': 'oklch(0.5451 0.2224 27.32)', '--navy': 'oklch(0.22 0.06 265)',
};
const RED = [211, 0, 20];
const RED_TEXT = [255, 71, 63];
const near = (a, b, d = 3) => a && b && a.every((x, i) => Math.abs(x - b[i]) <= d);

const CATS = [{ id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1, description_nl: 'x', description_en: 'x' }];
const browser = await chromium.launch();
async function open({ width, locale = 'nl', theme = 'light' }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript(({ l, th }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, { l: locale, th: theme });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (url.pathname === '/api/categories') return json(CATS);
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${APP}/home`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('home-how').waitFor({ timeout: 60000 });
  // canvas resolves any CSS colour (oklch / lab / color-mix) to sRGB
  await page.evaluate(() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
    window.__rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = 'rgba(0,0,0,0)'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
  });
  return { ctx, page, errs };
}

async function loadAll(page, testId) {
  const imgs = page.getByTestId(`${testId}-img`);
  const n = await imgs.count();
  for (let i = 0; i < n; i += 1) {
    await imgs.nth(i).scrollIntoViewIfNeeded();
    await imgs.nth(i).evaluate((img) => (img.complete && img.naturalWidth ? null : new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); setTimeout(r, 15000); })));
  }
  await page.waitForTimeout(700); // reveal animation settles
  return imgs.evaluateAll((els) => els.map((img) => {
    const r = img.getBoundingClientRect(); const cs = getComputedStyle(img);
    const [px, py] = cs.objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    const W = img.naturalWidth; const H = img.naturalHeight; const s = Math.max(r.width / W, r.height / H);
    const rw = W * s; const rh = H * s; const ox = (r.width - rw) * px; const oy = (r.height - rh) * py;
    const col = img.closest('[data-testid$="-image"]').getBoundingClientRect();
    return { src: decodeURIComponent(img.currentSrc || img.src), ok: img.complete && W > 0, fit: cs.objectFit, w: r.width, h: r.height, rw, rh, colW: col.width,
      vis: { x0: -ox / rw, x1: (-ox + r.width) / rw, y0: -oy / rh, y1: (-oy + r.height) / rh }, box: { x: r.x, y: r.y, right: r.right, bottom: r.bottom } };
  }));
}
const inside = (need, vis) => vis.x0 <= need.x0 + 0.005 && vis.x1 >= need.x1 - 0.005 && vis.y0 <= need.y0 + 0.005 && vis.y1 >= need.y1 - 0.005;
const fmt = (v) => Object.values(v).map((x) => x.toFixed(2)).join('/');

// ── 1-3. images, framing, layout ──
for (const width of [320, 390, 1280]) {
  for (const locale of ['nl', 'en']) {
    const desktop = width >= 1024; const tag = `${locale} ${width}px`;
    const { ctx, page, errs } = await open({ width, locale });
    const why = await loadAll(page, 'home-why-image');
    ok(why.length === 3, `${tag}: 3 why images`);
    why.forEach((im, i) => {
      ok(im.ok && im.src.includes(WHY[i].file), `${tag}: why ${i + 1} loaded (${im.src.slice(-60)})`);
      ok(im.fit === 'cover', `${tag}: why ${i + 1} not stretched (object-fit ${im.fit})`);
      ok(inside(WHY[i].need, im.vis), `${tag}: why ${i + 1} keeps ${WHY[i].what} (visible ${fmt(im.vis)})`);
      const a = im.w / im.h;
      ok(desktop ? Math.abs(a - 4 / 3) < 0.03 : a >= 0.79 && a <= 1.21, `${tag}: why ${i + 1} frame proportion ${a.toFixed(2)}`);
    });
    const whyLayout = await page.getByTestId('home-why-card').evaluateAll((els) => els.map((c) => { const im = c.querySelector('[data-testid=home-why-image]').getBoundingClientRect(); const tx = c.querySelector('h3').getBoundingClientRect(); return { left: im.right <= tx.left + 1, top: im.bottom <= tx.top + 1, share: im.width / c.getBoundingClientRect().width }; }));
    ok(whyLayout.every((l) => (desktop ? l.top : l.left && l.share > 0.45 && l.share < 0.52)), `${tag}: why photos ${desktop ? 'on top (desktop layout kept)' : 'left at ~half the card'} (${JSON.stringify(whyLayout)})`);
    const hrefs = await page.getByTestId('home-why-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    ok(JSON.stringify(hrefs) === JSON.stringify(['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']), `${tag}: why links unchanged`);

    const how = await loadAll(page, 'home-how-image');
    ok(how.length === 3, `${tag}: 3 step images`);
    how.forEach((im, i) => {
      ok(im.ok && im.src.includes(HOW[i].file), `${tag}: step ${i + 1} loaded (${im.src.slice(-60)})`);
      ok(im.fit === 'cover', `${tag}: step ${i + 1} not stretched`);
      ok(inside(HOW[i].need, im.vis), `${tag}: step ${i + 1} keeps ${HOW[i].what} (visible ${fmt(im.vis)})`);
      const a = im.w / im.h;
      ok(a >= 0.74 && a <= 0.87, `${tag}: step ${i + 1} frame proportion ${a.toFixed(2)} (3:4 - 6:7)`);
    });
    const phones = how.map((im, i) => HOW[i].phone * im.rw);
    ok(Math.max(...phones) / Math.min(...phones) <= 1.3, `${tag}: phones at a matching scale (${phones.map((p) => Math.round(p)).join('/')} px)`);
    ok(Math.max(...how.map((h) => h.colW)) - Math.min(...how.map((h) => h.colW)) <= 1, `${tag}: equal step image-column widths (${how.map((h) => Math.round(h.colW)).join('/')})`);
    const steps = await page.getByTestId('home-how-step').evaluateAll((els) => els.map((c) => { const im = c.querySelector('[data-testid=home-how-image]').getBoundingClientRect(); const tx = c.querySelector('h3').getBoundingClientRect(); return { left: im.right <= tx.left + 1, overlapY: im.top < tx.bottom && im.bottom > tx.top }; }));
    ok(steps.every((s) => s.left && s.overlapY), `${tag}: every step image left of its text (${JSON.stringify(steps)})`);
    ok(await page.getByTestId('home-how-link').count() === 3 && await page.getByTestId('home-how-cta').getAttribute('href') === '/hoe-localgifts-werkt', `${tag}: step links + CTA kept`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no horizontal scroll`);
    await page.getByTestId('home-why').screenshot({ path: `${SHOTS}/why-${locale}-${width}.png` });
    await page.getByTestId('home-how').screenshot({ path: `${SHOTS}/how-${locale}-${width}.png` });
    ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}

// ── 4. red in dark mode, light unchanged ──
const readReds = (page) => page.evaluate(() => {
  const rgb = (c) => window.__rgba(c).slice(0, 3);
  const q = (s) => document.querySelector(s);
  const tok = (n) => rgb(getComputedStyle(document.documentElement).getPropertyValue(n).trim());
  const label = q('[data-testid=home-why-card] p'); const link = q('[data-testid=home-why-link]'); const chevron = link?.querySelector(':scope > svg');
  const btn = q('[data-testid=home-hero] button'); const howCta = q('[data-testid=home-how-cta]');
  // effective background behind an element (first opaque ancestor background)
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = window.__rgba(getComputedStyle(e).backgroundColor); if (c[3] === 255) return c.slice(0, 3); } return rgb(getComputedStyle(document.body).backgroundColor); };
  const L = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = L(a); const y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // every visible red-ish text on Home, with its contrast, and any pinkish colour (old salmon / pink reds) outside category / light-only art
  const reds = []; const pink = [];
  for (const el of document.querySelectorAll('main *, header *, nav *')) {
    if (el.closest('.theme-light, [data-category], svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    for (const prop of ['color', 'backgroundColor', 'borderTopColor']) {
      const c = window.__rgba(cs[prop]); if (c[3] === 0) continue;
      if (prop === 'borderTopColor' && parseFloat(cs.borderTopWidth) === 0) continue;
      if (c[0] >= 200 && c[1] >= 95 && c[2] >= 85 && c[0] - c[1] >= 60 && c[0] - c[2] >= 60) pink.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 2).join('.')} ${prop} ${c.slice(0, 3)}`);
    }
    const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const c = window.__rgba(cs.color);
    if (direct && el.offsetParent && c[0] > 180 && c[0] - c[1] > 120 && c[0] - c[2] > 120) {
      const size = parseFloat(cs.fontSize); const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 600);
      reds.push({ t: el.textContent.trim().slice(0, 30), c: c.slice(0, 3), r: Math.round(ratio(c.slice(0, 3), bgOf(el)) * 100) / 100, large });
    }
  }
  return {
    primary: tok('--primary'), ring: tok('--ring'), destructive: tok('--destructive'), primaryText: tok('--primary-text'), accentFg: tok('--accent-foreground'),
    label: label && rgb(getComputedStyle(label).color), link: link && rgb(getComputedStyle(link).color), chevron: chevron && rgb(getComputedStyle(chevron).color),
    btn: btn && rgb(getComputedStyle(btn).backgroundColor), howCta: howCta && rgb(getComputedStyle(howCta).color), reds, pink,
  };
});
// sRGB -> oklch hue
const hue = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [f(r), f(g), f(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B); const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B); const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
};

for (const width of [390, 1280]) {
  const tag = `dark ${width}px`;
  const { ctx, page, errs } = await open({ width, theme: 'dark' });
  await loadAll(page, 'home-why-image'); await loadAll(page, 'home-how-image');
  ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: is dark`);
  const d = await readReds(page);
  ok(near(d.primary, RED, 1) && near(d.ring, RED, 1) && near(d.destructive, RED, 1), `${tag}: --primary / --ring / --destructive = #D30014 (${d.primary} ${d.ring} ${d.destructive})`);
  ok(near(d.primaryText, RED_TEXT), `${tag}: --primary-text = #FF473F (${d.primaryText})`);
  ok(Math.abs(hue(d.primaryText) - hue(RED)) <= 3 && Math.abs(hue(d.accentFg) - hue(RED)) <= 3, `${tag}: text reds keep the brand hue (${hue(RED).toFixed(1)} / ${hue(d.primaryText).toFixed(1)} / ${hue(d.accentFg).toFixed(1)})`);
  ok(near(d.btn, RED, 1), `${tag}: primary button fill #D30014 (${d.btn})`);
  ok(near(d.label, RED_TEXT) && near(d.link, RED_TEXT) && near(d.howCta, RED_TEXT), `${tag}: small red text (label, card CTA, section CTA) AA red (${d.label} ${d.link} ${d.howCta})`);
  ok(near(d.chevron, RED, 1), `${tag}: CTA chevron icon #D30014 (${d.chevron})`);
  const bad = d.reds.filter((r) => r.r < (r.large ? 3 : 4.5));
  ok(d.reds.length > 3 && bad.length === 0, `${tag}: every red text AA (${d.reds.length} measured; ${bad.slice(0, 4).map((b) => `"${b.t}" ${b.c} ${b.r}`).join(' | ')})`);
  ok(d.pink.length === 0, `${tag}: no pinkish red on Home (${d.pink.slice(0, 5).join(' | ')})`);
  await page.screenshot({ path: `${SHOTS}/dark-home-${width}.png`, fullPage: true });
  ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

{
  const { ctx, page } = await open({ width: 390, theme: 'light' });
  await loadAll(page, 'home-why-image');
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), 'light: not dark');
  const tok = await page.evaluate((exp) => Object.fromEntries(Object.entries(exp).map(([n, v]) => [n, { a: window.__rgba(getComputedStyle(document.documentElement).getPropertyValue(n).trim()).slice(0, 3), b: window.__rgba(v).slice(0, 3) }])), LIGHT_TOKENS);
  for (const [n, v] of Object.entries(tok)) ok(near(v.a, v.b, 1), `light: ${n} unchanged (${v.a} vs ${v.b})`);
  const l = await readReds(page);
  ok(near(l.label, RED, 1) && near(l.link, RED, 1) && near(l.chevron, RED, 1) && near(l.howCta, RED, 1) && near(l.btn, RED, 1), `light: red text, icon and button still #D30014 (${l.label} ${l.link} ${l.chevron} ${l.howCta} ${l.btn})`);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fail ? 1 : 0);
