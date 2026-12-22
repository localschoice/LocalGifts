// Gebruik & Contact V2.6 page 4/5 + Usage Selection Addendum (18 Dec 2026): "Zo gebruik je jouw Gift" in a real browser, NL + EN, 390 + 1280 px.
// Every API call is answered inside the browser (nothing leaves localhost, no stub server port). Covers: Gift page with 1 and 4 methods, each
// contact rule (none / recommended / required), delivery only (no directions, "check before buying"), legacy Gift without usage_guide
// (saved reservation terms), the external link card (warning + direct contact together), no public contact (no external card, honest line),
// Mijn Gifts selector switching (no request sent, choice note), single-method My Gift (no selector), the Reveal (page 4/4 + voucher view);
// no horizontal scroll, no page errors.
//   APP=http://localhost:3162 node scripts/verify-usage-guide.mjs     (WIDTHS=390,1280 default; ENGINE / DEVICE supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';
import { usageCopy } from '../src/lib/i18n/usage/index.js';

const APP = process.env.APP || 'http://localhost:3162';
const SHOTS = process.env.SHOTS || '/tmp/usage-guide-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const PHONE = '+31 20 123 4567';
const CONTACT = { phone: PHONE, email: 'hallo@zaak.example', preferred: 'phone' };
const MAIL_ONLY = { phone: null, email: 'hallo@zaak.example', preferred: 'email' };
const guide = (methods, rules, extra = {}) => ({ methods, contact_rules: rules, instructions_nl: null, instructions_en: null, business_contact: CONTACT, links: { book: null, order: null, declared: false }, ...extra });
const LOC = { id: 'loc-1', name: 'Bistro Noor', address: 'Grote Markt 12, 2011 RD Haarlem', coordinates: { lat: 52.381, lng: 4.636 }, city: { name: 'Haarlem' }, active: true, availability_state: 'live', service_location: [] };
const base = { status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, location: LOC, is_flexible_value: false, type: 'offer', title_nl: 'Lunch voor twee', title_en: 'Lunch for two', price_cents: 5000, value_cents: null, reference_value_cents: null, inclusions: [], home_delivery: null, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.', description_nl: 'Een heerlijke lunch.', description_en: 'A lovely lunch.' };
const GIFTS = {
  one: { ...base, id: 'one', usage_options: ['on_site'], usage_guide: guide(['on_site'], { on_site: 'none' }) },
  four: { ...base, id: 'four', usage_options: ['on_site', 'pickup', 'delivery', 'at_home'], usage_guide: guide(['on_site', 'pickup', 'delivery', 'at_home'], { on_site: 'required', pickup: 'recommended' }, { instructions_nl: 'Vermeld bij het reserveren je Gift.', instructions_en: 'Mention your Gift when you book.' }) },
  delivery: { ...base, id: 'delivery', usage_options: ['delivery'], usage_guide: { ...guide(['delivery'], null), business_contact: MAIL_ONLY } },
  legacy: { ...base, id: 'legacy', usage_options: ['on_site'], offer_conditions_nl: 'For 2 people. Reservation required.', offer_conditions_en: 'For 2 people. Reservation required.' },
  ext: { ...base, id: 'ext', usage_options: ['on_site'], usage_guide: guide(['on_site'], { on_site: 'none' }, { links: { book: 'https://book.example/zaak', order: null, declared: true } }) },
  extnone: { ...base, id: 'extnone', usage_options: ['on_site'], usage_guide: { ...guide(['on_site'], { on_site: 'required' }, { links: { book: 'https://book.example/zaak', order: null, declared: true } }), business_contact: null } },
};
const MY = {
  mg4: { id: 'mg4', type: 'offer', status: 'delivered', is_gift: true, role: 'received', value_cents: null, balance_cents: null, expires_at: '2028-10-31T12:00:00Z', created_at: '2026-12-01T10:00:00Z', buyer_name: 'Sophie', recipient_name: 'Mark',
    gift: { id: 'four', title_nl: 'Lunch voor twee', title_en: 'Lunch for two', offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.' }, location: { id: 'loc-1', slug: 'x', name: 'Bistro Noor', city: { name: 'Haarlem' }, availability_state: 'live' },
    redemptions: [], qr_code_base64: null, voucher: null, usage_guide: GIFTS.four.usage_guide },
};
MY.mg1 = { ...MY.mg4, id: 'mg1', usage_guide: GIFTS.one.usage_guide };
const REV = {
  rv: { teaser: { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: null, video_message_url: null, occasion: null, occasion_reveal: null, opened: true, locale: 'nl' },
    full: { type: 'offer', value_cents: null, balance_cents: null, status: 'delivered', expires_at: '2028-12-01T22:59:59Z', location: { id: 'loc-1', name: 'Bistro Noor', address: 'Grote Markt 12, 2011 RD Haarlem', city: { name: 'Haarlem' } }, gift: { title_nl: 'Lunch voor twee', title_en: 'Lunch for two', offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.' }, usage_guide: guide(['on_site', 'pickup'], { on_site: 'none', pickup: 'required' }) } },
};
REV.rven = { teaser: { ...REV.rv.teaser, locale: 'en' }, full: REV.rv.full };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'cust-1', exp, role: 'authenticated', email: 'qa@example.invalid' })}.sig`;
const SESSION = JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'cust-1', email: 'qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } });

const browser = await engine.launch();
async function open({ width, locale, session = false }) {
  const ctx = await browser.newContext(ctxOptions(width, 844));
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (s) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', s);
  }, { l: locale, s: session ? SESSION : null });
  const apiLog = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    apiLog.push(`${req.method()} ${p}${url.search}`);
    let m = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/);
    if (m && GIFTS[m[1]]) return json(GIFTS[m[1]]);
    m = p.match(/^\/api\/lg\/me\/gifts\/([a-z0-9]+)$/);
    if (m && MY[m[1]]) return json(MY[m[1]]);
    m = p.match(/^\/api\/lg\/reveal\/([a-z]+)\/teaser$/);
    if (m && REV[m[1]]) return json(REV[m[1]].teaser);
    m = p.match(/^\/api\/lg\/reveal\/([a-z]+)$/);
    if (m && REV[m[1]]) return json({ ...REV[m[1]].teaser, ...REV[m[1]].full, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'cust-1', email: 'qa@example.invalid', first_name: 'QA', onboarding_completed_at: '2026-11-01T00:00:00Z' });
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, session ? 403 : 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p.endsWith('/menu')) return json({ formats: [], photo_menu: null, structured_menu: null });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, apiLog };
}
const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const texts = async (loc) => (await loc.allInnerTexts()).map(flat);
const hrefs = (page, sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('href')));

async function giftPage(page, id) {
  await page.goto(`${APP}/gift/${id}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
  await page.getByTestId('gift-title').waitFor({ timeout: 60000 }).catch(() => {});
  const btn = page.locator('[data-testid=gift-panel-where] button[aria-expanded]').first();
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
  await page.getByTestId('usage-guide').waitFor({ timeout: 10000 }).catch(() => {});
}
const G = '[data-testid=usage-guide]';

const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const t = usageCopy(locale); const tag = `${width}px ${locale}`;

    // ── Gift page ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page, errs } = await open({ width, locale });
      // 1 method, no contact needed: no selector / question, directions primary, call secondary, availability line
      await giftPage(page, 'one');
      ok(await page.locator('[data-testid=gift-mode] button').count() === 0 && await page.getByTestId('gift-usage-question').count() === 0, `${tag} one method: no selector`);
      ok(await page.locator(`${G} [data-testid=usage-primary]`).getAttribute('data-kind') === 'directions' && flat(await page.locator(`${G} [data-testid=usage-primary]`).innerText()) === t('us.act.directions'), `${tag} one/none: primary = directions`);
      ok((await hrefs(page, `${G} [data-testid=usage-primary]`))[0]?.startsWith('https://www.google.com/maps/dir/?api=1&destination=52.381%2C4.636'), `${tag} one/none: directions to the coordinates`);
      ok((await texts(page.locator(`${G} [data-testid=usage-secondary]`))).join('|') === t('us.act.call') && (await hrefs(page, `${G} [data-testid=usage-secondary]`))[0] === 'tel:+31201234567', `${tag} one/none: secondary call link`);
      ok((await texts(page.locator(`${G} [data-testid=usage-line]`))).includes(t('us.availability')), `${tag} one/none: availability line`);
      ok(await page.getByTestId('usage-choice-note').count() === 0 && await page.getByTestId('usage-external').count() === 0, `${tag} one: no choice note, no external card`);
      ok(await noH(page), `${tag} one: no horizontal scroll`);

      // 4 methods: tiles select, each rule
      await giftPage(page, 'four');
      ok(await page.locator('[data-testid=gift-mode] button').count() === 4 && flat(await page.getByTestId('gift-usage-question').innerText()) === t('us.chooseQ'), `${tag} four: 4 selectable tiles + question`);
      ok(await page.locator(G).getAttribute('data-method') === 'on_site', `${tag} four: first method selected by default`);
      ok(flat(await page.locator(`${G} [data-testid=usage-heading]`).innerText()) === t('us.head.required.on_site') && flat(await page.locator(`${G} [data-testid=usage-primary]`).innerText()) === t('us.act.callBook'), `${tag} required on_site: heading + "${t('us.act.callBook')}"`);
      const reqLines = await texts(page.locator(`${G} [data-testid=usage-line]`));
      ok(reqLines.includes(t('us.notReservation')) && !reqLines.includes(t('us.availability')), `${tag} required: confirmation line instead of availability`);
      ok((await page.locator(`${G} [data-testid=usage-secondary][data-kind=directions]`).count()) === 1, `${tag} required on_site: directions as secondary`);
      ok(flat(await page.locator(`${G} [data-testid=usage-instructions]`).innerText()) === (locale === 'en' ? 'Mention your Gift when you book.' : 'Vermeld bij het reserveren je Gift.'), `${tag} merchant instructions in ${locale}`);
      // the rule shows once (guide heading), not repeated on the tile
      ok(!(await page.locator('[data-testid=gift-mode][data-mode=on_site]').innerText()).includes(t('us.head.required.on_site')), `${tag} tile does not repeat the rule`);
      await page.screenshot({ path: `${SHOTS}/gift-four-${width}-${locale}.png`, fullPage: true });
      await page.locator('[data-testid=gift-mode][data-mode=pickup] button').click();
      ok(await page.locator(G).getAttribute('data-method') === 'pickup' && await page.locator('[data-testid=gift-mode][data-mode=pickup] button').getAttribute('aria-pressed') === 'true', `${tag} tile switches to pickup`);
      ok(flat(await page.locator(`${G} [data-testid=usage-heading]`).innerText()) === t('us.head.recommended') && flat(await page.locator(`${G} [data-testid=usage-primary]`).innerText()) === t('us.act.callAvailability'), `${tag} recommended pickup: "${t('us.act.callAvailability')}"`);
      ok((await texts(page.locator(`${G} [data-testid=usage-line]`))).includes(t('us.availability')), `${tag} recommended: availability line`);
      for (const m of ['delivery', 'at_home']) {
        await page.locator(`[data-testid=gift-mode][data-mode=${m}] button`).click();
        ok(flat(await page.locator(`${G} [data-testid=usage-heading]`).innerText()) === t(`us.head.${m}`) && flat(await page.locator(`${G} [data-testid=usage-primary]`).innerText()) === t('us.act.contact'), `${tag} ${m}: "${t('us.act.contact')}"`);
        const all = await hrefs(page, `${G} a`);
        ok(!all.some((h) => h?.includes('google.com/maps')), `${tag} ${m}: never shop directions`);
        ok((await texts(page.locator(`${G} [data-testid=usage-line]`))).includes(t('us.body.beforeDirect')), `${tag} ${m}: check fees / area before buying`);
      }
      ok(await page.getByTestId('usage-choice-note').count() === 0, `${tag} four before purchase: no recipient choice note`);
      ok(await noH(page), `${tag} four: no horizontal scroll`);

      // delivery only, email only contact
      await giftPage(page, 'delivery');
      ok(await page.locator('[data-testid=gift-mode] button').count() === 0 && (await hrefs(page, `${G} [data-testid=usage-primary]`))[0] === 'mailto:hallo@zaak.example', `${tag} delivery only: one method, contact by email`);
      ok(!(await hrefs(page, `${G} a`)).some((h) => h?.includes('google.com/maps')), `${tag} delivery only: no directions`);

      // legacy: no usage_guide, saved reservation terms, no contact data
      await giftPage(page, 'legacy');
      ok(flat(await page.locator(`${G} [data-testid=usage-heading]`).innerText()) === t('us.head.required.on_site'), `${tag} legacy: reservation from the saved terms`);
      ok(await page.locator(`${G} [data-testid=usage-primary]`).count() === 0 && (await texts(page.locator(`${G} [data-testid=usage-line]`))).includes(t('us.noContact')), `${tag} legacy without contact: honest no-contact line`);
      ok((await page.locator(`${G} [data-testid=usage-secondary][data-kind=directions]`).count()) === 1, `${tag} legacy: directions still offered`);

      // external link: warning and contact together
      await giftPage(page, 'ext');
      const ext = page.getByTestId('usage-external');
      ok(await ext.count() === 1 && flat(await ext.getByTestId('usage-external-warning').innerText()) === t('us.ext.warning'), `${tag} external: warning shown`);
      ok(await ext.getByTestId('usage-external-link').getAttribute('href') === 'https://book.example/zaak' && await ext.getByTestId('usage-external-link').getAttribute('rel') === 'noopener noreferrer', `${tag} external: website link (new tab, no referrer)`);
      ok(await ext.getByTestId('usage-external-contact').getAttribute('href') === 'tel:+31201234567' && flat(await ext.getByTestId('usage-external-contact').innerText()) === t('us.act.contact'), `${tag} external: direct contact next to it`);
      // external link but no public contact: no external card
      await giftPage(page, 'extnone');
      ok(await page.getByTestId('usage-external').count() === 0 && (await texts(page.locator(`${G} [data-testid=usage-line]`))).includes(t('us.noContact')), `${tag} no contact: no external card, no-contact line`);
      ok(errs.length === 0, `${tag} gift page: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Mijn Gifts ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page, errs, apiLog } = await open({ width, locale, session: true });
      await page.goto(`${APP}/my-gifts/mg4`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
      const MG = '[data-testid=mygift-usage-guide]';
      await page.locator(MG).waitFor({ timeout: 30000 }).catch(() => {});
      ok(flat(await page.locator(`${MG} h2`).innerText().catch(() => '')) === t('us.title'), `${tag} my gift: title "${t('us.title')}"`);
      ok(await page.locator(`${MG} [data-testid=usage-method]`).count() === 4, `${tag} my gift: 4 method chips`);
      { const shop = page.locator('a[href^="/place/"]').last(); const st = (await shop.count()) ? flat(await shop.innerText()) : '';
        ok(st.endsWith(locale === 'en' ? 'View business' : 'Bekijk zaak') && !/Routebeschrijving|Directions/.test(st), `${tag} my gift: shop link says "${locale === 'en' ? 'View business' : 'Bekijk zaak'}", directions only in the guide`); }
      ok(flat(await page.locator(`${MG} [data-testid=usage-choice-note]`).innerText().catch(() => '')) === t('us.choiceNote'), `${tag} my gift: choice note`);
      await page.waitForTimeout(500);
      const before = apiLog.length;
      for (const m of ['pickup', 'delivery', 'at_home', 'on_site']) {
        await page.locator(`${MG} [data-testid=usage-method][data-method=${m}]`).click();
        ok(await page.locator(MG).getAttribute('data-method') === m && await page.locator(`${MG} [data-testid=usage-method][data-method=${m}]`).getAttribute('aria-pressed') === 'true', `${tag} my gift: switch to ${m}`);
      }
      await page.waitForTimeout(300);
      const during = apiLog.slice(before);
      ok(!during.some((r) => !r.startsWith('GET ') || /usage|method/.test(r)), `${tag} my gift: switching sends no request ${JSON.stringify(during)}`);
      ok(await page.locator('a[href="/my-gifts/mg4/use"]').count() === 1, `${tag} my gift: Gift code / QR button still there`);
      ok(await noH(page), `${tag} my gift: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/mygift-${width}-${locale}.png`, fullPage: true });
      await page.goto(`${APP}/my-gifts/mg1`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
      await page.locator(MG).waitFor({ timeout: 30000 }).catch(() => {});
      ok(await page.locator(MG).count() === 1 && await page.locator(`${MG} [data-testid=usage-method]`).count() === 0 && await page.locator(`${MG} [data-testid=usage-choice-note]`).count() === 0, `${tag} my gift one method: no selector, no note`);
      ok((await hrefs(page, `${MG} [data-testid=usage-primary]`))[0]?.includes('destination=Bistro%20Noor%2C%20Haarlem'), `${tag} my gift: directions by name + city when no address is sent`);
      ok(errs.length === 0, `${tag} my gifts: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }

  // ── Reveal (purchase locale) ──────────────────────────────────────────────────────────────────────────────────────────────────────
  for (const token of ['rv', 'rven']) {
    const rl = REV[token].teaser.locale; const t = usageCopy(rl); const tag = `${width}px reveal ${rl}`;
    const { ctx, page, errs, apiLog } = await open({ width, locale: rl === 'en' ? 'nl' : 'en' }); // device language differs: the purchase locale wins
    await page.goto(`${APP}/gifts/reveal/${token}`, { waitUntil: 'domcontentloaded' });
    const RG = '[data-testid=reveal-usage-guide]';
    await page.locator(RG).waitFor({ timeout: 30000 }).catch(() => {});
    ok(await page.locator(`[data-testid=reveal-stage-4] ${RG}`).count() === 1 && flat(await page.locator(`${RG} h2`).innerText().catch(() => '')) === t('us.title'), `${tag} 4/4: guide in purchase language`);
    ok(await page.locator(`${RG} [data-testid=usage-method]`).count() === 2 && flat(await page.locator(`${RG} [data-testid=usage-choice-note]`).innerText().catch(() => '')) === t('us.choiceNote'), `${tag} 4/4: 2 chips + choice note`);
    ok(await page.locator(`${RG} [data-testid=usage-primary]`).getAttribute('data-kind') === 'directions', `${tag} on_site none: directions`);
    const before = apiLog.length;
    await page.locator(`${RG} [data-testid=usage-method][data-method=pickup]`).click();
    ok(flat(await page.locator(`${RG} [data-testid=usage-heading]`).innerText()) === t('us.head.required.pickup') && flat(await page.locator(`${RG} [data-testid=usage-primary]`).innerText()) === t('us.act.callOrder'), `${tag} pickup required: "${t('us.act.callOrder')}"`);
    await page.waitForTimeout(300);
    ok(!apiLog.slice(before).some((r) => !r.startsWith('GET ')), `${tag} switching sends nothing`);
    ok(await page.getByTestId('reveal-view-voucher').isEnabled(), `${tag} voucher (code / QR) still one tap away`);
    ok(await noH(page), `${tag} no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/reveal-${width}-${rl}.png`, fullPage: true });
    await page.goto(`${APP}/gifts/reveal/${token}?view=voucher`, { waitUntil: 'domcontentloaded' });
    await page.locator(RG).waitFor({ timeout: 30000 }).catch(() => {});
    ok(await page.locator(RG).count() === 1, `${tag} voucher view: guide shown`);
    ok(!/Reservering vereist|Reservation required/.test(await page.locator('body').innerText()), `${tag} voucher view: old reservation line not repeated`);
    ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

await browser.close();
console.log(`verify-usage-guide: ${pass} passed, ${fail} failed`);
if (fail) { for (const f of fails) console.log('  FAIL', f); process.exit(1); }
