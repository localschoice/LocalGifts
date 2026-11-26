// Gift Reveal V10 (four stages) in a real browser. Runs against a production build on :3100 (`npx next start -p 3100`); the backend is a
// stub on :3001 started here and every other host is aborted: nothing reaches the live system. The stub counts full-reveal requests, so
// the check can prove pages 1-2 never load the Gift itself. The 21 turns are counted from the box's own per-frame angle.
// V16 (17 Nov 2026): pages 1-2 are the envelope + one card (see verify-reveal-v16.mjs for the full V16 checks); this script keeps the
// V10 contract checks (no Gift before the box, 21 turns, page 4 data, opening rules, skip, load failure). APP / API_PORT env override
// the ports (the build always calls :3001; the browser rewrites it to API_PORT).
import http from 'node:http';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const API_PORT = Number(process.env.API_PORT || 3001);
const SHOTS = process.env.SHOTS || '/tmp/reveal-v10-shots';
const VIDEO = process.env.REVEAL_VIDEO; // any small mp4 (the client's reference MP4 works); without it the video-stamp checks are skipped
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const occ = (key, icon, nl, en, name) => ({
  key, content_version: 1, category_key: 'occasion_category.birthdays', category: { nl: 'Verjaardag & jubileum', en: 'Birthdays & anniversaries' },
  name, icon_asset: icon, icon_accent: '#E92720', icon_background: '#FFF3F2',
  copy: { nl: { overline: nl[0], headline_black: nl[1], headline_accent: nl[2], preview_label: nl[3], preview_text: nl[4], icon_alt: 'icoon' }, en: { overline: en[0], headline_black: en[1], headline_accent: en[2], preview_label: en[3], preview_text: en[4], icon_alt: 'icon' } },
});
const BDAY = occ('occasion.verjaardag', '13_verjaardag.svg', ['JOUW DAG', 'Vandaag draait', 'alles om jou', 'HIEP HIEP HOERA', 'Kaarsjes uit. Nieuwsgierigheid aan.'], ['YOUR DAY', 'Today is', 'all about you', 'HAPPY BIRTHDAY', 'Candles out. Curiosity on.'], { nl: 'Verjaardag', en: 'Birthday' });
const XMAS = occ('occasion.kerstmis', '01_kerstmis.svg', ['EEN WARME KERSTGROET', 'Deze kerst wacht', 'nog iets op je', 'FIJNE FEESTDAGEN', 'Niet onder de boom.'], ['A WARM CHRISTMAS WISH', 'This Christmas,', 'there’s more for you', 'HAPPY HOLIDAYS', 'Not under the tree. Still especially for you.'], { nl: 'Kerstmis', en: 'Christmas' });

const LONG = 'Maximiliaan-Alexander van der Westhuizen-Oppenheimer';
const GIFTS = {
  v1: { teaser: { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Lieve Mark,\n\nGefeliciteerd met je verjaardag! Ik wilde je iets geven waar je écht van geniet.\n\nLiefs, Sophie', video_message_url: VIDEO ? 'http://localhost:3001/video.mp4' : null, occasion: 'Birthday', occasion_reveal: BDAY, opened: false, locale: 'nl' },
    full: { type: 'value', value_cents: 2500, balance_cents: 2500, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Zandvoort' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
      voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Bistro Noor', city: 'Zandvoort', slogan_nl: 'Goed eten brengt mensen samen.', original_cents: 2500, remaining_cents: 2500, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-TEST', gift_code: 'ABCD-EFGH' } } },
  o1: { teaser: { status: 'partially_redeemed', card_style: 'classic', is_gift: true, sender_name: 'Anna', card: null, recipient_name: LONG, personal_message: 'Merry Christmas! '.repeat(30), video_message_url: null, occasion: 'Christmas', occasion_reveal: XMAS, opened: false, locale: 'en' },
    full: { type: 'offer', value_cents: null, balance_cents: null, status: 'delivered', expires_at: '2028-12-01T22:59:59Z', location: { name: 'De Broodzaak', city: { name: 'Haarlem' } }, gift: { title_nl: 'Lunch voor 2', title_en: 'Lunch for 2' },
      voucher: { type: 'offer', theme: 'green', status: 'ACTIVE', business_name: 'De Broodzaak', city: 'Haarlem', title_en: 'Lunch for 2', title_nl: 'Lunch voor 2', image_url: `${APP}/gifts.jpg`, reference_value_cents: null, expires_at: '2028-12-01T22:59:59Z', gift_id: 'LG-T2', gift_code: 'WXYZ-1234' } } },
};
// 26 Nov 2026 "Toon waarde op de cadeaubon": the server never sends a gift's recipient the t.w.v. (o1 above: null); a Self Receive Surprise
// with the switch on is the purchaser's own Gift and does get it (lg.voucher.service.js valueShownTo).
GIFTS.selfo = { teaser: { ...GIFTS.o1.teaser, is_gift: false, recipient_name: null, sender_name: 'Me', personal_message: null, opened: true, locale: 'nl' },
  full: { ...GIFTS.o1.full, voucher: { ...GIFTS.o1.full.voucher, reference_value_cents: 9500 } } };
GIFTS.opened = { teaser: { ...GIFTS.v1.teaser, opened: true }, full: GIFTS.v1.full };
GIFTS.vfail = { teaser: { ...GIFTS.v1.teaser }, full: null };
GIFTS.self = { teaser: { status: 'delivered', card_style: 'classic', is_gift: false, sender_name: 'Me', card: null, recipient_name: null, personal_message: null, video_message_url: null, occasion: null, occasion_reveal: BDAY, opened: false, locale: 'nl' }, full: GIFTS.v1.full };
GIFTS.partly = { teaser: { ...GIFTS.v1.teaser, opened: true }, full: { ...GIFTS.v1.full, status: 'partially_redeemed', balance_cents: 1000 } };

const fullHits = {};
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/video.mp4' && VIDEO) { res.writeHead(200, { 'Content-Type': 'video/mp4', ...cors }); return res.end(readFileSync(VIDEO)); }
  let m = p.match(/^\/api\/lg\/reveal\/([a-z0-9]+)\/teaser$/);
  if (m) return GIFTS[m[1]] ? send(200, GIFTS[m[1]].teaser) : send(404, { error: 'Gift not found' });
  m = p.match(/^\/api\/lg\/reveal\/([a-z0-9]+)$/);
  if (m) {
    fullHits[m[1]] = (fullHits[m[1]] ?? 0) + 1;
    const g = GIFTS[m[1]];
    if (!g?.full) return send(500, { error: 'boom' });
    return send(200, { ...g.teaser, ...g.full, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
  }
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  return send(200, []);
});
await new Promise((r) => api.listen(API_PORT, r));

const browser = await engine.launch();
async function open(token, { width = 390, reducedMotion = 'no-preference', query = '' } = {}) {
  const ctx = await browser.newContext(ctxOptions(width, 844, { reducedMotion }));
  await ctx.addInitScript(() => { sessionStorage.setItem('lg-intro-seen', '1'); });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'localhost') return route.abort();
    if (u.port === '3001' && API_PORT !== 3001) { u.port = String(API_PORT); return route.continue({ url: u.toString() }); }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${APP}/gifts/reveal/${token}${query}`, { waitUntil: 'domcontentloaded' }); // V16: the envelope moves on its own, so no networkidle wait
  await page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 20000 }).catch(() => {});
  return { ctx, page };
}
const stageOf = (page) => page.getAttribute('[data-testid="gift-reveal-v10"]', 'data-stage');
// V16: envelope (tap opens at once) -> card -> turn early -> finish typing -> unwrap; a video question is answered with "continue".
async function openCard(page) {
  // the tap may race the envelope opening by itself (reduced motion opens it after 0.5 s): either way the card arrives
  if (await page.locator('[data-testid="reveal-envelope"]').count()) await page.click('[data-testid="reveal-envelope"]', { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('[data-testid="gift-reveal-v10"]')?.dataset.stage === '2', null, { timeout: 8000 });
}
async function toBox(page) {
  await openCard(page);
  if (await page.getAttribute('[data-testid="reveal-card-scene"]', 'data-side') !== 'back') await page.click('[data-testid="reveal-flip-card"]');
  await page.click('[data-testid="reveal-card-flip"]');
  await page.waitForTimeout(950);
  await page.click('[data-testid="reveal-unwrap"]');
  if (await page.locator('[data-testid="reveal-video-ask"]').count()) await page.click('[data-testid="reveal-video-ask-continue"]');
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// ─── A. First opening, NL, Value, with message (+ video when available) ─────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('v1');
  ok(await stageOf(page) === '1', 'A first opening starts at 1/4');
  const body1 = await page.textContent('body');
  ok(body1.includes('JOUW DAG') && body1.includes('Vandaag draait') && body1.includes('alles om jou'), 'A 1/4 shows the occasion title + two-line main message');
  // #24 (24 Nov 2026): the card front carries the occasion's own title + main message + sender; its preview label is now the back's label
  ok(body1.includes('JOUW DAG') && body1.includes('Van Sophie') && body1.includes('HIEP HIEP HOERA'), 'A 1/4 card front with sender (preview label on the back)');
  ok(body1.includes('Mark') && body1.includes('Verjaardag'), 'A 1/4 footer: recipient + occasion');
  ok(await page.locator('[data-testid="reveal-occasion-icon"]').count() === 1, 'A 1/4 occasion icon on the card');
  ok(!/Bistro Noor|€\s?25|Gefeliciteerd met je verjaardag/.test(await page.content()), 'A 1/4 never contains the business, value or private message (not even in markup)');
  ok((fullHits.v1 ?? 0) === 0, 'A 1/4 the full Gift has not been requested');
  await page.screenshot({ path: `${SHOTS}/1-expectation.png` });

  await openCard(page);
  const msg = await page.textContent('[data-testid="reveal-message"] .sr-only');
  ok(msg.includes('Gefeliciteerd met je verjaardag') && msg.includes('Liefs, Sophie'), 'A 2/4 shows the saved personal message');
  const fam = await page.$eval('[data-testid="reveal-message"]', (el) => getComputedStyle(el).fontFamily);
  ok(fam.includes('LG Handwriting'), 'A 2/4 message uses the handwriting family');
  await page.evaluate(() => document.fonts.ready);
  ok(await page.evaluate(() => document.fonts.check('21px "LG Handwriting"')), 'A 2/4 Patrick Hand loaded');
  const headFam = await page.$eval('[data-testid="reveal-stage-2"] h2', (el) => getComputedStyle(el).fontFamily);
  ok(!headFam.includes('LG Handwriting'), 'A 2/4 headings keep the UI font');
  ok(await page.textContent('[data-testid="reveal-stage-2"]').then((t) => t.includes('02') && /Draai kaart om|Pak mijn cadeau uit/.test(t)), 'A 2/4 counter + card controls');
  if (VIDEO) ok(await page.isVisible('[data-testid="reveal-video-stamp"]'), 'A 2/4 real video -> playable stamp');
  ok((fullHits.v1 ?? 0) === 0, 'A 2/4 the full Gift still not requested');
  await page.screenshot({ path: `${SHOTS}/2-postcard.png` });

  await toBox(page);
  await page.waitForSelector('[data-testid="reveal-stage-3"]');
  const visible3 = await page.evaluate(() => {
    const st = document.querySelector('[data-testid="reveal-stage-3"]');
    const skip = document.querySelector('[data-testid="reveal-skip"]');
    const voucher = document.querySelector('[data-testid="reveal-rising-voucher"]'); // the real voucher artwork (clipped inside the box until it rises)
    return st.innerText.replace(skip?.innerText ?? '', '').replace(voucher?.innerText ?? '', '').trim();
  });
  ok(!/[A-Za-z]{3,}/.test(visible3), `A 3/4 no visible copy ("${visible3}")`);
  const skipBox = await page.$eval('[data-testid="reveal-skip"]', (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; });
  ok(skipBox <= 1, 'A 3/4 skip control is visually hidden until focused (screen-reader only)');
  // sample the real per-frame angle
  const samples = await page.evaluate(async () => {
    const out = []; const t0 = performance.now();
    await new Promise((resolve) => {
      const step = () => {
        const box = document.querySelector('[data-testid="reveal-box"]');
        const st = document.querySelector('[data-testid="reveal-stage-3"]');
        if (!box) { resolve(); return; }
        out.push({ t: performance.now() - t0, a: Number(box.dataset.angle), turns: Number(box.dataset.turns), phase: st?.dataset.phase });
        if (performance.now() - t0 > 9000) { resolve(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return out;
  });
  const endIdx = samples.findIndex((s) => s.a === 7560);
  const all = samples.slice(0, endIdx + 1).filter((s) => s.a > 0); // spin + false stop + final beat, not the hold after it
  const spin = all.filter((s) => s.phase === 'spinning'); // the accelerating part (V16: turns 1-20)
  const last = all[all.length - 1];
  ok(last && last.a === 7560 && last.turns === 21, `A 3/4 exactly 21 turns / 7560deg measured (last: ${last?.a}deg, ${last?.turns} turns)`);
  ok(all.every((s, i) => i === 0 || s.a >= all[i - 1].a), 'A 3/4 angle never goes backwards');
  const turnsSeen = new Set(all.map((s) => s.turns));
  ok(turnsSeen.size >= 15, `A 3/4 turns counted up through the spin (${turnsSeen.size} distinct counts sampled)`);
  const rate = (a, b) => (b.a - a.a) / (b.t - a.t);
  const q = Math.floor(spin.length / 4);
  ok(spin.length > 20 && rate(spin[0], spin[q]) < rate(spin[2 * q], spin[3 * q]) && rate(spin[2 * q], spin[3 * q]) < rate(spin[3 * q], spin[spin.length - 1]), 'A 3/4 speed increases (accelerating) until the false stop');
  const spinMs = last.t - all[0].t;
  ok(spinMs > 4000 && spinMs < 7000, `A 3/4 spin duration ${Math.round(spinMs)}ms`);
  const phases = [...new Set(samples.map((s) => s.phase))];
  ok(['spinning', 'stopped', 'beat', 'open', 'rising', 'exit'].every((ph) => phases.includes(ph)), `A 3/4 phases in order: ${phases.join(' > ')}`);
  const stopAt = samples.find((s) => s.phase === 'stopped');
  ok(stopAt && stopAt.a === 7200, 'A 3/4 V16 false stop after turn 20');
  ok((fullHits.v1 ?? 0) >= 1, 'A 3/4 the full Gift is loaded for the box stage');

  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 6000 });
  ok(true, 'A lands on 4/4 automatically');
  await page.waitForTimeout(600);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  ok(running === 0, `A 4/4 completely static (running animations: ${running})`);
  const body4 = await page.textContent('[data-testid="reveal-stage-4"]');
  ok(body4.includes('Dit is voor jou, Mark.') && body4.includes('Met aandacht uitgekozen door Sophie.'), 'A 4/4 heading + sender');
  ok(body4.includes('Bistro Noor · Zandvoort') && body4.includes('Zelf kiezen') && !/Cadeautegoed|Vrije keuze/.test(body4), 'A 4/4 business + Gift type (final names)');
  ok(body4.includes('Geldig t/m 11 november 2028') && !body4.includes('10 november 2028'), 'A 4/4 the real expiry date from the record, not the demo date');
  ok(/€\s?25/.test(body4), 'A 4/4 amount');
  ok(await page.isVisible('[data-testid="reveal-static-voucher"] .lg-card'), 'A 4/4 the real voucher front');
  await page.screenshot({ path: `${SHOTS}/4-static.png`, fullPage: true });
  await page.click('[data-testid="reveal-view-voucher"]');
  await page.waitForURL(/view=voucher/);
  await page.waitForTimeout(800);
  ok((await page.textContent('body')).includes('ABCD'), 'A View your voucher -> the existing voucher view with the code');
  await page.goBack({ waitUntil: 'networkidle' });
  ok(await stageOf(page) === '4', 'A browser Back from the voucher returns to 4/4');
  await page.reload({ waitUntil: 'networkidle' });
  ok(await stageOf(page) === '4', 'A refresh after opening stays on 4/4 (no second spin)');
  await page.click('[data-testid="reveal-replay"]');
  ok(await stageOf(page) === '1' && await page.locator('[data-testid="reveal-envelope"]').count() === 1, 'A "View the Gift Reveal again" replays from 1/4 (envelope)');
  ok(page.errors.length === 0, `A no page errors (${page.errors.join(' | ')})`);
  await ctx.close();
}

// ─── B. Later visit: opened -> static page directly; ?replay=1 -> 1/4 ───────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('opened');
  ok(await stageOf(page) === '4', 'B later visit opens 4/4 directly');
  await ctx.close();
  const r = await open('opened', { query: '?replay=1' });
  ok(await stageOf(r.page) === '1', 'B ?replay=1 starts the Reveal at 1/4');
  await r.ctx.close();
}

// ─── C. EN Offer, no video, long names + long message at 320px ──────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('o1', { width: 320 });
  await page.getByText('A WARM CHRISTMAS WISH').waitFor({ timeout: 10000 }).catch(() => {}); // the teaser renders after its fetch
  const b = await page.textContent('body');
  ok(b.includes('A WARM CHRISTMAS WISH') && b.includes('This Christmas,') && b.includes('For Maximiliaan'), 'C EN occasion copy (purchase locale)');
  ok(await noHScroll(page), 'C 320px 1/4: no horizontal overflow with a long name');
  await page.screenshot({ path: `${SHOTS}/c-320-stage1.png` });
  await openCard(page);
  ok(!(await page.isVisible('[data-testid="reveal-video-stamp"]')), 'C no video -> no stamp');
  ok(await noHScroll(page), 'C 320px 2/4: no horizontal overflow');
  const sc = await page.$eval('[data-testid="reveal-message"]', (el) => { const box = el.parentElement; return box.scrollHeight > box.clientHeight; });
  ok(sc, 'C long message scrolls inside the postcard');
  await page.screenshot({ path: `${SHOTS}/c-320-stage2.png` });
  await toBox(page);
  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 12000 });
  const b4 = await page.textContent('[data-testid="reveal-stage-4"]');
  ok(b4.includes('Surprise') && !b4.includes('Chosen for You') && b4.includes('Lunch for 2') && b4.includes('Valid until 1 December 2028'), 'C 4/4 Offer type + title + real expiry (EN)');
  ok(await page.locator('[data-testid="reveal-stage-4"] [data-testid="voucher-front-reference"]').count() === 0 && !/Worth|value €|t\.w\.v\./.test(b4), 'C 4/4 the recipient\'s voucher carries no value');
  ok(await noHScroll(page), 'C 320px 4/4: no horizontal overflow');
  await page.screenshot({ path: `${SHOTS}/c-320-stage4.png`, fullPage: true });
  await ctx.close();
}

// ─── D. Reduced motion: no spin, straight to the still page ─────────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('v1', { reducedMotion: 'reduce', query: '?replay=1' });
  await toBox(page);
  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 3000 });
  ok(true, 'D reduced motion lands on 4/4 without the spin');
  await ctx.close();
}

// ─── E. Skip (keyboard) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('v1', { query: '?replay=1' });
  await toBox(page);
  await page.waitForSelector('[data-testid="reveal-skip"]', { state: 'attached' });
  await page.focus('[data-testid="reveal-skip"]');
  ok(await page.isVisible('[data-testid="reveal-skip"]'), 'E skip becomes visible on keyboard focus');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 3000 });
  ok(true, 'E skip lands on 4/4');
  await ctx.close();
}

// ─── F. Gift fails to load at the box -> page 4 with retry, never a different Gift ──────────────────────────────────────────────────
{
  const { ctx, page } = await open('vfail');
  await toBox(page);
  await page.waitForSelector('[data-testid="reveal-stage-4-error"]', { timeout: 5000 });
  ok(true, 'F load failure -> page 4 retry, no spin about nothing');
  await ctx.close();
}

// ─── G. Partly used Value: balance; self-purchase keeps its own page ────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open('partly');
  await page.waitForSelector('[data-testid="reveal-amount"]');
  const a = await page.textContent('[data-testid="reveal-amount"]');
  ok(a.includes('Saldo') && /10/.test(a) && /25/.test(a) && a.includes('Deels gebruikt'), `G partly used: balance of value (${a.trim()})`);
  await ctx.close();
  const s = await open('self');
  await s.page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 10000 }).catch(() => {});
  ok(!!(await s.page.$('[data-testid="gift-reveal-v10"]')), 'G V16: a purchase for yourself gets the same Reveal (self wording, see verify-reveal-v16.mjs)');
  await s.ctx.close();
}

// ─── H. Self Receive Surprise with "Toon waarde op de cadeaubon" on: the purchaser's own voucher shows the t.w.v. ───────────────────
{
  const { ctx, page } = await open('selfo');
  await page.waitForSelector('[data-testid="reveal-static-voucher"] .lg-card', { timeout: 20000 }).catch(() => {});
  const ref = await page.locator('[data-testid="reveal-static-voucher"] [data-testid="voucher-front-reference"]').allInnerTexts();
  ok(ref.length === 1 && /95/.test(ref[0]), `H Self Receive purchaser: t.w.v. on the voucher (${JSON.stringify(ref)})`);
  await page.locator('[data-testid="reveal-static-voucher"] .lg-card').first().screenshot({ path: `${SHOTS}/h-self-surprise-value.png` }).catch(() => {});
  await ctx.close();
}

await browser.close();
api.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
