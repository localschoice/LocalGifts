// Gift page refinement (client brief 01, 30 Nov 2026), real browser, NL + EN, 320 / 390 / 1280 px, light + dark. Every API call is
// answered inside the browser; nothing leaves localhost. Covers:
//   01 smaller photo arrows + counter; type badge kept on the photo, no repeated type label, no pink amount panel, no price range,
//      compact amount buttons (light pink + red outline + check when selected); the one heart beside the title.
//   02 redemption + validity on one line without grey cards; one flat section (no borders / shadows / icon tiles, small red icons,
//      subtle dividers); only "Where to use" keeps a subtitle (the Gift's own modes); both accordions open; the business link works.
//   03 phone bar: both actions side by side (primary filled, secondary outline, no drop shadow), short ownership lines, sticky at the
//      bottom without covering the last row.
//   04 "Total to pay" prominent with "Including €x Gift service" under it, amounts follow the chosen amount and the markup (dynamic);
//      the ⓘ Gift service explanation (click / Enter / Space / Escape / outside tap, NL + EN); language switch, share button, both
//      purchase routes; no horizontal scroll, no page errors.
//   APP=http://localhost:3100 node scripts/verify-giftpage-30nov.mjs     (WIDTHS=320,390,1280 default; ENGINE / DEVICE supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/giftpage-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const IMG = ['/brand-pages/01/02_Verrassingsontbijt.webp', '/brand-pages/01/05_Culinaire_avond.webp'];
const LOC = { id: 'loc-1', name: 'Soulfood Originals', city: { name: 'Haarlem' }, active: true, availability_state: 'live', service_location: [] };
const base = { status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, location: LOC, inclusions: [], home_delivery: null };
const GIFTS = {
  // the brief's example: a Choice with €50 / €100, all four modes enabled for this Gift
  choice: { ...base, id: 'choice', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', price_cents: 5000, value_cents: 5000, is_flexible_value: true, enabled_value_cents: [5000, 10000], flexible_markup_cents: 0,
    usage_options: ['on_site', 'pickup', 'delivery', 'at_home'], offer_conditions_nl: 'Niet inwisselbaar voor geld.', offer_conditions_en: 'Not exchangeable for cash.' },
  // a markup changes what is paid: totals must follow it (never example values)
  markup: { ...base, id: 'markup', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000, 7500, 10000], flexible_markup_cents: 300, usage_options: ['pickup'] },
  surprise: { ...base, id: 'surprise', type: 'offer', title_nl: 'Proeverij voor twee', title_en: 'Tasting for two', price_cents: 4750, value_cents: null, images: IMG, usage_options: ['on_site'],
    inclusions: ['Vijf gerechten', 'Twee drankjes'], offer_conditions_nl: 'For 2 people. Reservation required.', offer_conditions_en: 'For 2 people. Reservation required.', description_nl: 'Vijf kleine gerechten.', description_en: 'Five small dishes.' },
};
const T = {
  nl: { choose: 'Kies een bedrag', typeC: 'Zelf kiezen', typeS: 'Verrassing', parts: 'In delen te besteden', valid: '2 jaar geldig', where: 'Waar te gebruiken', modes: 'In de zaak · Afhalen · Bezorging · Aan huis',
    terms: 'Alle voorwaarden', view: 'Bekijk Soulfood Originals', self: 'Zelf ontvangen', send: 'Cadeau versturen', selfHint: 'Jij beheert de Gift.', sendHint: 'De ontvanger beheert de Gift.',
    total: 'Totaal te betalen', incl: (fee) => `Inclusief ${fee} Gift service`, infoLabel: 'Wat is de Gift service?', info: 'De Gift service dekt de digitale levering van je Gift, de Gift Reveal en veilig online betalen.', retired: /Voor eigen gebruik|Je geeft de Gift aan een ander|Bekijk de voorwaarden van deze Gift|Adres, reviews en meer/ },
  en: { choose: 'Choose an amount', typeC: 'Choice', typeS: 'Surprise', parts: 'Spend in parts', valid: 'Valid 2 years', where: 'Where to use', modes: 'In store · Pickup · Delivery · At home',
    terms: 'All terms', view: 'View Soulfood Originals', self: 'Receive yourself', send: 'Send a Gift', selfHint: 'You manage the Gift.', sendHint: 'The recipient manages the Gift.',
    total: 'Total to pay', incl: (fee) => `Including ${fee} Gift service`, infoLabel: 'What is the Gift service?', info: 'The Gift service covers the digital delivery of your Gift, the Gift Reveal and secure online payment.', retired: /For personal use|You give the Gift to someone else|View the terms of this Gift|Address, reviews and more/ },
};

const browser = await engine.launch();
async function open({ width, locale, theme }) {
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
    // computed colours may come back as oklch(); a 1x1 canvas turns any CSS colour into [r, g, b, a]
    window.__rgba = (c) => { const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const x = cv.getContext('2d'); x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  }, { l: locale, th: theme });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    const g = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/);
    if (g && GIFTS[g[1]]) return json(GIFTS[g[1]]);
    if (/^\/api\/lg\/locations\/[^/]+\/menu$/.test(p)) return json({ formats: [], photo_menu: null, structured_menu: null });
    if (p === '/api/business/me') return json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => flat(await page.locator(sel).first().innerText().catch(() => ''));
const go = async (page, id, q = '') => { await page.goto(`${APP}/gift/${id}${q}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {}); await page.getByTestId('gift-title').waitFor({ timeout: 60000 }).catch(() => {}); };
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
// amounts compared by their digits (formatEuro's separator follows the browser's locale data): "€101,99" -> "10199"
const digits = (s) => String(s).replace(/\D/g, '');
const COLOR_PROPS = new Set(['backgroundColor', 'borderTopColor', 'color']);
const style = (page, sel, props) => page.locator(sel).first().evaluate((e, ps) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { ...Object.fromEntries(ps.map((p) => [p, cs[p]])), x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right }; }, props)
  .then(async (o) => { for (const k of Object.keys(o)) if (COLOR_PROPS.has(k)) o[k] = await page.evaluate((c) => window.__rgba(c), o[k]); return o; });
const rgbaOf = (page, c) => page.evaluate((x) => window.__rgba(x), c);
const transparent = (c) => c[3] === 0;
// dark mode (brief 1 Dec #12): small red text uses the same-hue AA red rgb(255,71,63); fills, borders and icons the official red rgb(211,0,20)
const reddish = (c) => c[3] > 0 && c[0] > 150 && c[0] - c[1] > 120 && c[0] - c[2] > 120;
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    const desktop = width >= 1024;
    for (const locale of ['nl', 'en']) {
      const L = T[locale]; const tag = `${theme} ${width}px ${locale}`;
      const { ctx, page, errs } = await open({ width, locale, theme });
      const bar = desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]';

      // ── 01 Choice: amounts, badge, heart ──
      await go(page, 'choice');
      ok(await page.evaluate(() => document.documentElement.classList.contains('dark')) === (theme === 'dark'), `${tag} theme applied`);
      ok((await txt(page, '[data-testid=gift-type-badge]')) === L.typeC, `${tag} type badge "${L.typeC}" kept on the image`);
      const count = (s) => (s.match(new RegExp(L.typeC, 'g')) ?? []).length;
      ok(count(await txt(page, 'main')) - count(await txt(page, '[data-testid=gift-hero]')) === 0, `${tag} "${L.typeC}" not repeated outside the image`);
      ok(await page.getByTestId('amount-range').count() === 0 && await page.locator('[data-testid=gift-price-type]').count() === 0, `${tag} no price range, no repeated type label`);
      ok((await txt(page, '[data-testid=voucher-amounts] h2')) === L.choose, `${tag} heading "${L.choose}" alone`);
      const panel = await style(page, '[data-testid=voucher-amounts]', ['backgroundColor', 'paddingLeft']);
      ok(transparent(panel.backgroundColor), `${tag} no pink amount panel (${panel.backgroundColor})`);
      ok(await page.locator('[data-testid=gift-merchant-row] [data-testid=gift-like]').count() === 1 && await page.locator('[data-testid=gift-like]').count() === 1 && await page.locator('[data-testid=gift-like] svg.lucide-heart').count() === 1, `${tag} the heart on the row below the photo, once (V3)`);
      const chips = page.locator('[data-testid=amount-chip]');
      ok(await chips.count() === 2, `${tag} two amount buttons`);
      const pageBg = await rgbaOf(page, await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
      const sel = await style(page, '[data-testid=amount-chip][aria-checked=true]', ['backgroundColor', 'borderTopColor', 'color']);
      const unsel = await style(page, '[data-testid=amount-chip][aria-checked=false]', ['backgroundColor', 'borderTopColor']);
      ok(!transparent(sel.backgroundColor) && !same(sel.backgroundColor, unsel.backgroundColor) && !same(sel.backgroundColor, pageBg) && !reddish(sel.backgroundColor), `${tag} selected amount has a light tint (${sel.backgroundColor} vs ${unsel.backgroundColor})`);
      ok(reddish(sel.borderTopColor) && !reddish(unsel.borderTopColor), `${tag} selected amount has a red outline (${sel.borderTopColor})`);
      ok(await page.locator('[data-testid=amount-chip][aria-checked=true] [data-testid=amount-check]').count() === 1 && await page.locator('[data-testid=amount-chip][aria-checked=false] [data-testid=amount-check]').count() === 0, `${tag} checkmark only on the selected amount`);
      ok(sel.h <= 48, `${tag} compact amount button (${Math.round(sel.h)}px high)`);

      // ── 04 total: dynamic, follows the chosen amount ──
      const checkTotal = async (cents, what) => {
        const label = await txt(page, `${bar} [data-testid=gift-total-label]`);
        const line = await txt(page, `${bar} [data-testid=gift-service-line]`);
        const fee = await txt(page, `${bar} [data-testid=gift-service-fee]`);
        const total = await txt(page, `${bar} [data-testid=gift-total-to-pay]`);
        ok(label === L.total && digits(fee) === '199' && fee.startsWith('€') && line === L.incl(fee) && digits(total) === String(cents + 199) && total.startsWith('€'), `${tag} ${what}: "${label}" / "${line}" / ${total}`);
      };
      await checkTotal(5000, '€50 preselected');
      await page.locator('[data-testid=amount-chip]').nth(1).click();
      await page.waitForTimeout(300);
      ok(await page.locator('[data-testid=amount-chip][aria-checked=true] [data-testid=amount-10000]').count() === 1 && page.url().includes('amount=10000'), `${tag} €100 selected (kept in the URL)`);
      await checkTotal(10000, '€100 chosen (brief example €101,99)');
      const fs = await page.evaluate((b) => ['gift-total-label', 'gift-service-line', 'gift-total-to-pay'].map((id) => parseFloat(getComputedStyle(document.querySelector(`${b} [data-testid=${id}]`)).fontSize)), bar);
      ok(fs[1] < fs[0] && fs[2] > fs[0], `${tag} service line smaller than the label, total largest (${fs.join('/')})`);
      ok(reddish((await style(page, `${bar} [data-testid=gift-total-to-pay]`, ['color'])).color), `${tag} total in brand red`);

      // ⓘ Gift service explanation: button with label, opens / closes by click, Enter, Escape and an outside tap
      const info = page.locator(`${bar} [data-testid=gift-service-info]`);
      const pop = page.locator(`${bar} [data-testid=gift-service-info-pop]`);
      ok(await info.getAttribute('aria-label') === L.infoLabel && await info.getAttribute('aria-expanded') === 'false' && await pop.count() === 0, `${tag} ⓘ button "${L.infoLabel}", closed by default`);
      await info.click();
      ok(await pop.isVisible() && (await txt(page, `${bar} [data-testid=gift-service-info-pop]`)) === L.info && await info.getAttribute('aria-expanded') === 'true', `${tag} ⓘ click opens the explanation`);
      ok(await info.getAttribute('aria-controls') === await pop.getAttribute('id'), `${tag} ⓘ aria-controls points at the popover`);
      const pb = await pop.boundingBox(); const vw = await page.evaluate(() => window.innerWidth);
      ok(pb && pb.x >= 0 && pb.x + pb.width <= vw + 1 && pb.y >= 0, `${tag} ⓘ popover fully on screen (${pb && Math.round(pb.x)}..${pb && Math.round(pb.x + pb.width)} of ${vw})`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-service-info.png` });
      await info.click();
      ok(await pop.count() === 0 && await info.getAttribute('aria-expanded') === 'false', `${tag} ⓘ second click closes`);
      await info.focus(); await page.keyboard.press('Enter');
      ok(await pop.isVisible(), `${tag} ⓘ Enter opens`);
      await page.keyboard.press('Escape');
      ok(await pop.count() === 0 && await page.evaluate(() => document.activeElement?.dataset?.testid) === 'gift-service-info', `${tag} ⓘ Escape closes, focus back on the button`);
      await page.keyboard.press('Space');
      ok(await pop.isVisible(), `${tag} ⓘ Space opens`);
      await page.getByTestId('gift-title').click();
      ok(await pop.count() === 0, `${tag} ⓘ tap outside closes`);
      await checkTotal(10000, 'after the ⓘ checks (amount still dynamic)');

      // ── 02 facts on one line, flat section ──
      const facts = await page.locator('[data-testid=gift-fact]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { y: Math.round(r.top), h: r.height, bg: window.__rgba(getComputedStyle(e).backgroundColor), t: e.innerText.trim() }; }));
      ok(facts.length === 2 && facts[0].t === L.parts && facts[1].t === L.valid, `${tag} facts "${L.parts}" | "${L.valid}"`);
      ok(facts.length === 2 && Math.abs(facts[0].y - facts[1].y) <= 1 && facts.every((f) => transparent(f.bg) && f.h < 44), `${tag} facts side by side on one compact line, no grey cards`);
      const rows = await page.locator('[data-testid=gift-panels] > *').evaluateAll((els) => els.map((e) => { const cs = getComputedStyle(e); return { v: e.dataset.variant, bt: cs.borderTopWidth, bb: cs.borderBottomWidth, bl: cs.borderLeftWidth, sh: cs.boxShadow, bg: window.__rgba(cs.backgroundColor), r: cs.borderTopLeftRadius }; }));
      // 1 Dec #1: a Choice now also has "What you get" (built from the credit), so four rows
      ok(rows.length === 4 && rows.every((r) => r.v === 'flat' && r.bl === '0px' && r.sh === 'none' && transparent(r.bg) && r.r === '0px'), `${tag} four flat rows: no card border, shadow, background (${JSON.stringify(rows[0])})`);
      ok(rows.filter((r) => r.bt !== '0px' || r.bb !== '0px').length >= rows.length - 1, `${tag} subtle dividers between the rows`);
      ok(await page.locator('[data-testid=gift-panels] [data-panel-tile]').count() === 0 && await page.locator('[data-testid=gift-panels] [data-panel-icon]').count() === 4, `${tag} small icons without pink tiles`);
      const iconColors = await page.locator('[data-testid=gift-panels] [data-panel-icon]').evaluateAll((els) => els.map((e) => window.__rgba(getComputedStyle(e).color)));
      ok(iconColors.every(reddish), `${tag} red icons (${iconColors[0]})`);
      ok(await page.locator('[data-testid=gift-panels] [data-panel-sub]').count() === 1 && (await txt(page, '[data-testid=gift-panel-where] [data-panel-sub]')) === L.modes, `${tag} only Where keeps its subtitle = the Gift's modes "${L.modes}"`);
      ok(!L.retired.test(await txt(page, 'body')), `${tag} old long copy / subtitles gone`);
      ok((await txt(page, '[data-testid=gift-panel-where] button')).startsWith(L.where) && (await txt(page, '[data-testid=gift-terms] button')) === L.terms && (await txt(page, '[data-testid=gift-view-place]')) === L.view, `${tag} row titles`);
      await page.locator('[data-testid=gift-panel-where] button[aria-expanded]').click();
      ok(await page.locator('[data-testid=gift-mode]').count() === 4, `${tag} Where to use opens: four modes`);
      await page.locator('[data-testid=gift-terms] button[aria-expanded]').click();
      ok((await txt(page, '[data-testid=gift-terms-body]')).includes(locale === 'nl' ? 'Niet inwisselbaar voor geld.' : 'Not exchangeable for cash.'), `${tag} All terms opens with the saved terms`);
      ok(await page.getByTestId('gift-view-place').getAttribute('href') === '/place/loc-1', `${tag} business link to the Store Page`);

      // ── 03 purchase area ──
      const self = await style(page, `${bar} [data-testid=gift-cta-self]`, ['backgroundColor', 'borderTopColor', 'boxShadow', 'color']);
      const give = await style(page, `${bar} [data-testid=gift-cta-give]`, ['backgroundColor', 'borderTopColor', 'boxShadow', 'color']);
      ok((await txt(page, `${bar} [data-testid=gift-cta-self]`)) === L.self && (await txt(page, `${bar} [data-testid=gift-cta-give]`)) === L.send, `${tag} labels "${L.self}" / "${L.send}"`);
      ok((await txt(page, `${bar} [data-testid=gift-cta-self-hint]`)) === L.selfHint && (await txt(page, `${bar} [data-testid=gift-cta-give-hint]`)) === L.sendHint, `${tag} short ownership lines`);
      ok(Math.abs(self.y - give.y) <= 1 && self.right <= give.x, `${tag} both actions side by side`);
      ok(reddish(give.backgroundColor) && reddish(self.borderTopColor) && !reddish(self.backgroundColor) && reddish(self.color), `${tag} filled red + red outline (${give.backgroundColor} / ${self.borderTopColor})`);
      ok(give.boxShadow === 'none' && self.boxShadow === 'none', `${tag} no drop shadow on the actions`);
      if (!desktop) {
        const b = await style(page, bar, ['position', 'boxShadow']);
        const vh = await page.evaluate(() => window.innerHeight);
        ok(b.position === 'fixed' && Math.abs(b.bottom - vh) <= 1, `${tag} bar sticky at the bottom`);
        ok(b.h <= 175, `${tag} compact bar (${Math.round(b.h)}px)`);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(250);
        const gap = await page.evaluate(() => document.querySelector('[data-testid=gift-cta]').getBoundingClientRect().top - document.querySelector('[data-testid=gift-view-place]').getBoundingClientRect().bottom);
        ok(gap >= 0 && gap < 80, `${tag} scrolled to the end: bar does not cover the last row (gap ${Math.round(gap)}px)`);
      } else {
        ok(await page.getByTestId('gift-cta').isVisible() === false, `${tag} desktop: actions in the column, no phone bar`);
      }
      // dark: headings stay readable
      if (theme === 'dark') ok(lum((await style(page, '[data-testid=gift-title]', ['color'])).color) > 0.6, `${tag} dark: title readable`);
      ok(await noH(page), `${tag} choice: no horizontal scroll`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-choice.png`, fullPage: false });
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-choice-full.png`, fullPage: true });

      // share button present in the header
      ok(await page.locator(`header button[aria-label="${locale === 'nl' ? 'Delen' : 'Share'}"], header button[aria-label="Share"]`).count() >= 1, `${tag} share button kept`);

      // ── markup: totals follow the real price ──
      await go(page, 'markup');
      await page.locator('[data-testid=amount-chip]').nth(2).click(); await page.waitForTimeout(300);
      ok(digits(await txt(page, `${bar} [data-testid=gift-total-to-pay]`)) === String(7500 + 300 + 199), `${tag} markup: total = €75 + €3 + fee`);
      ok(await page.locator('[data-testid=voucher-amounts] [role=radiogroup]').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length) === 4, `${tag} four amounts in one row`);
      ok((await txt(page, '[data-testid=gift-panel-where] [data-panel-sub]')) === (locale === 'nl' ? 'Afhalen' : 'Pickup'), `${tag} Where subtitle = only the enabled mode`);
      ok(await noH(page), `${tag} markup: no horizontal scroll`);

      // ── Surprise: smaller arrows + counter, price without repeated type ──
      await go(page, 'surprise');
      await page.getByTestId('gift-photo-counter').waitFor({ timeout: 8000 }).catch(() => {});
      const arrow = await style(page, '[data-testid=gift-photo-next]', ['fontSize']);
      const counter = await style(page, '[data-testid=gift-photo-counter]', ['fontSize']);
      ok(arrow.w <= 26 && arrow.h <= 26, `${tag} small carousel arrows (${Math.round(arrow.w)}px)`);
      ok(parseFloat(counter.fontSize) <= 11 && counter.h <= 20, `${tag} small image counter (${counter.fontSize}, ${Math.round(counter.h)}px)`);
      ok((await txt(page, '[data-testid=gift-photo-counter]')) === '1/2', `${tag} counter 1/2`);
      await page.getByTestId('gift-photo-next').click(); await page.waitForTimeout(150);
      ok((await txt(page, '[data-testid=gift-photo-counter]')) === '2/2', `${tag} next arrow works`);
      const box = await txt(page, '[data-testid=gift-price-box]');
      ok(digits(box).startsWith('4750') && !box.includes(L.typeS) && (await txt(page, '[data-testid=gift-type-badge]')) === L.typeS, `${tag} Surprise price ${box}, type only on the badge`);
      ok(transparent((await style(page, '[data-testid=gift-price-box]', ['backgroundColor'])).backgroundColor), `${tag} Surprise: no pink price panel`);
      ok(await page.locator('[data-testid=gift-panels] > *').count() === 4 && await page.locator('[data-testid=gift-panels] [data-panel-sub]').count() === 1, `${tag} Surprise: What you get joins the flat section without subtitle`);
      ok(digits(await txt(page, `${bar} [data-testid=gift-total-to-pay]`)) === String(4750 + 199), `${tag} Surprise total`);
      ok(await noH(page), `${tag} surprise: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-surprise.png`, fullPage: true });

      // ── both purchase routes still open the existing checkout ──
      await go(page, 'choice', '?amount=10000');
      await page.locator(`${bar} [data-testid=gift-cta-give]`).click();
      await page.waitForURL(/\/checkout\/choice\/personalise\/now/, { timeout: 30000 }).catch(() => {});
      ok(/\/checkout\/choice\/personalise\/now\?amount=10000&flow=editor/.test(page.url()), `${tag} "${L.send}" -> existing send route (${page.url().replace(APP, '')})`);
      await go(page, 'choice', '?amount=10000');
      await page.locator(`${bar} [data-testid=gift-cta-self]`).click();
      await page.waitForURL(/\/checkout\/choice\/personalise\/self/, { timeout: 30000 }).catch(() => {});
      ok(/\/checkout\/choice\/personalise\/self\?amount=10000&flow=none/.test(page.url()), `${tag} "${L.self}" -> existing self route (${page.url().replace(APP, '')})`);

      // ── language switch on the page ──
      await go(page, 'choice');
      const other = locale === 'nl' ? 'en' : 'nl';
      const toggle = page.getByTestId(`lang-toggle-${other}`).first();
      if (await toggle.count()) {
        await toggle.click();
        await page.waitForFunction((want) => document.querySelector('[data-testid=gift-total-label]')?.innerText.trim() === want, T[other].total, { timeout: 10000 }).catch(() => {});
        ok((await txt(page, `${bar} [data-testid=gift-total-label]`)) === T[other].total && (await txt(page, `${bar} [data-testid=gift-cta-give]`)) === T[other].send, `${tag} language switch -> ${other}`);
      } else ok(false, `${tag} language switch present`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
