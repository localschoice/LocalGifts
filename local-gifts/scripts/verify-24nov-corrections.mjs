// Client corrections 24 Nov 2026, real browser, NL + EN, phone + desktop:
//   #24       the card front = Title / Main message / Supporting text / Sender, each editable; the Reveal shows exactly that front and the
//             text above the card is no longer fixed occasion copy.
//   #54       the personalised Gift Reveal can be played on the Review & Pay page before payment.
//   #34 / #40 Gift Maker step 2 offers only the usage options switched on in Business Preferences; the choice is saved; the consumer
//             Gift page shows exactly the ticked options (pickup included).
// Production build on :3100 (APP); every API call is answered in the browser; nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-24nov-corrections.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/24nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const V11 = JSON.parse(readFileSync(new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const OCC = V11.occasions.map((o, i) => {
  const copy = {}; for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, value: o.key === 'occasion.general' ? 'Any occasion' : o.i18n.en.name, label_nl: o.i18n.nl.name, label_en: o.i18n.en.name, category_key: o.categoryKey, icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: i < 7 && i > 0 ? i : null, is_default: o.key === 'occasion.general', copy };
});
const UNIVERSAL = OCC.find((o) => o.is_default);
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const GIFT = (usage) => ({ id: 'g-100', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', description_nl: 'Samen ontbijten.', description_en: 'Breakfast together.', price_cents: 10000, value_cents: null, reference_value_cents: 10000, is_flexible_value: false, validity_days: 730, images: [], inclusions: [], usage_options: usage, location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' }, active: true, service_location: [] } });
const PREFS = (on) => ({ available: true, groups: [{ key: 'fulfilment', label_nl: 'Uitvoering', label_en: 'Fulfilment Options', total: 4, options: [['on_site', 'In de zaak', 'At the Business'], ['pickup', 'Afhalen', 'Pickup'], ['delivery', 'Bezorgen', 'Delivery'], ['at_home', 'Aan huis', "At the Customer's Location"]].map(([k, nl, en]) => ({ key: `service.${k}`, label_nl: nl, label_en: en, selected: on.includes(k) })) }] });

const browser = await chromium.launch();
async function open({ width, locale, business = false, usage = null, prefsOn = [] }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 } });
  const st = { patches: [], posts: [], intent: null };
  await ctx.addInitScript(({ l, s, biz }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION, biz: business });
  const priced = (i) => ({ ...i, service_fee_cents: 199, video_fee_cents: i.video_message_url ? 99 : 0, amount_cents: 10000 + 199 + (i.video_message_url ? 99 : 0), gift_amount_cents: 10000, payment_fee_cents: 0 });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && business ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (m !== 'GET' && process.env.DEBUG) console.log('WRITE', m, p);
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    if (p === '/api/business/me') return business ? json({ ...BIZ, locale }) : json({ error: 'not_a_business' }, 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Cafe Flow', city: 'Haarlem', active: true }]);
    if (p === '/api/business/locations/loc-1/preferences') return json(PREFS(prefsOn));
    if (p === '/api/business/locations/loc-1/lg/gifts' && m === 'POST') { st.posts.push(body); return json({ id: 'new-1', status: 'draft', ...body }, 201); }
    if (p.startsWith('/api/business/locations/loc-1/lg/gifts/new-1') && m === 'PATCH') { st.patches.push(body); return json({ id: 'new-1', status: 'draft', ...body }); }
    if (p === '/api/categories') return json([]);
    if (p === '/api/lg/gifts/g-100') return json(GIFT(usage));
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCC, categories: [] });
    if (p === '/api/lg/checkout/intent' && m === 'POST') { st.intent = priced({ intent_id: 'int-1', status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale, card_enabled: true, card_style: 'classic' }); return json(st.intent, 201); }
    if (p === '/api/lg/checkout/intent/int-1') {
      if (m === 'PATCH') { st.patches.push(body); const { gift_id: _g, ...rest } = body; st.intent = priced({ ...st.intent, ...rest }); } // eslint-disable-line no-unused-vars
      return json(st.intent);
    }
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const oc = UNIVERSAL.copy[locale];

    // ── #24 + #54: guided route, card front in four parts, then Review & Pay with the playable preview ──
    {
      const { ctx, page, st, errs } = await open({ width, locale });
      await page.goto(`${APP}/checkout/g-100/personalise/self?flow=guided`, { waitUntil: 'networkidle' });
      // 24 Nov 2026 (#24): both reveal routes open the two-screen editor; the card front is on 1/2 Opening, the back on 2/2 Card
      await page.getByTestId('card-editor').waitFor({ timeout: 20000 });
      ok((await text(page, '[data-testid=card-front-kicker]')).toUpperCase() === oc.overline.toUpperCase(), `${tag} #24 default title = the occasion's own title (${oc.overline})`);
      ok((await text(page, '[data-testid=card-front-line1]')) === oc.headline_black && (await text(page, '[data-testid=card-front-line2]')) === oc.headline_accent, `${tag} #24 default main message = the occasion's two lines`);
      ok((await text(page, '[data-testid=card-front-closing]')).length > 10, `${tag} #24 supporting text shown`);
      await page.getByTestId('card-edit').click();
      const inputs = ['card-edit-kicker', 'card-edit-line1', 'card-edit-line2', 'card-edit-closing', 'card-edit-front-sender'];
      ok((await Promise.all(inputs.map((id) => page.getByTestId(id).isVisible()))).every(Boolean), `${tag} #24 Title, Main message (2 lines), Supporting text and Sender each have their own field`);
      ok(await page.getByTestId('card-edit-accent').count() === 0, `${tag} #24 no fifth, separate accent field any more`);
      await page.getByTestId('card-edit-kicker').fill('ZONDAG');
      await page.getByTestId('card-edit-line1').fill('Ontbijt samen');
      await page.getByTestId('card-edit-line2').fill('bij Cafe Flow');
      await page.getByTestId('card-edit-closing').fill('Om tien uur, wij trakteren.');
      await page.getByTestId('card-edit-front-sender').fill('Clement');
      await page.getByTestId('card-edit-save').click();
      ok((await text(page, '[data-testid=card-front-kicker]')) === 'ZONDAG' && (await text(page, '[data-testid=card-front-line1]')) === 'Ontbijt samen' && (await text(page, '[data-testid=card-front-line2]')) === 'bij Cafe Flow', `${tag} #24 edited title + main message shown`);
      ok((await text(page, '[data-testid=card-front-closing]')) === 'Om tien uur, wij trakteren.' && (await text(page, '[data-testid=card-front-from]')).includes('Clement'), `${tag} #24 edited supporting text + sender shown`);
      const line2Color = await page.getByTestId('card-front-line2').evaluate((e) => getComputedStyle(e).color);
      ok(/lab\(\d+(\.\d+)? (4\d|[5-9]\d)/.test(line2Color) || /rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)/.test(line2Color), `${tag} #24 main message line 2 in brand red (${line2Color})`);
      if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/2b-front-${locale}.png`, fullPage: true });
      await page.waitForTimeout(700);
      const last = st.patches.at(-1) ?? {};
      ok(last.card_copy?.front?.kicker === 'ZONDAG' && last.card_copy.front.headline?.[1] === 'bij Cafe Flow' && last.card_copy.front.closing === 'Om tien uur, wij trakteren.', `${tag} #24 the edited front is saved on the order`);
      ok(last.sender_name === 'Clement', `${tag} #24 the sender is saved on the order (${last.sender_name})`);
      // the Reveal preview shows exactly this front; the text above the card is no fixed occasion copy any more
      await page.getByTestId('card-next').click();
      ok((await text(page, '[data-testid=card-back-message]')) === oc.preview_text, `${tag} #24 default back message = the occasion's own preview text`);
      await page.getByTestId('card-view-full').click();
      await page.getByTestId('reveal-preview-overlay').waitFor();
      await page.getByTestId('reveal-preview-tab-2').click();
      await page.waitForTimeout(800);
      const ov = (await page.getByTestId('reveal-preview-body').innerText()).replace(/\s+/g, ' ');
      ok(ov.includes('ZONDAG') && ov.includes('Ontbijt samen') && ov.includes('bij Cafe Flow') && ov.includes('Om tien uur, wij trakteren.'), `${tag} #24 the Reveal card front shows the edited four parts`);
      ok(ov.includes('Clement'), `${tag} #24 the Reveal shows the edited sender`);
      ok(!ov.includes(oc.headline_black), `${tag} #24 no fixed occasion headline above the card any more`);
      await page.getByTestId('reveal-preview-close').click();
      await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
      await page.waitForURL(/\/payment/, { timeout: 20000 });
      // #54
      // 30 Nov 2026 (brief 02): a Self Receive Gift Reveal is previewed from its own Step 3 block ("Bekijken"), not a separate card tile
      await page.getByTestId('self-reveal-preview').waitFor({ timeout: 15000 });
      ok(await page.getByTestId('pay-reveal-preview').count() === 0, `${tag} #54 Self Receive: the preview sits in the Gift Reveal block on Review & Pay`);
      await page.getByTestId('self-reveal-preview').click();
      await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 10000 });
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-reveal-preview]')?.dataset.slide === '2', null, { timeout: 12000 }).catch(() => {});
      ok((await page.getByTestId('gift-reveal-preview').getAttribute('data-slide')) === '2', `${tag} #54 the preview plays (envelope -> card)`);
      const pv = (await page.getByTestId('reveal-preview-body').innerText()).replace(/\s+/g, ' ');
      ok(pv.includes('Ontbijt samen') && pv.includes('ZONDAG'), `${tag} #54 the preview on the pay page is the buyer's own card`);
      await page.getByTestId('reveal-preview-full').click();
      await page.waitForTimeout(500);
      ok((await page.getByTestId('gift-reveal-preview').getAttribute('data-slide')) === '1', `${tag} #54 "Bekijk volledig" restarts the whole Reveal`);
      if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/pay-preview-${locale}.png` });
      await page.getByTestId('reveal-preview-close').click();
      ok(page.url().includes('/payment') && await page.getByTestId('pay-review').isVisible(), `${tag} #54 closing returns to Review & Pay`);
      ok(errs.length === 0, `${tag} checkout: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── #54: a purchase without Gift Reveal has nothing to preview ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/checkout/g-100/personalise/self?flow=none`, { waitUntil: 'networkidle' });
      await page.waitForURL(/\/payment/, { timeout: 20000 });
      await page.getByTestId('pay-review').waitFor({ timeout: 15000 });
      ok(await page.getByTestId('pay-reveal-preview').count() === 0, `${tag} #54 no preview button without Gift Reveal`);
      ok(errs.length === 0, `${tag} no-reveal: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── checkout fixes 25 Nov: Cadeau versturen without Gift Reveal (send + flow none), also at 320 px ──
    for (const w of width === 390 ? [320, 390] : [width]) {
      const wtag = `${locale} ${w}px`;
      const { ctx, page, st, errs } = await open({ width: w, locale });
      await page.goto(`${APP}/checkout/g-100/personalise/now?flow=none`, { waitUntil: 'networkidle' });
      await page.locator('#recipientName').waitFor({ timeout: 20000 });
      await page.fill('#recipientName', 'Sanne'); await page.fill('#recipientEmail', 'sanne@example.invalid'); await page.fill('#recipientEmailConfirm', 'sanne@example.invalid');
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      await page.waitForURL(/\/payment/, { timeout: 20000 });
      await page.getByTestId('pay-review').waitFor({ timeout: 15000 });
      const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(sw <= 0, `${wtag} send without Gift Reveal: pay page has no horizontal scroll (${sw} px)`);
      const title = locale === 'nl' ? 'Ontbijt voor twee' : 'Breakfast for two';
      ok((await text(page, '[data-testid=review-gift-card]')).includes(title), `${wtag} pay page gift title in the page language`);
      if (w >= 1024) ok((await text(page, '[data-testid=gift-summary-card]')).includes(title), `${wtag} order summary title in the page language`);
      ok(st.patches.at(-1)?.personalisation_mode === 'none', `${wtag} send without Gift Reveal saved as "none"`);
      // back arrow: the previous real step of this journey is the Recipient step
      await (w < 1024 ? page.locator(`header button[aria-label="${locale === 'nl' ? 'Terug' : 'Back'}"]`).first() : page.getByTestId('pay-back')).click();
      await page.locator('#recipientName').waitFor({ timeout: 20000 }).catch(() => {});
      ok(page.url().includes('/personalise/now') && (await page.inputValue('#recipientName').catch(() => '')) === 'Sanne', `${wtag} pay back arrow -> the filled Recipient step (${page.url().replace(APP, '')})`);
      ok(errs.length === 0, `${wtag} send-no-reveal: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── #34 / #40: Gift page shows exactly the ticked options ──
    {
      const { ctx, page, errs } = await open({ width, locale, usage: ['on_site', 'pickup'] });
      await page.goto(`${APP}/gift/g-100`, { waitUntil: 'networkidle' });
      await page.locator('[data-testid=gift-cta]:visible, [data-testid=gift-cta-desktop]:visible').first().waitFor({ timeout: 20000 });
      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      const labels = locale === 'nl' ? ['In de zaak', 'Afhalen'] : ['In store', 'Pickup'];
      ok(body.includes(`${labels[0]} · ${labels[1]}`), `${tag} #34 fact tile = the two ticked options (${labels.join(' · ')})`);
      ok(!body.includes(locale === 'nl' ? 'Bezorgen' : 'Delivery') && !body.includes(locale === 'nl' ? 'Aan huis' : 'At home'), `${tag} #34 options that are not ticked are not shown`);
      ok(errs.length === 0, `${tag} gift page: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }

  // ── #34 / #40: Gift Maker step 2 (business) ──
  for (const prefsOn of [['on_site', 'pickup', 'at_home'], []]) {
    const tag = `${locale} business prefs=${prefsOn.join('+') || 'none'}`;
    const { ctx, page, st, errs } = await open({ width: 390, locale, business: true, prefsOn });
    await page.addInitScript(() => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify({ state: { type: 'offer', details: { name: 'Ontbijt', shortDescription: 'Samen ontbijten', sellingPrice: 25, referenceValue: 30, imageUrl: 'https://example.invalid/a.jpg', inclusions: [] }, rules: { peopleCount: 2, reservationRequired: false }, editingGiftId: null, editingGiftStatus: null, editingPendingChangeId: null, savedPayload: null, baseline: null }, version: 0 })));
    await page.goto(`${APP}/business/gifts/create/rules`, { waitUntil: 'networkidle' });
    await page.getByTestId('rules-usage').waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    const geo = await page.evaluate(() => { const r = document.querySelector('[data-testid=rules-usage]').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, left: r.left, right: r.right }; });
    ok(geo.sw <= geo.iw + 1 && geo.left >= 0 && geo.right <= geo.iw + 1, `${tag} #34 step 2 fits the phone width, no sideways scroll (${JSON.stringify(geo)})`);
    if (locale === 'nl' && prefsOn.length) { await page.getByTestId('rules-usage').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/maker-usage-view-${locale}.png` }); }
    // Gebruik & Contact V2.6 (18 Dec 2026): the four boxes are always shown, only the Business Preferences (Uitvoering) ones enabled, and a
    // new Gift starts with none ticked (no default any more).
    const shown = await page.locator('[data-testid^=usage-]').evaluateAll((els) => els.filter((e) => e.matches('input[type=checkbox]') && !e.disabled).map((e) => e.dataset.testid.replace('usage-', '')));
    const expected = prefsOn.length ? prefsOn : ['on_site'];
    ok(JSON.stringify(shown) === JSON.stringify(expected), `${tag} #34 step 2 offers exactly the Business Preferences options (${shown.join(',')})`);
    ok(!(await page.getByTestId('usage-on_site').isChecked()), `${tag} #34 (V2.6) nothing ticked on a new Gift`);
    ok((await page.getByTestId('usage-prefs-hint').count()) === (prefsOn.length ? 0 : 1), `${tag} #34 hint to Business Preferences only when none are chosen`);
    if (prefsOn.length) {
      await page.getByTestId('usage-pickup').check();
      await page.getByTestId('usage-on_site').uncheck();
      await page.getByTestId('usage-pickup').uncheck();
      await page.getByRole('button', { name: locale === 'nl' ? /Bekijk preview|Bekijk je Gift/ : /View preview|Preview your Gift/ }).click();
      ok(await page.getByTestId('usage-error').isVisible() && page.url().includes('/rules'), `${tag} #34 at least one option is required`);
      await page.getByTestId('usage-pickup').check();
      await page.getByTestId('usage-at_home').check();
      await page.getByTestId('usage-rule-none').locator('xpath=..').click(); // V2.6: "Is vooraf contact nodig?"
      if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/maker-usage-${locale}.png`, fullPage: true });
      await page.getByRole('button', { name: locale === 'nl' ? /Bekijk preview|Bekijk je Gift/ : /View preview|Preview your Gift/ }).click();
      await page.waitForURL(/\/preview/, { timeout: 15000 }).catch(() => {});
      ok(page.url().includes('/preview'), `${tag} #34 step 2 continues to the preview`);
      // back to step 2: the choice is kept; "Concept opslaan" saves the Gift as it is (during onboarding step 3 saves it automatically)
      await page.goto(`${APP}/business/gifts/create/rules`, { waitUntil: 'networkidle' });
      await page.getByTestId('rules-usage').waitFor({ timeout: 15000 });
      ok(await page.getByTestId('usage-pickup').isChecked() && await page.getByTestId('usage-at_home').isChecked() && !(await page.getByTestId('usage-on_site').isChecked()), `${tag} #34 the choice is kept when coming back to step 2`);
      await page.getByTestId('gift-save-draft').first().click();
      await page.waitForTimeout(1500);
      const saved = [...st.posts, ...st.patches].reverse().find((b) => 'usage_options' in b);
      ok(JSON.stringify(saved?.usage_options) === JSON.stringify(['pickup', 'at_home']), `${tag} #34 the Gift is saved with exactly the ticked options (${JSON.stringify(saved?.usage_options)})`);
    }
    if (!prefsOn.length) {
      // V2.6: "Concept opslaan" may save a partial step; with nothing ticked no usage options are saved
      await page.getByTestId('gift-save-draft').first().click();
      await page.waitForTimeout(1500);
      const saved = [...st.posts].reverse().find((b) => 'usage_options' in b);
      ok(saved?.usage_options === null, `${tag} #34 (V2.6) untouched step saved without usage options (${JSON.stringify(saved?.usage_options)})`);
    }
    ok(errs.length === 0, `${tag} gift maker: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
