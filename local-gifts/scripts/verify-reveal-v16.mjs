// Gift Reveal 2.0 V16 delta (client pack 17 Nov 2026, D01-D07) in a real browser, NL + EN, Chromium / Firefox (ENGINE=firefox).
// Production build (default :3200, APP=...). Every API call is answered inside the browser (Playwright route); nothing leaves localhost.
//   APP=http://localhost:3200 node scripts/verify-reveal-v16.mjs          WIDTHS=375,390,430 (default)
import { mkdirSync, readFileSync } from 'node:fs';
import { engine, ctxOptions, ENGINE } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3200';
const SHOTS = process.env.SHOTS || `/tmp/reveal-v16-shots-${ENGINE}`;
const VIDEO_FILE = process.env.REVEAL_VIDEO || new URL('../../../../CLient /Nov 17/LocalGifts_Gift_Reveal_2.0_V16_ONLY_CHANGES_FAIZAN/LocalGifts_Gift_Reveal_V16_Delta_Only/03_APPROVED_V16_REAL_REVEAL_RECORDING.mp4', import.meta.url);
const VIDEO = readFileSync(VIDEO_FILE);
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const occ = (key, icon, nl, en, name) => ({
  key, content_version: 1, name, icon_asset: icon, icon_accent: '#E92720', icon_background: '#FFF3F2',
  copy: { nl: { overline: nl[0], headline_black: nl[1], headline_accent: nl[2], preview_label: nl[3], preview_text: nl[4], icon_alt: 'icoon' }, en: { overline: en[0], headline_black: en[1], headline_accent: en[2], preview_label: en[3], preview_text: en[4], icon_alt: 'icon' } },
});
const BDAY = occ('occasion.verjaardag', '13_verjaardag.svg', ['JOUW DAG', 'Vandaag draait', 'alles om jou', 'HIEP HIEP HOERA', 'Kaarsjes uit. Nieuwsgierigheid aan.'], ['YOUR DAY', 'Today is', 'all about you', 'HAPPY BIRTHDAY', 'Candles out. Curiosity on.'], { nl: 'Verjaardag', en: 'Birthday' });
const LONG = 'Maximiliaan-Alexander van der Westhuizen-Oppenheimer';
const MSG = 'Lieve Mark,\n\nGefeliciteerd met je verjaardag! Ik wilde je iets geven waar je écht van geniet.\n\nLiefs, Sophie';
const FULL_V = { type: 'value', value_cents: 2500, balance_cents: 2500, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Zandvoort' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
  voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Bistro Noor', city: 'Zandvoort', slogan_nl: 'Goed eten brengt mensen samen.', original_cents: 2500, remaining_cents: 2500, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-TEST', gift_code: 'ABCD-EFGH' } };
const base = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: MSG, video_message_url: null, occasion: 'Birthday', occasion_reveal: BDAY, opened: false, locale: 'nl' };
const GIFTS = {
  vid: { teaser: { ...base, video_message_url: 'http://localhost:3001/video.mp4' }, full: FULL_V },
  novid: { teaser: { ...base }, full: FULL_V },
  en: { teaser: { ...base, sender_name: 'Anna', recipient_name: LONG, personal_message: 'Merry Christmas! '.repeat(30), locale: 'en' }, full: FULL_V },
  self: { teaser: { ...base, is_gift: false, sender_name: 'Me Myself', recipient_name: null, personal_message: null }, full: FULL_V },
  selfen: { teaser: { ...base, is_gift: false, sender_name: 'Me Myself', recipient_name: null, personal_message: null, locale: 'en' }, full: FULL_V },
  opened: { teaser: { ...base, opened: true }, full: FULL_V },
};

// Checkout preview stubs (sender side, D06)
const GIFT = { id: 'g-multi', type: 'value', status: 'published', availability_state: 'live', title_nl: 'Cadeautegoed', title_en: 'Gift Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000], flexible_markup_cents: 0, validity_days: 730, images: [], inclusions: [], location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } } };
const OCC_ROW = { key: 'occasion.verjaardag', value: 'Birthday', label_nl: 'Verjaardag', label_en: 'Birthday', category_key: 'c', icon_asset: '13_verjaardag.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: 1, is_default: false, copy: BDAY.copy };
const GENERAL = { ...OCC_ROW, key: 'occasion.general', value: 'Any occasion', label_nl: 'Universeel', label_en: 'Any occasion', shortcut_rank: null, is_default: true };

const browser = await engine.launch();

async function context({ width = 390, height = 844, reducedMotion = 'no-preference', locale = null } = {}) {
  const ctx = await browser.newContext(ctxOptions(width, height, { reducedMotion }));
  await ctx.addInitScript((l) => { sessionStorage.setItem('lg-intro-seen', '1'); if (l) localStorage.setItem('lg_locale', l); }, locale);
  const hits = { full: 0 };
  let intent = null;
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/video.mp4') return route.fulfill({ status: 200, contentType: 'video/mp4', headers: { 'access-control-allow-origin': '*' }, body: VIDEO });
      let m = p.match(/^\/api\/lg\/reveal\/([a-z]+)\/teaser$/);
      if (m) return GIFTS[m[1]] ? json(GIFTS[m[1]].teaser) : json({ error: 'x' }, 404);
      m = p.match(/^\/api\/lg\/reveal\/([a-z]+)$/);
      if (m) { hits.full += 1; const g = GIFTS[m[1]]; return json({ ...g.teaser, ...g.full, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false }); }
      if (p === '/api/lg/gifts/g-multi') return json(GIFT);
      if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: [GENERAL, OCC_ROW], categories: [] });
      if (p === '/api/lg/checkout/intent' && req.method() === 'POST') {
        const b = req.postDataJSON() ?? {};
        intent = { intent_id: 'int-1', status: 'open', gift_id: 'g-multi', is_gift: true, delivery_mode: 'now', selected_value_cents: b.selected_value_cents ?? 2500, amount_cents: 2500, gift_amount_cents: 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale: b.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: null };
        return json(intent, 201);
      }
      if (p === '/api/lg/checkout/intent/int-1') { if (req.method() === 'PATCH') { const { gift_id: _g, ...rest } = req.postDataJSON() ?? {}; intent = { ...intent, ...rest }; } return json(intent); }
      if (p.startsWith('/api/lg/cms')) return json({});
      if (p === '/api/business/me') return json({ error: 'x' }, 401);
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page, hits };
}
const stage = (page) => page.getAttribute('[data-testid="gift-reveal-v10"]', 'data-stage');
const attr = (page, sel, a) => page.locator(sel).first().getAttribute(a).catch(() => null);
const waitAttr = (page, sel, a, v, timeout = 20000) => page.waitForFunction(([s, aa, vv]) => document.querySelector(s)?.getAttribute(aa) === vv, [sel, a, v], { timeout }).then(() => true, () => false);
const srText = (page, testId) => page.locator(`[data-testid="${testId}"] .sr-only`).first().textContent();

/** Records the scene: phases, whether typing was ever partial, and the card element's identity across envelope -> card. */
async function recordScene(page) {
  await page.evaluate(() => {
    window.__rec = { phases: [], frontPartial: false, backPartial: false, sameCard: true, whiteFrame: false };
    const card0 = document.querySelector('[data-testid="reveal-card"]');
    const tick = () => {
      const scene = document.querySelector('[data-testid="reveal-card-scene"]');
      if (scene) {
        const ph = scene.dataset.phase; const r = window.__rec;
        if (r.phases[r.phases.length - 1] !== ph) r.phases.push(ph);
        const card = document.querySelector('[data-testid="reveal-card"]');
        if (card && card0 && card !== card0) r.sameCard = false;
        if (!card) r.whiteFrame = true;
        const f = document.querySelector('[data-testid="reveal-front-text"]');
        if (f?.dataset.typed === 'typing' && f.querySelector('[aria-hidden="true"]')?.textContent.length > 0) r.frontPartial = true;
        const b = document.querySelector('[data-testid="reveal-message"]');
        if (b?.dataset.typed === 'typing' && b.querySelector('[aria-hidden="true"]')?.textContent.length > 0) r.backPartial = true;
      }
      if (window.__recOn !== false) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Samples the box: phase sequence, turns, how long the false stop held, lid vs. voucher overlap while the voucher rises. */
async function recordBox(page) {
  return page.evaluate(async () => {
    const out = { phases: [], maxTurns: 0, stopHeldMs: 0, stopAngle: null, overlap: false, confetti: false, lidOpen: false, voucherVisible: false };
    let stopStart = null;
    await new Promise((resolve) => {
      const t0 = performance.now();
      const step = () => {
        const st = document.querySelector('[data-testid="reveal-stage-3"]');
        if (!st) { resolve(); return; }
        const ph = st.dataset.phase;
        if (out.phases[out.phases.length - 1] !== ph) out.phases.push(ph);
        const box = document.querySelector('[data-testid="reveal-box"]');
        out.maxTurns = Math.max(out.maxTurns, Number(box?.dataset.turns ?? 0));
        if (ph === 'stopped') { if (stopStart == null) { stopStart = performance.now(); out.stopAngle = box?.dataset.angle; } out.stopHeldMs = performance.now() - stopStart; }
        if (document.querySelector('[data-testid="reveal-confetti"]')) out.confetti = true;
        const lid = document.querySelector('[data-testid="reveal-lid"]');
        if (lid?.classList.contains('lgr-lid--open')) out.lidOpen = true;
        if (ph === 'rising' || ph === 'exit') {
          const v = document.querySelector('[data-testid="reveal-rising-voucher"]')?.getBoundingClientRect();
          const l = lid?.getBoundingClientRect();
          const lidOpacity = lid ? Number(getComputedStyle(lid).opacity) : 0;
          if (v && v.height > 10) out.voucherVisible = true;
          if (v && l && lidOpacity > 0.15) {
            const ix = Math.min(v.right, l.right) - Math.max(v.left, l.left); const iy = Math.min(v.bottom, l.bottom) - Math.max(v.top, l.top);
            if (ix > 4 && iy > 4) out.overlap = true;
          }
        }
        if (performance.now() - t0 > 20000) { resolve(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return out;
  });
}

const WIDTHS = (process.env.WIDTHS || '375,390,430').split(',').map(Number);

// ─── A. Full journey with a video (NL): envelope -> same card -> typed front -> turn -> typed back -> ask -> watch -> box -> Gift ──
for (const width of WIDTHS) {
  const tag = `A ${width}px nl`;
  const { ctx, page, hits } = await context({ width });
  await page.goto(`${APP}/gifts/reveal/vid`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  await recordScene(page);
  ok(await stage(page) === '1', `${tag} first opening starts on slide 1 (envelope)`);
  // V9 section 13 (3 Dec 2026): the cream Gift envelope with bow + round seal, "Een cadeau voor jou" + "Van [naam]", one icon, no hearts
  ok((await page.textContent('[data-testid="reveal-envelope-title"]')).trim() === 'Een cadeau voor jou', `${tag} envelope "Een cadeau voor jou"`);
  ok((await page.textContent('[data-testid="reveal-envelope-from"]')).trim() === 'Van Sophie', `${tag} envelope "Van Sophie"`);
  ok(await attr(page, '[data-testid="reveal-envelope"]', 'data-variant') === 'gift' && await page.locator('[data-testid="reveal-envelope-bow"]').count() === 1, `${tag} Gift envelope with bow`);
  ok(await page.locator('[data-testid="reveal-envelope-icon"]').count() === 1 && await page.locator('[data-testid="reveal-envelope"] .lucide-heart').count() === 0, `${tag} envelope: one icon, no hearts`);
  ok(!/Bistro Noor|€\s?25|Gefeliciteerd met je verjaardag/.test(await page.content()), `${tag} slide 1 never contains the business, value or private message (not even in markup)`);
  await page.waitForTimeout(300);
  ok(await attr(page, '[data-testid="reveal-card-scene"]', 'data-phase') === 'closed', `${tag} closed envelope is visible before opening`);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a1-envelope-closed.png` });
  await page.waitForTimeout(1500);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a2-envelope-open.png` });
  await page.waitForTimeout(700);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a3-card-rising.png` });
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 8000), `${tag} the card reaches slide 2 without a tap`);
  ok(await page.locator('[data-testid="reveal-envelope"]').count() === 0, `${tag} envelope gone once the card stands`);
  if (width === 390) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/a4-front-typing.png` }); }
  ok(await waitAttr(page, '[data-testid="reveal-front-text"]', 'data-typed', 'done', 8000), `${tag} front text finishes typing`);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a5-front-typed.png` });
  const t0 = Date.now();
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-side', 'back', 5000), `${tag} the same card turns on its own after the hold`);
  const held = Date.now() - t0;
  ok(held >= 1500 && held <= 3500, `${tag} front held ~2 s before turning (${held} ms)`);
  ok(await waitAttr(page, '[data-testid="reveal-message"]', 'data-typed', 'done', 12000), `${tag} back message finishes typing`);
  const rec = await page.evaluate(() => { window.__recOn = false; return window.__rec; });
  ok(['closed', 'flap', 'rising', 'away', 'settle', 'card'].every((p) => rec.phases.includes(p)), `${tag} envelope sequence closed -> flap -> rising -> away -> settle -> card (${rec.phases.join('>')})`);
  ok(rec.sameCard, `${tag} it is the very same card element from envelope to reverse`);
  ok(!rec.whiteFrame, `${tag} no frame without the card (no white flash / teleport)`);
  ok(rec.frontPartial, `${tag} front text was typed character by character`);
  ok(rec.backPartial, `${tag} personal message was typed character by character`);
  ok((await srText(page, 'reveal-message')).includes('Liefs, Sophie'), `${tag} back shows the real message`);
  ok(await page.isVisible('[data-testid="reveal-video-stamp"]'), `${tag} video stamp shown (video exists)`);
  const fam = await page.$eval('[data-testid="reveal-message"]', (el) => getComputedStyle(el).fontFamily);
  ok(fam.includes('LG Handwriting'), `${tag} message keeps the handwriting font`);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a6-back-typed.png` });
  await page.waitForTimeout(3500);
  ok(await stage(page) === '2', `${tag} no forced progression after the message is typed`);
  ok((hits.full ?? 0) === 0, `${tag} the Gift itself has not been requested during slides 1-2`);
  // CTA reachable without cut-off
  const cta = await page.locator('[data-testid="reveal-unwrap"]').boundingBox();
  const vh = page.viewportSize().height;
  ok(cta && cta.y + cta.height <= vh + 1, `${tag} "Pak mijn cadeau uit" fully on screen (${cta && Math.round(cta.y + cta.height)} <= ${vh})`);
  ok((await page.textContent('[data-testid="reveal-unwrap"]')).includes('Pak mijn cadeau uit'), `${tag} red CTA "Pak mijn cadeau uit"`);

  // back navigation keeps texts; "Volgende" on the returned front; no retyping
  await page.click('[data-testid="reveal-view-front"]');
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-side', 'front', 3000), `${tag} "Bekijk voorkant" turns the card back`);
  ok(await attr(page, '[data-testid="reveal-front-text"]', 'data-typed') === 'done', `${tag} front text kept (not retyped)`);
  ok(await page.isVisible('[data-testid="reveal-next"]') && (await page.textContent('[data-testid="reveal-next"]')).includes('Volgende'), `${tag} returned front shows "Volgende"`);
  await page.waitForTimeout(2800);
  ok(await attr(page, '[data-testid="reveal-card-scene"]', 'data-side') === 'front', `${tag} returned front does not turn by itself`);
  await page.click('[data-testid="reveal-next"]');
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-side', 'back', 3000), `${tag} "Volgende" turns to the back`);
  ok(await attr(page, '[data-testid="reveal-message"]', 'data-typed') === 'done', `${tag} message kept (not retyped)`);

  // D03: video not watched -> question once -> watch -> back on the card -> unwrap goes straight to the box
  await page.waitForTimeout(950);
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await page.isVisible('[data-testid="reveal-video-ask"]'), `${tag} unwatched video -> "Heb je de videoboodschap ook gezien?"`);
  ok((await page.textContent('[data-testid="reveal-video-ask"]')).includes('Heb je de videoboodschap ook gezien?'), `${tag} question copy`);
  if (width === 390) await page.screenshot({ path: `${SHOTS}/a7-video-ask.png` });
  await page.click('[data-testid="reveal-video-ask-watch"]');
  await page.waitForSelector('[role="dialog"] video', { timeout: 5000 }).catch(() => {});
  ok(await page.locator('[role="dialog"] video').count() === 1, `${tag} "Toon video" opens the real video player`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  ok(await stage(page) === '2' && await attr(page, '[data-testid="reveal-card-scene"]', 'data-side') === 'back', `${tag} after the video: back on the same card`);
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await page.locator('[data-testid="reveal-video-ask"]').count() === 0, `${tag} watched -> no second question`);
  await page.waitForSelector('[data-testid="reveal-stage-3"]', { timeout: 5000 });
  const box = await recordBox(page);
  ok(box.maxTurns === 21, `${tag} box: 21 turns (${box.maxTurns})`);
  ok(box.phases.join('>').startsWith('spinning>stopped>beat>faceon>open>rising') || box.phases.join('>').includes('spinning>stopped>beat'), `${tag} box phases ${box.phases.join('>')}`);
  ok(box.stopAngle === '7200.00' && box.stopHeldMs >= 700, `${tag} deliberate false stop after turn 20 (${box.stopAngle}, held ${Math.round(box.stopHeldMs)} ms)`);
  ok(box.lidOpen && box.confetti, `${tag} lid lifts and a short confetti plays`);
  ok(box.voucherVisible && !box.overlap, `${tag} voucher rises unobstructed (lid never over it)`);
  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 8000 });
  ok(await stage(page) === '4', `${tag} lands on the Gift page`);
  ok((await page.textContent('[data-testid="reveal-business"]')).includes('Bistro Noor'), `${tag} actual Gift data on page 4`);
  ok(page.errors.length === 0, `${tag} no page errors ${page.errors.join(' | ')}`);
  await ctx.close();
}

// ─── B. Video exists, recipient skips: "Ga door en open cadeau" goes straight to the box ─────────────────────────────────────────────
{
  const tag = 'B skip';
  const { ctx, page } = await context();
  await page.goto(`${APP}/gifts/reveal/vid`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  await page.click('[data-testid="reveal-envelope"]'); // tapping the envelope opens it at once
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 3000), `${tag} tapping the envelope jumps to the card`);
  await page.click('[data-testid="reveal-flip-card"]'); // the discreet "Draai kaart om" turns early
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-side', 'back', 3000), `${tag} "Draai kaart om" turns the card early`);
  await page.click('[data-testid="reveal-card-flip"]'); // a tap on the card finishes the typing
  ok(await waitAttr(page, '[data-testid="reveal-message"]', 'data-typed', 'done', 3000), `${tag} tap on the card completes the message`);
  await page.waitForTimeout(400);
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await page.isVisible('[data-testid="reveal-video-ask"]'), `${tag} question shown`);
  await page.click('[data-testid="reveal-video-ask-continue"]');
  ok(await page.waitForSelector('[data-testid="reveal-stage-3"]', { timeout: 3000 }).then(() => true, () => false), `${tag} "Ga door en open cadeau" goes to the box`);
  ok(page.errors.length === 0, `${tag} no page errors`);
  await ctx.close();
}

// ─── C. Video already watched via the stamp: no question ───────────────────────────────────────────────────────────────────────────
{
  const tag = 'C watched';
  const { ctx, page } = await context();
  await page.goto(`${APP}/gifts/reveal/vid`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  await page.click('[data-testid="reveal-envelope"]');
  await page.click('[data-testid="reveal-flip-card"]');
  await page.click('[data-testid="reveal-card-flip"]');
  await page.waitForTimeout(900);
  await page.click('[data-testid="reveal-video-stamp"]');
  await page.waitForSelector('[role="dialog"] video', { timeout: 5000 }).catch(() => {});
  ok(await page.locator('[role="dialog"] video').count() === 1, `${tag} stamp plays the video`);
  await page.keyboard.press('Escape');
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await page.locator('[data-testid="reveal-video-ask"]').count() === 0, `${tag} no question after watching`);
  ok(await page.waitForSelector('[data-testid="reveal-stage-3"]', { timeout: 3000 }).then(() => true, () => false), `${tag} straight to the box`);
  // a reload keeps the watched state and lands on the still Gift page (never a second spin)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 20000 });
  ok(await stage(page) === '4', `${tag} reload during/after the box opens the Gift page`);
  ok(page.errors.length === 0, `${tag} no page errors`);
  await ctx.close();
}

// ─── D. No video, EN, long name / long message: no stamp, no question ──────────────────────────────────────────────────────────────
{
  const tag = 'D no video en';
  const { ctx, page } = await context({ width: 375, height: 667 });
  await page.goto(`${APP}/gifts/reveal/en`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  ok((await page.textContent('[data-testid="reveal-envelope-title"]')).trim() === 'A gift for you' && (await page.textContent('[data-testid="reveal-envelope-from"]')).trim() === 'From Anna', `${tag} envelope "A gift for you" / "From Anna"`);
  const envBox = await page.locator('[data-testid="reveal-envelope-from"]').boundingBox();
  ok(envBox && envBox.x >= 0 && envBox.x + envBox.width <= 376, `${tag} sender line stays inside the envelope`);
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 8000), `${tag} card reached`);
  ok((await page.textContent('[data-testid="reveal-flip-card"]')).includes('Flip card'), `${tag} EN "Flip card"`);
  await page.click('[data-testid="reveal-flip-card"]');
  await page.click('[data-testid="reveal-card-flip"]');
  await page.waitForTimeout(950);
  ok(await page.locator('[data-testid="reveal-video-stamp"]').count() === 0, `${tag} no stamp without a video`);
  ok((await page.textContent('[data-testid="reveal-unwrap"]')).includes('Unwrap my gift'), `${tag} EN CTA "Unwrap my gift"`);
  const cta = await page.locator('[data-testid="reveal-unwrap"]').boundingBox();
  ok(cta && cta.y + cta.height <= 667 + 1, `${tag} 375x667: CTA not cut off with a long message (${cta && Math.round(cta.y + cta.height)})`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
  await page.screenshot({ path: `${SHOTS}/d-375x667-back-en.png` });
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await page.locator('[data-testid="reveal-video-ask"]').count() === 0, `${tag} no question without a video`);
  ok(await page.waitForSelector('[data-testid="reveal-stage-3"]', { timeout: 3000 }).then(() => true, () => false), `${tag} straight to the box`);
  await page.waitForSelector('[data-testid="reveal-stage-3"][data-phase="stopped"]', { timeout: 10000 }).catch(() => {});
  await page.screenshot({ path: `${SHOTS}/d-box-false-stop.png` });
  await page.waitForSelector('[data-testid="reveal-stage-3"][data-phase="rising"]', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SHOTS}/d-box-rising.png` });
  ok(page.errors.length === 0, `${tag} no page errors`);
  await ctx.close();
}

// ─── E. For yourself (NL + EN): same Reveal, automatic wording, never a sender, never a fake note ──────────────────────────────────
for (const [token, loc] of [['self', 'nl'], ['selfen', 'en']]) {
  const tag = `E self ${loc}`;
  const { ctx, page } = await context();
  await page.goto(`${APP}/gifts/reveal/${token}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  ok(await page.locator('[data-testid="gift-reveal-v10"]').count() === 1, `${tag} self-gift uses the same V16 Reveal`);
  const to = (await page.textContent('[data-testid="reveal-envelope-title"]')).trim();
  const from = await page.locator('[data-testid="reveal-envelope-from"]').count();
  ok(to === (loc === 'nl' ? 'Een cadeau voor jezelf' : 'A gift to yourself') && from === 0, `${tag} envelope "${to}", no sender line`);
  ok(!(await page.content()).includes('Me Myself'), `${tag} no invented sender anywhere (not even the buyer name)`);
  await page.click('[data-testid="reveal-envelope"]');
  await page.waitForTimeout(200);
  ok((await srText(page, 'reveal-front-text')).includes(loc === 'nl' ? 'Omdat jij het verdient.' : 'Because you deserve it.'), `${tag} automatic self-gift front`);
  await page.click('[data-testid="reveal-flip-card"]');
  await page.click('[data-testid="reveal-card-flip"]');
  const note = await srText(page, 'reveal-message');
  ok(!/Liefs|Love|Sophie/.test(note) && note.includes(loc === 'nl' ? 'Geniet ervan' : 'Enjoy it'), `${tag} back: automatic wording, no signed note`);
  if (loc === 'nl') await page.screenshot({ path: `${SHOTS}/e-self-back.png` });
  await page.waitForTimeout(950);
  await page.click('[data-testid="reveal-unwrap"]');
  await page.waitForSelector('[data-testid="reveal-stage-4"]', { timeout: 15000 });
  ok((await page.textContent('[data-testid="reveal-stage-4"]')).includes(loc === 'nl' ? 'Door jou uitgekozen.' : 'Chosen by you.'), `${tag} Gift page: "chosen by you"`);
  ok(page.errors.length === 0, `${tag} no page errors`);
  await ctx.close();
}

// ─── F. Later visit opens the Gift page; replay plays the envelope again. G. Reduced motion: no typing, instant turn ──────────────
{
  const { ctx, page } = await context();
  await page.goto(`${APP}/gifts/reveal/opened`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 20000 });
  ok(await stage(page) === '4', 'F opened Gift -> page 4 directly');
  await page.waitForSelector('[data-testid="reveal-replay"]');
  await page.click('[data-testid="reveal-replay"]');
  ok(await page.locator('[data-testid="reveal-envelope"]').count() === 1, 'F replay starts at the envelope');
  ok(page.errors.length === 0, 'F no page errors');
  await ctx.close();
}
{
  const { ctx, page } = await context({ reducedMotion: 'reduce' });
  await page.goto(`${APP}/gifts/reveal/novid`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 20000 });
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 2500), 'G reduced motion: card within ~0.5 s');
  ok(await attr(page, '[data-testid="reveal-front-text"]', 'data-typed') === 'done', 'G reduced motion: front shown whole (no typing)');
  ok(page.errors.length === 0, 'G no page errors');
  await ctx.close();
}

// ─── H. Reload on slide 2 resumes the card (no second envelope) ────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await context();
  await page.goto(`${APP}/gifts/reveal/novid`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="reveal-envelope"]', { timeout: 20000 });
  await page.click('[data-testid="reveal-envelope"]');
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="gift-reveal-v10"]', { timeout: 20000 });
  ok(await stage(page) === '2' && await page.locator('[data-testid="reveal-envelope"]').count() === 0, 'H reload on the card resumes the card');
  await ctx.close();
}

// ─── P. Sender preview (D06): four slides, envelope + card in the preview, per-slide edit actions, full run ───────────────────────
for (const locale of ['nl', 'en']) {
  const tag = `P preview ${locale}`;
  const { ctx, page } = await context({ width: 390, locale });
  await page.goto(`${APP}/checkout/g-multi/personalise/now?amount=2500`, { waitUntil: 'domcontentloaded' });
  await page.locator('#recipientName').waitFor({ timeout: 20000 });
  await page.fill('#recipientName', 'Mark');
  await page.fill('#recipientEmail', 'ontvanger@example.invalid');
  await page.fill('#recipientEmailConfirm', 'ontvanger@example.invalid');
  await page.getByRole('button', { name: locale === 'nl' ? /^Doorgaan/ : /^Continue/ }).last().click();
  // Gift Flow V4.4 (18 Nov): the preview opens from the card editor's Kaart tab ("Bekijk volledig"); the message is edited on the card.
  await page.getByTestId('card-tab-card').waitFor({ timeout: 15000 });
  await page.getByTestId('card-tab-card').click();
  await page.getByTestId('card-edit').click();
  await page.fill('#personalMessage', 'Fijne verjaardag!');
  await page.getByTestId('card-edit-save').click();
  const row = page.getByTestId('card-view-full');
  await row.click();
  await page.getByTestId('reveal-preview-overlay').waitFor();
  ok(await page.locator('[data-testid="reveal-preview-overlay"] [data-testid="reveal-envelope"]').count() === 1, `${tag} slide 1 shows the envelope`);
  ok(await page.getByTestId('reveal-preview-action-occasion').count() === 1, `${tag} slide 1: change occasion`);
  ok(await waitAttr(page, '[data-testid="gift-reveal-preview"]', 'data-slide', '2', 8000), `${tag} envelope hands over to slide 2 (card)`);
  ok(await page.getByTestId('reveal-preview-action-message').count() === 1 && await page.getByTestId('reveal-preview-action-video').count() === 1, `${tag} slide 2: edit message + video`);
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-side', 'back', 10000), `${tag} card turns in the preview`);
  ok(await waitAttr(page, '[data-testid="reveal-message"]', 'data-typed', 'done', 8000) && (await srText(page, 'reveal-message')).includes('Fijne verjaardag!'), `${tag} preview types the real message`);
  if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/p-preview-back.png` });
  await page.getByTestId('reveal-preview-tab-3').click();
  ok(await page.getByTestId('reveal-preview-action-gift').count() === 0, `${tag} slide 3: no edit button (answer 5)`);
  await page.getByTestId('reveal-preview-tab-4').click();
  ok(await page.getByTestId('reveal-preview-action-gift').count() === 0 && await page.getByTestId('reveal-preview-full').count() === 1, `${tag} slide 4: no edit button, View full stays (answer 5)`);
  await page.getByTestId('reveal-preview-tab-1').click();
  ok(await page.locator('[data-testid="reveal-preview-overlay"] [data-testid="reveal-envelope"]').count() === 1, `${tag} tab 1 again replays the envelope`);
  // full run: envelope -> card -> unwrap -> box -> slide 4
  await page.getByTestId('reveal-preview-full').click();
  ok(await page.locator('[data-testid="reveal-preview-overlay"] [data-testid="reveal-envelope"]').count() === 1, `${tag} "View full" starts at the envelope`);
  await waitAttr(page, '[data-testid="gift-reveal-preview"]', 'data-slide', '2', 8000);
  await page.click('[data-testid="reveal-flip-card"]');
  await page.click('[data-testid="reveal-card-flip"]');
  await page.waitForTimeout(950);
  await page.click('[data-testid="reveal-unwrap"]');
  ok(await waitAttr(page, '[data-testid="gift-reveal-preview"]', 'data-slide', '4', 15000), `${tag} full run plays the box and ends on slide 4`);
  // edit message goes back to the existing field
  await page.getByTestId('reveal-preview-tab-2').click();
  await page.getByTestId('reveal-preview-action-message').click();
  await page.waitForTimeout(400);
  ok(await page.getByTestId('reveal-preview-overlay').count() === 0 && await page.evaluate(() => document.activeElement?.id === 'personalMessage'), `${tag} edit message returns to the existing message field`);
  ok(page.errors.length === 0, `${tag} no page errors ${page.errors.join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${ENGINE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
