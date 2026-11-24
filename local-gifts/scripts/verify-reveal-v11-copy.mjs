// Gift Reveal V11 copy (13 Nov 2026): page 1 of the V10 Reveal for all 61 occasions, NL + EN, with a long recipient and sender name,
// at 320/375/430/768/1280 px. Copy comes straight from the client's V11 JSON (the same data migration 220 writes). Runs against a
// production build on :3100; the backend is a stub on :3001 and every other host is aborted.
//   V11_JSON=<path to occasions_nl_en.json> node scripts/verify-reveal-v11-copy.mjs
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const API_PORT = Number(process.env.API_PORT || 3001); // the browser rewrites :3001 to API_PORT
const SHOTS = process.env.SHOTS || '/tmp/reveal-v11-shots';
mkdirSync(SHOTS, { recursive: true });
const V11 = JSON.parse(readFileSync(process.env.V11_JSON || new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LONG = 'Maximiliaan-Alexander van der Westhuizen-Oppenheimer';
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const occ = V11.occasions.map((o) => {
  const copy = {};
  for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, content_version: 2, category_key: o.categoryKey, category: o.categoryI18n, name: { nl: o.i18n.nl.name, en: o.i18n.en.name },
    icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', copy };
});
const teaser = (i, locale) => ({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Annemarie-Charlotte de Vries', card: null, recipient_name: LONG,
  // #24 (24 Nov 2026): no own message, so the occasion's preview text shows as the back's default message
  personal_message: null, video_message_url: null, occasion: occ[i].name.en, occasion_reveal: occ[i], opened: false, locale });

let fullHits = 0;
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const p = new URL(req.url, 'http://x').pathname;
  let m = p.match(/^\/api\/lg\/reveal\/t(\d+)(nl|en)\/teaser$/);
  if (m) return occ[+m[1]] ? send(200, teaser(+m[1], m[2])) : send(404, { error: 'Gift not found' });
  if (/^\/api\/lg\/reveal\//.test(p)) { fullHits += 1; return send(500, { error: 'not expected on page 1' }); }
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  return send(200, []);
});
await new Promise((r) => api.listen(API_PORT, r));

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  const ctx = await browser.newContext(ctxOptions(width, width >= 768 ? 1000 : 700));
  await ctx.addInitScript(() => { sessionStorage.setItem('lg-intro-seen', '1'); });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'localhost') return route.abort();
    if (u.port === '3001' && API_PORT !== 3001) { u.port = String(API_PORT); return route.continue({ url: u.toString() }); }
    return route.continue();
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  for (let i = 0; i < occ.length; i += 1) {
    for (const loc of ['nl', 'en']) {
      const tag = `${width}px ${loc} ${occ[i].key}`;
      await page.goto(`${APP}/gifts/reveal/t${i}${loc}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="gift-reveal-v10"][data-stage="1"]', { timeout: 8000 }).catch(() => {});
      const c = occ[i].copy[loc];
      const r = await page.evaluate((want) => {
        const root = document.querySelector('[data-testid="gift-reveal-v10"]');
        const text = (root?.innerText || '').replace(/\s+/g, ' ');
        const norm = (s) => s.replace(/\s+/g, ' ').trim();
        const missing = want.filter((w) => !text.toUpperCase().includes(norm(w).toUpperCase()));
        // every visible text box inside page 1 must fit its own box and the viewport
        const clipped = [];
        for (const el of root ? root.querySelectorAll('h1,h2,h3,p,span,div') : []) {
          if (!el.childElementCount && el.textContent.trim() && !el.closest('.sr-only')) { // V16: typed text keeps its full copy in an sr-only twin
            const b = el.getBoundingClientRect();
            if (b.width && (el.scrollWidth > el.clientWidth + 1 || b.right > window.innerWidth + 1 || b.left < -1)) clipped.push(el.textContent.trim().slice(0, 40));
          }
        }
        return { stage: root?.getAttribute('data-stage'), missing, clipped, hscroll: document.documentElement.scrollWidth > window.innerWidth + 1,
          icon: !!root?.querySelector('img[src*=".svg"], svg') };
        // #24 (24 Nov 2026): page 1 = the card front (title, two-line main message) + the back's label; the occasion's preview text is the
        // back's default message, typed once the card has turned (checked in verify-24nov-corrections.mjs / verify-gift-flow-v44.mjs)
      }, [c.overline, c.headline_black, c.headline_accent, c.preview_label]);
      ok(r.stage === '1', `${tag} page 1 shown`);
      ok(r.missing.length === 0, `${tag} copy present ${r.missing.join(' | ')}`);
      ok(r.clipped.length === 0, `${tag} no clipped text ${r.clipped.join(' | ')}`);
      ok(!r.hscroll, `${tag} no horizontal scroll`);
      ok(r.icon, `${tag} icon rendered`);
      if ((i === 0 || i === 1 || i === 7 || i === 8) && [320, 768, 1280].includes(width)) await page.screenshot({ path: `${SHOTS}/${width}-${loc}-${occ[i].key.replace('occasion.', '')}.png` });
    }
  }
  ok(errors.length === 0, `${width}px no page errors ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
ok(fullHits === 0, 'page 1 never requests the Gift itself');
await browser.close(); api.close();
for (const f of fails.slice(0, 40)) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
