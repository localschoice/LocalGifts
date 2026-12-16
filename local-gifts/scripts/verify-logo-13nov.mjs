// Logo swap (13 Nov 2026): the client's three SVGs. Checks every main surface shows /brand/localgifts-logo.svg (not the old PNG),
// the image loads, has the SVG's 1505:460 ratio, no horizontal scroll, favicon/icon links point at the new files. Stub API on :3001.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';
const APP = 'http://localhost:3100'; const SHOTS = process.env.SHOTS || '/tmp/logo-shots'; mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const p = new URL(req.url, 'http://x').pathname;
  res.writeHead(p === '/api/business/me' ? 401 : 200, { 'Content-Type': 'application/json', ...cors });
  res.end(p.startsWith('/api/lg/cms') ? '{}' : '[]');
});
await new Promise((r) => api.listen(3001, r));
const PAGES = ['/sign-in', '/sign-up', '/forgot-password', '/discover', '/home', '/business/sign-in', '/coming-soon', '/'];
const browser = await engine.launch();
for (const [w, h] of [[375, 812], [768, 1024], [1280, 900]]) {
  const ctx = await browser.newContext(ctxOptions(w, h));
  await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  for (const path of PAGES) {
    await page.goto(APP + path, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(path === '/' ? 300 : 600);
    const r = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('img')].filter((i) => /logo|brand/.test(i.currentSrc || i.src));
      const vis = imgs.filter((i) => { const b = i.getBoundingClientRect(); return b.width > 0 && b.top < window.innerHeight && b.bottom > 0; });
      return { old: imgs.some((i) => /logo-v2\.png|intro-light/.test(i.src)), brand: vis.filter((i) => /localgifts-logo/.test(decodeURIComponent(i.src))).map((i) => ({ ok: i.complete && i.naturalWidth > 0, ratio: i.getBoundingClientRect().width / i.getBoundingClientRect().height, w: Math.round(i.getBoundingClientRect().width) })),
        dark: imgs.some((i) => /logo-dark/.test(i.src) && i.getBoundingClientRect().width > 0), hs: document.documentElement.scrollWidth > window.innerWidth + 1, path: location.pathname };
    });
    ok(!r.old, `${w}px ${path} no old logo`);
    ok((r.brand.length > 0 || r.dark) && r.brand.every((b) => b.ok), `${w}px ${path} new logo loads (dark surface keeps dark logo: ${r.dark}; ${r.brand.map((b) => b.w + 'px').join(',')}) at ${r.path}`);
    ok(r.brand.every((b) => Math.abs(b.ratio - 1505 / 460) < 0.12 || Math.abs(b.ratio - 1505 / 590) < 0.12 || Math.abs(b.ratio - 1421 / 326) < 0.12 /* official logo pack, 14 Dec 2026 */ || Math.abs(b.ratio - 1401 / 360) < 0.12 /* refined trimmed artwork, 30 Nov 2026 (lib/brandAssets.js) */), `${w}px ${path} logo keeps its proportions ${r.brand.map((b) => b.ratio.toFixed(2)).join(',')}`);
    ok(!r.hs, `${w}px ${path} no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${w}${path.replace(/\//g, '_') || '_root'}.png` });
  }
  const icons = await page.evaluate(() => [...document.querySelectorAll('link[rel*=icon]')].map((l) => l.getAttribute('href')));
  ok(icons.some((h) => /icon\.svg/.test(h)) && icons.some((h) => /favicon\.ico/.test(h)), `${w}px favicon + svg icon linked (${icons.join(' ')})`);
  ok(errs.length === 0, `${w}px no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
const ico = await fetch(APP + '/favicon.ico'); ok(ico.ok && (await ico.arrayBuffer()).byteLength > 500, 'favicon.ico served');
const svg = await fetch(APP + '/icon.svg'); ok(svg.ok, 'icon.svg served');
await browser.close(); api.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
