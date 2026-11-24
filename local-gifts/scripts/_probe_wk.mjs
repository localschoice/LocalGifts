// Gift Flow V4.4 + V16 copy library (client packs 17-18 Nov 2026) in a real browser, NL + EN, phone widths. API mocked in-browser.
//   APP=http://localhost:3210 node scripts/verify-gift-flow-v44.mjs     (WIDTHS=375,390,430 default; ENGINE=firefox supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions, ENGINE } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || `/tmp/gift-flow-v44-shots-${ENGINE}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const occ = (key, value, nl, en, rank, copyNl, copyEn, isDefault = false) => ({
  key, value, label_nl: nl, label_en: en, category_key: 'c', icon_asset: '13_verjaardag.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: rank, is_default: isDefault,
  copy: {
    nl: { overline: 'JOUW DAG', headline_black: 'Vandaag draait', headline_accent: 'alles om jou', preview_label: copyNl[0], preview_text: copyNl[1], icon_alt: 'i' },
    en: { overline: 'YOUR DAY', headline_black: 'Today is', headline_accent: 'all about you', preview_label: copyEn[0], preview_text: copyEn[1], icon_alt: 'i' },
  },
});
const OCCS = [
  occ('occasion.general', 'Any occasion', 'Universeel', 'Any occasion', null, ['ZOMAAR', 'Iets voor jou'], ['JUST BECAUSE', 'Something for you'], true),
  occ('occasion.verjaardag', 'Birthday', 'Verjaardag', 'Birthday', 1, ['HIEP HIEP', 'Kaarsjes uit'], ['HAPPY BIRTHDAY', 'Candles out']),
  occ('occasion.bedankt', 'Thank you', 'Bedankt', 'Thank you', 2, ['DANK JE', 'Merci'], ['THANKS', 'Cheers']),
  occ('occasion.pasen', 'Easter', 'Pasen', 'Easter', 3, ['PASEN', 'Vrolijk Pasen'], ['EASTER', 'Happy Easter']),
];
const GIFT = { id: 'g-multi', type: 'value', status: 'published', availability_state: 'live', title_nl: 'Cadeautegoed', title_en: 'Gift Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000], flexible_markup_cents: 0, validity_days: 730, images: [], inclusions: [], location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } } };
const OFFER = { ...GIFT, id: 'offer1', type: 'offer', is_flexible_value: false, enabled_value_cents: null, price_cents: 5995, value_cents: null, home_delivery: { available: true, delivery_days: ['friday'], delivery_windows: [{ start: '17:00', end: '19:00' }], min_notice_hours: 24 } };
const FULL_V = { type: 'value', value_cents: 2500, balance_cents: 2500, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Haarlem' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
  voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Bistro Noor', city: 'Haarlem', slogan_nl: 'x', original_cents: 2500, remaining_cents: 2500, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-TEST', gift_code: 'ABCD-EFGH' } };
const F07 = { set_id: 'LG-F07', locale: 'nl', front: { kicker: 'JOUW VERJAARDAG', headline: ['Jij maakt', 'gewone dagen leuker'], accent: 'VANDAAG BEN JIJ AAN DE BEURT', closing: 'Gefeliciteerd!' }, back_suggestion: 'Gefeliciteerd! Op een jaar vol mooie momenten.', card_label: null, front_edited: false };
const baseTeaser = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: null, video_message_url: null, occasion: 'Birthday', occasion_reveal: { key: 'occasion.verjaardag', copy: OCCS[1].copy, name: { nl: 'Verjaardag', en: 'Birthday' }, icon_asset: '13_verjaardag.svg' }, opened: false, locale: 'nl' };
const REVEALS = {
  withcard: { ...baseTeaser, card_enabled: true, card_copy: F07, card_emoji: '\u{1F44A}\u{1F3FF}', card_display_name: 'Mama' },
  nocard: { ...baseTeaser, card_enabled: false, card_copy: F07, card_emoji: null, card_display_name: null },
};

const browser = await engine.launch();
async function open({ width, height = 844, locale }) {
  const ctx = await browser.newContext(ctxOptions(width, height));
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
  const st = { intent: null, writes: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (req.method() !== 'GET') st.writes.push({ m: req.method(), p, body: req.postDataJSON?.() ?? null });
      if (p === '/api/lg/gifts/g-multi') return json(GIFT);
      if (p === '/api/lg/gifts/offer1') return json(OFFER);
      if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCCS, categories: [] });
      if (p === '/api/lg/checkout/intent' && req.method() === 'POST') {
        const b = req.postDataJSON() ?? {};
        st.intent = { intent_id: 'int-1', status: 'open', gift_id: b.gift_id, is_gift: false, delivery_mode: 'now', selected_value_cents: b.selected_value_cents ?? null, amount_cents: 2500, gift_amount_cents: 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale: b.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: null, delivery_pc4: b.delivery_pc4 ?? null, card_enabled: true, card_copy: null };
        return json(st.intent, 201);
      }
      if (p === '/api/lg/checkout/intent/int-1') { if (req.method() === 'PATCH') { const { gift_id: _g, ...rest } = req.postDataJSON() ?? {}; st.intent = { ...st.intent, ...rest }; } return json(st.intent); }
      const rv = p.match(/^\/api\/lg\/reveal\/([a-z]+)(\/teaser)?$/);
      if (rv && REVEALS[rv[1]]) return json(rv[2] ? { ...REVEALS[rv[1]], locale } : { ...REVEALS[rv[1]], ...FULL_V, locale, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
      if (/\/delivery$/.test(p)) return json({ delivery: null });
      if (p.startsWith('/api/lg/cms')) return json({});
      if (p === '/api/business/me' || p === '/api/customer/me') return json({ error: 'x' }, 401);
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}
const lastPatch = (st) => st.writes.filter((w) => w.m === 'PATCH').at(-1)?.body ?? {};
const waitPatch = async (page, st, pred, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred(lastPatch(st))) return true; await page.waitForTimeout(100); } return false; };
const inView = (page, sel) => page.locator(sel).first().evaluate((el) => { el.scrollIntoView({ block: 'end' }); const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.height > 0; }).catch(() => false);


const { webkit } = await import('playwright');
const b2 = await webkit.launch({ executablePath: process.env.WK });
const ctx = await b2.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
await ctx.addInitScript(() => { localStorage.setItem('lg_locale', 'nl'); sessionStorage.setItem('lg-intro-seen', '1'); });
const st = { intent: null };
await ctx.route('**/*', async (route) => {
  const req = route.request(); const url = new URL(req.url());
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
  if (url.port === '3001') {
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/gifts/g-multi') return json(GIFT);
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCCS, categories: [] });
    if (p === '/api/lg/checkout/intent' && req.method() === 'POST') { st.intent = { intent_id: 'int-1', status: 'open', gift_id: 'g-multi', is_gift: false, delivery_mode: 'now', selected_value_cents: 2500, amount_cents: 2500, gift_amount_cents: 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale: 'nl', card_enabled: true, card_copy: null }; return json(st.intent, 201); }
    if (p === '/api/lg/checkout/intent/int-1') { if (req.method() === 'PATCH') { const { gift_id: _g, ...rest } = req.postDataJSON() ?? {}; st.intent = { ...st.intent, ...rest }; } return json(st.intent); }
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  }
  return url.hostname === 'localhost' ? route.continue() : route.abort();
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
await page.goto(APP + '/checkout/g-multi/personalise/now?amount=2500', { waitUntil: 'networkidle' });
await page.locator('#recipientName').fill('F'); await page.locator('#recipientEmail').fill('f@test.invalid'); await page.locator('#recipientEmailConfirm').fill('f@test.invalid');
await page.locator('[data-testid=checkout-continue]:visible').first().click();
await page.getByTestId('card-tab-card').click().catch(() => {});
await page.getByTestId('card-view-full').click();
await page.getByTestId('gift-reveal-preview').waitFor();
const seq = []; let renders = 0;
for (let i = 0; i < 20; i++) { await page.waitForTimeout(500); seq.push((await page.getByTestId('gift-reveal-preview').getAttribute('data-slide')) + ':' + (await page.locator('[data-testid=reveal-card-scene]').getAttribute('data-phase').catch(() => '-'))); }
console.log('webkit slide:phase', seq.join(' '));
console.log('fit', await page.getByTestId('reveal-preview-fit').getAttribute('data-scale'));
console.log('errors', errs.length, errs.slice(0, 5).join(' || '));
await page.screenshot({ path: process.env.SHOT });
await b2.close(); await browser.close();
