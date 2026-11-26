// Promotional material export (client brief 26 Nov "Promotional Export Fix"): every downloaded file must match the on-screen preview 1:1.
// Business session + API mocked in the browser. Per template (A5 PDF, post PNG, story PNG, socials Share fallback) x NL/EN x short/long
// business name: the file downloads, has the right size (A5 page 419.53 x 595.28 pt with a 1748 x 2480 px image = 300 dpi; post 2508 px;
// story 1880 x 3344), is opaque, keeps the artwork (red ribbon / gift box pixels), matches the preview (pixel diff) and its QR decodes to the
// business's public Store Page URL. Plus: a missing asset gives an error toast and NO file.
// Needs poppler-utils (pdfinfo, pdfimages, pdftoppm). QR decoding uses the zxing build that html5-qrcode ships (dev-only, in this script).
//   APP=http://localhost:3600 node scripts/verify-promo-export.mjs
//   ENGINE=webkit [WEBKIT_PATH=...] DEVICE="iPhone 15 Pro" ...   |   DEVICE="Pixel 7" ...   |   WIDTH=320 / 1280 (no DEVICE)
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { engine, ENGINE, ctxOptions } from './lib/deviceEnv.mjs';

const require = createRequire(new URL('../../BACKEND/package.json', import.meta.url));
const QRCode = require('qrcode');
const ZXING = fileURLToPath(new URL('../node_modules/html5-qrcode/third_party/zxing-js.umd.js', import.meta.url));

const APP = process.env.APP || 'http://localhost:3200';
const TAG = `${ENGINE}${process.env.WIDTH ? `-${process.env.WIDTH}` : ''}${process.env.DEVICE ? `-${process.env.DEVICE.replace(/\W+/g, '_')}` : ''}`;
const OUT = `${process.env.SHOTS || '/tmp/promo-export'}/${TAG}`;
mkdirSync(OUT, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const STORE_URL = 'https://local-gifts.vercel.app/place/loc-1'; // what business.promote.service returns: LG_FRONTEND_URL + /place/:locationId
const QR = await QRCode.toDataURL(STORE_URL, { width: 600, margin: 2, errorCorrectionLevel: 'M' }); // same options as BACKEND/lib/qr.js
const NAMES = { short: 'Bistro Noor', long: 'Restaurant De Gouden Leeuw aan het Spaarne & Zonen Brasserie' };
const HEAD = { nl: ['Geef ', 'cadeau'], en: ['Give ', 'as a gift'] };
const SIZE = { a5: [1748, 2480], post: [2508, 2508], story: [1880, 3344] };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const browser = await engine.launch();
// Analysis runs in a separate Chromium page (decoding PNGs / QR), whatever engine produced the files.
const labBrowser = await chromium.launch();
const lab = await labBrowser.newPage();
await lab.setContent('<html><body></body></html>');
await lab.addScriptTag({ path: ZXING });

async function open({ locale, name, breakAsset = null }) {
  const ctx = await browser.newContext({ ...ctxOptions(+(process.env.WIDTH || 390), 860), acceptDownloads: true });
  await ctx.addInitScript(({ l, s, k }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem(k, JSON.stringify(s));
  }, { l: locale, s: SESSION, k: AUTH_KEY });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (breakAsset && url.pathname === breakAsset) return route.fulfill({ status: 404, body: 'gone' });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    // Real shapes: business.controller getSession, getPartnerLocations, business.promote.controller getPromote ({ businessName, url, qrCodeDataUrl }).
    if (p === '/api/business/me') return json({ role: 'owner', permissions: 'all', partnerId: 'p1', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } });
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name, city: 'Haarlem', active: true, card_slogan_nl: null, card_slogan_en: null }]);
    if (p === '/api/business/locations/loc-1/promote') return json({ businessName: name, url: STORE_URL, qrCodeDataUrl: QR });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const go = (page, path) => page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
const previewReady = (page) => page.locator('[data-testid=promote-preview][data-status=ready]').waitFor({ timeout: 90000 });

// ── Lab helpers (run in Chromium on data URLs) ──
const dataUrl = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
function analyse(src, previewSrc, previewPixels) {
  return lab.evaluate(async ({ src, previewSrc, previewPixels }) => {
    const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = s; });
    const img = await load(src);
    const W = img.naturalWidth; const H = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    let transparent = 0;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 255) transparent += 1;
    const px = (x, y) => { const o = (Math.floor(y) * W + Math.floor(x)) * 4; return [d[o], d[o + 1], d[o + 2]]; };
    const corners = [px(2, 2), px(W - 3, 2), px(2, H - 3), px(W - 3, H - 3), px(W / 2, H * 0.12)];
    const red = (x0, y0, x1, y1) => { let n = 0; let t = 0; for (let y = y0 * H; y < y1 * H; y += 4) for (let x = x0 * W; x < x1 * W; x += 4) { const [r, gg, b] = px(x, y); t += 1; if (r > 150 && gg < 90 && b < 100) n += 1; } return n / t; };
    // QR (zxing as shipped by html5-qrcode).
    const Z = window.ZXing; let qr = null;
    try {
      const lum = new Uint8ClampedArray(W * H);
      for (let i = 0, j = 0; i < d.length; i += 4, j += 1) lum[j] = (d[i] + 2 * d[i + 1] + d[i + 2]) >> 2;
      const hints = new Map([[Z.DecodeHintType.TRY_HARDER, true]]);
      qr = new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, W, H))), hints).getText();
    } catch (e) { qr = `ERR ${e?.name || e}`; }
    // Preview comparison: both scaled to the preview's size, mean absolute difference per channel (0-255).
    let diff = null;
    if (previewSrc) {
      const p = await load(previewSrc);
      // Compared at 160 px wide, so a device pixel ratio of 2-3 / sub-pixel placement doesn't turn resampling edges into a difference.
      const w = 160; const h = Math.round((320 * p.naturalHeight) / p.naturalWidth);
      const a = document.createElement('canvas'); a.width = w; a.height = h; const ga = a.getContext('2d'); ga.imageSmoothingQuality = 'high'; ga.drawImage(p, 0, 0, w, h);
      const b = document.createElement('canvas'); b.width = w; b.height = h; const gb = b.getContext('2d'); gb.imageSmoothingQuality = 'high'; gb.drawImage(img, 0, 0, w, h);
      const da = ga.getImageData(0, 0, w, h).data; const db = gb.getImageData(0, 0, w, h).data;
      let s = 0; let n = 0; for (let i = 0; i < da.length; i += 4) { s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]); n += 3; }
      diff = s / n;
    }
    // The preview canvas's own pixels (full size) against the file: same renderer, so (near) identical.
    let same = null;
    if (previewPixels) {
      const p = await load(previewPixels);
      const a = document.createElement('canvas'); a.width = W; a.height = H; const ga = a.getContext('2d'); ga.drawImage(p, 0, 0, W, H);
      const da = ga.getImageData(0, 0, W, H).data;
      let s = 0; let n = 0; for (let i = 0; i < da.length; i += 4 * 7) { s += Math.abs(da[i] - d[i]) + Math.abs(da[i + 1] - d[i + 1]) + Math.abs(da[i + 2] - d[i + 2]); n += 3; }
      same = { size: p.naturalWidth === W && p.naturalHeight === H, diff: s / n };
    }
    return { W, H, transparent, corners, ribbon: red(0.6, 0, 1, 0.2), giftBox: red(0, 0.7, 0.4, 1), qr, diff, same };
  }, { src, previewSrc, previewPixels });
}
const light = (rgb) => rgb.every((v) => v > 170);

async function checkImage(tag, src, { shot: previewShot, pixels }, [w, h], maxPixelDiff = 0.5) {
  const a = await analyse(src, previewShot, pixels);
  ok(a.W === w && a.H === h, `${tag} size ${a.W}x${a.H} (want ${w}x${h})`);
  ok(a.transparent === 0, `${tag} opaque (${a.transparent} sampled transparent pixels)`);
  ok(a.corners.every(light), `${tag} background light, not black/plain dark ${JSON.stringify(a.corners)}`);
  ok(a.ribbon > 0.03, `${tag} ribbon decoration present (${(a.ribbon * 100).toFixed(1)}% red)`);
  ok(a.giftBox > 0.03, `${tag} gift box decoration present (${(a.giftBox * 100).toFixed(1)}% red)`);
  ok(a.qr === STORE_URL, `${tag} QR decodes to the Store Page URL (${a.qr})`);
  // Screenshot of the displayed preview (browser downscaling differs per engine / DPR; a missing background scores ~23). A missing QR is caught by the QR decode and the pixel check below.
  if (previewShot) ok(a.diff !== null && a.diff < 7, `${tag} matches the on-screen preview screenshot (mean diff ${a.diff?.toFixed(2)})`);
  if (pixels) ok(a.same?.size && a.same.diff < maxPixelDiff, `${tag} same pixels as the preview canvas (size ${a.same?.size}, mean diff ${a.same?.diff.toFixed(2)})`);
  return a;
}

async function previewShot(page, file) {
  await page.waitForTimeout(700); // fade-in of the preview
  // Hide the fixed top / bottom bars so they don't cover the preview in the shot (small phones).
  const hidden = await page.evaluate(() => {
    const els = [...document.querySelectorAll('body *')].filter((e) => ['fixed', 'sticky'].includes(getComputedStyle(e).position) && !e.querySelector('[data-testid=promote-preview]'));
    els.forEach((e) => { e.dataset.promoHide = e.style.visibility; e.style.visibility = 'hidden'; });
    document.querySelectorAll('nextjs-portal').forEach((e) => { e.dataset.promoHide = e.style.visibility; e.style.visibility = 'hidden'; }); // dev overlay
    return els.length + 1;
  });
  await page.locator('[data-testid=promote-preview]').screenshot({ path: file });
  if (hidden) await page.evaluate(() => document.querySelectorAll('[data-promo-hide]').forEach((e) => { e.style.visibility = e.dataset.promoHide; delete e.dataset.promoHide; }));
  const pixels = await page.locator('[data-testid=promote-preview]').evaluate((c) => c.toDataURL('image/png'));
  return { shot: dataUrl(file, 'image/png'), pixels };
}

for (const locale of ['nl', 'en']) {
  for (const [nameKey, name] of Object.entries(NAMES)) {
    const tag0 = `${TAG} ${locale} ${nameKey}`;

    // ── A5 print card (PDF) ──
    {
      const { ctx, page, errs } = await open({ locale, name });
      await go(page, '/business/more/promote/print-card');
      await previewReady(page);
      const label = await page.locator('[data-testid=promote-preview]').getAttribute('aria-label');
      ok(label.startsWith(HEAD[locale][0]) && label.includes(name) && label.endsWith(HEAD[locale][1]), `${tag0} a5 preview text in ${locale}: ${label}`);
      const shot = await previewShot(page, `${OUT}/preview-a5-${locale}-${nameKey}.png`);
      await page.screenshot({ path: `${OUT}/page-a5-${locale}-${nameKey}.png` });
      const btn = page.getByRole('button', { name: locale === 'nl' ? /A5 downloaden/ : /Download A5/ });
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), btn.click()]);
      const file = `${OUT}/a5-${locale}-${nameKey}.pdf`;
      await dl.saveAs(file);
      ok(dl.suggestedFilename() === 'localgifts-print-card-a5.pdf', `${tag0} a5 filename ${dl.suggestedFilename()}`);
      const info = execFileSync('pdfinfo', [file]).toString();
      ok(/Pages:\s+1\b/.test(info), `${tag0} a5 one page`);
      ok(/Page size:\s+419\.5\d x 595\.2\d pts/.test(info), `${tag0} a5 page is A5 (${info.match(/Page size:.*/)?.[0]})`);
      const imgs = execFileSync('pdfimages', ['-list', file]).toString().trim().split('\n').slice(2);
      ok(imgs.length === 1 && /\b1748\s+2480\b/.test(imgs[0]) && /\b300\s+300\b/.test(imgs[0]), `${tag0} a5 image 1748x2480 at 300 dpi: ${imgs[0]}`);
      execFileSync('pdftoppm', ['-r', '300', '-scale-to-x', '1748', '-scale-to-y', '2480', '-png', '-singlefile', file, file.replace(/\.pdf$/, '')]);
      await checkImage(`${tag0} a5.pdf`, dataUrl(file.replace(/\.pdf$/, '.png'), 'image/png'), shot, SIZE.a5, 3);
      ok(errs.length === 0, `${tag0} a5 no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── Socials: post + story (PNG download), Share fallback ──
    {
      const { ctx, page, errs } = await open({ locale, name });
      await go(page, '/business/more/promote/socials');
      for (const format of ['post', 'story']) {
        if (format === 'story') await page.getByRole('button', { name: 'Story (9:16)' }).click();
        await page.waitForTimeout(500);
        await previewReady(page);
        const shot = await previewShot(page, `${OUT}/preview-${format}-${locale}-${nameKey}.png`);
        await page.screenshot({ path: `${OUT}/page-${format}-${locale}-${nameKey}.png` });
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: locale === 'nl' ? 'Downloaden' : 'Download', exact: true }).click()]);
        const file = `${OUT}/${format}-${locale}-${nameKey}.png`;
        await dl.saveAs(file);
        ok(dl.suggestedFilename() === `localgifts-${format}.png`, `${tag0} ${format} filename ${dl.suggestedFilename()}`);
        await checkImage(`${tag0} ${format}.png`, dataUrl(file, 'image/png'), shot, SIZE[format]);
      }
      // Share: no file sharing in a headless browser -> the same PNG is downloaded.
      const canShareFiles = await page.evaluate(() => !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }));
      if (!canShareFiles) {
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: locale === 'nl' ? 'Delen' : 'Share', exact: true }).click()]);
        const file = `${OUT}/share-story-${locale}-${nameKey}.png`;
        await dl.saveAs(file);
        const same = readFileSync(file).equals(readFileSync(`${OUT}/story-${locale}-${nameKey}.png`));
        ok(same, `${tag0} Share fallback downloads the same story PNG`);
      }
      ok(errs.length === 0, `${tag0} socials no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── A missing asset: error shown, no (incomplete) file ──
for (const [path, asset, btnName] of [['/business/more/promote/print-card', '/templates/a5.png', /A5 downloaden/], ['/business/more/promote/socials', '/templates/post.png', /^Downloaden$/]]) {
  const { ctx, page } = await open({ locale: 'nl', name: NAMES.short, breakAsset: asset });
  await go(page, path);
  await page.locator('[data-testid=promote-preview][data-status=error]').waitFor({ timeout: 90000 }).catch(() => {});
  ok(await page.locator('[data-testid=promote-preview]').getAttribute('data-status') === 'error', `${TAG} ${asset} missing -> preview shows error`);
  ok(await page.getByText('Deze voorbeeldweergave kon niet worden geladen').isVisible(), `${TAG} ${asset} missing -> preview error text`);
  let downloaded = false; page.on('download', () => { downloaded = true; });
  await page.getByRole('button', { name: btnName }).click();
  await page.getByText('Het bestand kon niet worden gemaakt').waitFor({ timeout: 15000 }).catch(() => {});
  ok(await page.getByText('Het bestand kon niet worden gemaakt').isVisible(), `${TAG} ${asset} missing -> error toast on download`);
  await page.waitForTimeout(1500);
  ok(!downloaded, `${TAG} ${asset} missing -> no file produced`);
  await page.screenshot({ path: `${OUT}/missing-asset-${asset.split('/').pop()}.png` });
  await ctx.close();
}

await browser.close();
await labBrowser.close();
console.log(`verify-promo-export [${TAG}]: ${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
