/**
 * A3 Store Page preview, real browser against `next start`, every API mocked (no backend, no database; any request leaving localhost
 * is aborted). Uses the authenticated-mock technique: a fake Supabase session in localStorage, the auth endpoints mocked.
 *
 * Run: next build, then `npx next start -p 3457`, then `A3_BASE=http://localhost:3457 A3_SHOTS=<dir> A3_ASSETS=<dir> node scripts/verify-a3-store-preview.mjs`
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.A3_BASE ?? 'http://localhost:3457';
const SHOTS = process.env.A3_SHOTS ?? '/tmp/a3-shots';
const ASSETS = process.env.A3_ASSETS;
fs.mkdirSync(SHOTS, { recursive: true });

const LOC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GIFT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const OFFER = { id: GIFT, type: 'offer', status: 'draft', title_nl: 'Diner voor 2', title_en: 'Dinner for 2', price_cents: 7900, value_cents: null, is_flexible_value: false, flexible_markup_cents: null, image_url: 'https://img.test/offer.png' };
const VALUE = { ...OFFER, type: 'value', title_nl: 'Bistro Noor Tegoed', title_en: 'Bistro Noor Credit', price_cents: 2500, value_cents: 2500, image_url: null };
const BUSINESS = {
  id: LOC, name: 'Bistro Noor', category: 'Eat & Drink', description_nl: 'Goed eten brengt mensen samen.', description_en: 'Good food brings people together.',
  address: 'Zeestraat 12, Zandvoort', images: ['https://img.test/venue.jpg'], website: 'https://bistronoor.test', coordinates: null,
  contact: { phone: '023 123 4567', email: 'info@bistronoor.test' }, opening_hours: { monday: '10:00 - 22:00' }, features: [], suitable_for: [], city: { name: 'Zandvoort' },
};
const PREVIEW = (status, over = {}) => ({ onboarding_status: status, business: BUSINESS, gifts: [OFFER], ...over });
const sessionFor = (status, over = {}) => ({
  role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', store_preview_available: true, onboarding_status: status, changes_requested_note: status === 'changes_required' ? 'Pas de titel aan.' : status === 'rejected' ? 'Niet passend.' : null,
  onboarding_gift_id: status === 'draft' ? null : GIFT, onboarding_revision: 1, locked_fields: { location: [], gift: [] }, onboarding_live_celebrated: true,
  onboarding_gift: status === 'draft' ? null : { ...OFFER, business_name: 'Bistro Noor', city: 'Zandvoort' },
  onboarding_readiness: { business_complete: true, gift_complete: true, gift_id: GIFT, gift_count: 1, payout_complete: true, payout_verification_status: 'pending' },
  ...over,
});
const WIZARD = (over = {}) => ({ state: { type: 'offer', details: { name: 'Diner voor 2', shortDescription: 'Een diner', sellingPrice: 79, imageUrl: 'https://img.test/offer.png', extraImages: [] }, rules: { peopleCount: 2, validityDays: 730, conditions: ['Reserveren verplicht'], reservationRequired: true }, editingGiftId: null, editingGiftStatus: null, savedPayload: null, ...over }, version: 0 });

const results = [];
function check(id, name, ok, detail = '') {
  results.push({ id, name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch();

/** One isolated browser context with a mutable mock backend. */
async function open({ session, preview, viewport = MOBILE, signedIn = true, wizard = null, onApi = null, locale = 'nl' }) {
  const ctx = await browser.newContext({ viewport });
  const state = { session, preview, writes: [], previewCalls: 0, leaks: [], consoleErrors: [] };
  await ctx.addInitScript(({ s, signedIn, wizard, locale }) => {
    if (signedIn) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    localStorage.setItem('lg_locale', locale);
    if (wizard && !sessionStorage.getItem('lg-gift-wizard-seeded')) {
      sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(wizard));
      sessionStorage.setItem('lg-gift-wizard-seeded', '1');
    }
  }, { s: SESSION, signedIn, wizard, locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') {
      const file = url.pathname.includes('offer') ? 'bistro_noor_offer_original.png' : 'bistro_dining.jpg';
      return ASSETS ? route.fulfill({ path: path.join(ASSETS, file) }) : route.abort();
    }
    if (url.hostname.endsWith('supabase.co')) {
      if (url.pathname === '/auth/v1/user') return json(USER);
      return route.abort();
    }
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (onApi) { let done = false; await onApi({ p, method: req.method(), state, route, json: (...a) => { done = true; return json(...a); } }); if (done) return undefined; }
      if (req.method() !== 'GET') state.writes.push(`${req.method()} ${p}`);
      if (p === '/api/business/me') return state.session ? json(state.session) : json({ error: 'x' }, 401);
      if (p === '/api/business/onboarding/store-preview') {
        state.previewCalls += 1;
        const v = state.preview;
        if (typeof v === 'number') return json({ status: 'error' }, v);
        if (v?.delay) { await new Promise((r) => setTimeout(r, v.delay)); return json(v.body); }
        return json(v);
      }
      if (p === '/api/business/locations') return json([{ id: LOC, name: 'Bistro Noor' }]);
      if (p === '/api/business/payout-details') return json({ details: null, verification_status: 'missing' });
      if (p === '/api/business/subscription') return json(null);
      if (p.includes('/subscription')) return json(null);
      if (p === `/api/lg/locations/${LOC}`) return json({ ...BUSINESS, gifts: [{ ...OFFER, status: 'published' }], attributes: [], reviews: [], rating_average: null, rating_count: 0 });
      return json({});
    }
    if (url.hostname !== 'localhost') { state.leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => state.consoleErrors.push(e.message));
  return { ctx, page, state };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const preview = (page) => page.getByTestId('store-preview');
const cta = (page) => page.getByTestId('store-preview-cta');
const settled = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(300); };

// ── A3-01/02/03/18/20: entry at step 2.3 ───────────────────────────────────────
{
  let created = false;
  const { ctx, page, state } = await open({
    session: sessionFor('draft', { store_preview_available: false, onboarding_readiness: { business_complete: true, gift_complete: false, gift_id: null, gift_count: 0 } }),
    preview: PREVIEW('draft'), wizard: WIZARD(),
    onApi: async ({ p, method, state, json }) => {
      if (method === 'POST' && p.endsWith('/lg/gifts')) {
        state.writes.push('CREATE');
        await new Promise((r) => setTimeout(r, 900));
        created = true;
        state.session = sessionFor('draft');
        return json({ id: GIFT, status: 'draft' }, 201);
      }
      return undefined;
    },
  });
  await page.goto(`${BASE}/business/gifts/create/preview`);
  await page.getByRole('button', { name: /Aanpassen/ }).waitFor();
  check('A3-02', 'CTA absent while the save is still in flight', !created && (await cta(page).count()) === 0);
  await cta(page).waitFor({ timeout: 8000 });
  check('A3-01', 'CTA appears after the save succeeded, before submit', created && !state.writes.includes('POST /api/business/onboarding/submit'));
  const yCta = (await cta(page).boundingBox()).y;
  const yInfo = (await page.getByText('Voorbeeld — niet inwisselbaar').boundingBox())?.y;
  const editBtn = page.getByRole('button', { name: /Aanpassen/ });
  const submitBtn = page.getByRole('button', { name: /Verstuur/ });
  check('A3-03', 'Gift preview, Edit and Submit intact; CTA below the preview, above the actions', (await editBtn.isVisible()) && (await submitBtn.isVisible()) && yCta > yInfo);
  check('A3-08', 'Draft status on entry, no orange dot', (await page.getByTestId('store-preview-status').getAttribute('data-status')) === 'draft' && (await page.getByTestId('store-preview-orange-dot').count()) === 0);
  await page.getByTestId('store-preview-block').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'nl-mobile-09-entry.png') });
  const writesBefore = [...state.writes];
  await cta(page).click();
  await preview(page).waitFor();
  await settled(page);
  check('A3-18', 'Opening the preview writes nothing', state.writes.length === writesBefore.length, state.writes.join(','));
  check('A3-20a', 'Return key only in the URL, no personal data', new URL(page.url()).search === '?from=gift-preview');
  await page.getByTestId('store-preview-back').click();
  await page.waitForURL('**/business/gifts/create/preview');
  await cta(page).waitFor();
  await settled(page);
  const wizardAfter = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-gift-wizard-draft')).state);
  check('A3-20b', 'Back returns to step 2.3 with the wizard data kept', wizardAfter.details.name === 'Diner voor 2' && wizardAfter.editingGiftId === GIFT);
  check('A3-20c', 'Focus returns to the CTA', await cta(page).evaluate((el) => el === document.activeElement));
  check('A3-18b', 'Returning does not write the unchanged Gift again', state.writes.length === writesBefore.length, state.writes.join(','));
  await page.reload();
  await cta(page).waitFor({ timeout: 10000 });
  await settled(page);
  check('A3-21', 'Refreshing step 2.3 keeps the form data and the CTA, with no new write', state.writes.length === writesBefore.length && (await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-gift-wizard-draft')).state.details.name)) === 'Diner voor 2', state.writes.join(','));
  await submitBtn.click();
  await page.waitForURL('**/business/onboarding/review', { timeout: 8000 }).catch(() => {});
  check('A3-03b', 'Submit still works and updates the saved Gift, no second create', state.writes.filter((w) => w === 'CREATE').length === 1 && state.writes.some((w) => w.startsWith('PATCH')) && state.writes.includes('POST /api/business/onboarding/submit'), state.writes.join(','));
  await ctx.close();
}

// ── A3-02: failed save ─────────────────────────────────────────────────────────
{
  const { ctx, page } = await open({
    session: sessionFor('draft', { store_preview_available: false, onboarding_readiness: { business_complete: true, gift_complete: false, gift_id: null, gift_count: 0 } }),
    preview: 409, wizard: WIZARD(),
    onApi: async ({ p, method, json }) => (method === 'POST' && p.endsWith('/lg/gifts') ? json({ status: 'error' }, 500) : undefined),
  });
  await page.goto(`${BASE}/business/gifts/create/preview`);
  await page.getByRole('button', { name: /Aanpassen/ }).waitFor();
  await settled(page);
  await page.waitForTimeout(700);
  check('A3-02b', 'A failed save never unlocks the CTA; Submit stays available', (await cta(page).count()) === 0 && (await page.getByRole('button', { name: /Verstuur/ }).isVisible()));
  await page.goto(`${BASE}/business/store-preview`);
  await page.waitForURL((u) => !u.pathname.endsWith('/store-preview'), { timeout: 8000 }).catch(() => {});
  check('A3-02c', 'Typing the URL with no saved Gift redirects away', !page.url().includes('store-preview'), page.url());
  await ctx.close();
}

// ── A3-08..11: real statuses, on the entry screens and in the preview ─────────
const ENTRY = [
  ['draft', 'review', 'Concept'],
  ['in_review', 'review', 'In beoordeling'],
  ['changes_required', 'review', 'Aanpassing nodig'],
  ['rejected', 'review', 'Niet goedgekeurd'],
  ['approved_awaiting_payment', 'activate', 'Goedgekeurd'],
  ['paid_awaiting_activation', 'activate', 'Wacht op activatie'],
];
for (const [status, route, label] of ENTRY) {
  const { ctx, page, state } = await open({ session: sessionFor(status), preview: PREVIEW(status) });
  await page.goto(`${BASE}/business/onboarding/${route}`);
  await cta(page).waitFor({ timeout: 10000 });
  await settled(page);
  const entryText = await page.getByTestId('store-preview-status').first().innerText();
  const dot = await page.getByTestId('store-preview-orange-dot').count();
  await shot(page, `nl-mobile-entry-${status}`);
  const before = state.writes.length;
  await cta(page).first().click();
  await preview(page).waitFor();
  await page.getByTestId('store-preview-banner').waitFor();
  await settled(page);
  const bannerText = await page.getByTestId('store-preview-banner').innerText();
  const previewDot = await page.getByTestId('store-preview-banner').getByTestId('store-preview-orange-dot').count();
  const wantDot = status === 'in_review' ? 1 : 0;
  check(status === 'in_review' ? 'A3-09' : status === 'paid_awaiting_activation' ? 'A3-11' : status === 'draft' ? 'A3-08' : 'A3-10', `${status}: "${label}" on entry and in the preview; dot only if in_review`, entryText === label && bannerText.includes(label) && dot === wantDot && previewDot === wantDot, `${entryText} / ${bannerText.replace(/\n/g, ' ')}`);
  check('A3-18', `${status}: opening writes nothing`, state.writes.length === before);
  await page.getByTestId('store-preview-back').click();
  await page.waitForURL(`**/business/onboarding/${route}`, { timeout: 8000 });
  await cta(page).first().waitFor();
  await settled(page);
  check('A3-20', `${status}: Back restores the exact step and focus`, await cta(page).first().evaluate((el) => el === document.activeElement));
  await ctx.close();
}

// ── Payment-in-progress and payout steps ───────────────────────────────────────
{
  const { ctx, page } = await open({
    session: sessionFor('approved_awaiting_payment'), preview: PREVIEW('approved_awaiting_payment'),
    onApi: async ({ p, json }) => (p.includes('subscription') && p.includes('attempt') ? json({ status: 'pending' }) : undefined),
  });
  await page.goto(`${BASE}/business/onboarding/activate`);
  await page.getByText(/Betaling in behandeling|Payment pending/).first().waitFor({ timeout: 10000 }).catch(() => {});
  await settled(page);
  check('A3-05step', 'Preview reachable while payment awaits confirmation', (await cta(page).count()) === 1 , `cta=${await cta(page).count()}`);
  await shot(page, 'nl-mobile-entry-payment-pending');
  await ctx.close();
}
{
  const { ctx, page, state } = await open({
    session: sessionFor('approved_awaiting_payment', { onboarding_readiness: { ...sessionFor('draft').onboarding_readiness, payout_complete: false, payout_verification_status: 'missing' } }),
    preview: PREVIEW('approved_awaiting_payment'),
  });
  await page.goto(`${BASE}/business/activation/payout-details`);
  await cta(page).waitFor({ timeout: 10000 });
  await page.locator('#iban').fill('NL91ABNA0417164300');
  await cta(page).click();
  await preview(page).waitFor();
  await page.getByTestId('store-preview-banner').waitFor();
  await settled(page);
  await shot(page, 'nl-mobile-payout-overlay');
  await page.getByTestId('store-preview-back').click();
  await page.waitForTimeout(500);
  const ibanAfter = await page.locator('#iban').inputValue();
  const focusBack = await cta(page).evaluate((el) => el === document.activeElement);
  check('A3-20', 'Payout step: closing keeps the unsaved IBAN and returns focus', ibanAfter.replace(/\s/g, '') === 'NL91ABNA0417164300' && focusBack && page.url().endsWith('/payout-details'), `iban=${ibanAfter} focus=${focusBack} active=${await page.evaluate(() => document.activeElement?.tagName + ':' + (document.activeElement?.innerText ?? '').slice(0, 30))}`);
  check('A3-18', 'Payout step: no write from opening the preview', state.writes.length === 0, state.writes.join(','));
  await ctx.close();
}

// ── A3-04/05/06/07/16/19/23/24/26/27: the page itself ─────────────────────────
for (const [locale, labels, viewport, tag] of [
  ['nl', ['Overzicht', 'Cadeaus', 'Reviews', 'Menukaart'], MOBILE, 'nl-mobile'],
  ['en', ['Overview', 'Gifts', 'Reviews', 'Menu'], MOBILE, 'en-mobile'],
  ['nl', ['Overzicht', 'Cadeaus', 'Reviews', 'Menukaart'], DESKTOP, 'nl-desktop'],
  ['en', ['Overview', 'Gifts', 'Reviews', 'Menu'], DESKTOP, 'en-desktop'],
]) {
  const { ctx, page, state } = await open({ session: sessionFor('in_review', { locale }), preview: PREVIEW('in_review'), viewport, locale });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.getByTestId('store-preview-banner').waitFor({ timeout: 10000 });
  await settled(page);
  const tabs = await page.getByRole('tab').allInnerTexts();
  check('A3-06', `${tag}: exactly four tabs in order`, JSON.stringify(tabs.map((s) => s.trim())) === JSON.stringify(labels), tabs.join('/'));
  check('A3-04', `${tag}: exactly the one real Gift`, (await page.getByTestId('preview-gift-card').count()) === 1 && (await page.getByTestId('preview-gift-card').getAttribute('data-gift-id')) === GIFT);
  const text = await preview(page).innerText();
  const price = locale === 'nl' ? '€79,00' : '€79.00';
  check('A3-05', `${tag}: Offer shows its saved price and type`, text.includes(price) && text.includes(locale === 'nl' ? 'Verrassing' : 'Surprise'));
  const hrefs = await preview(page).locator('a[href]').count();
  check('A3-16', `${tag}: no links at all inside the preview`, hrefs === 0, `links=${hrefs}`);
  const banned = locale === 'nl' ? /Geef dit|Afrekenen|Delen|Schrijf een review/i : /Give this|Checkout|Share|Write a review/i;
  check('A3-16', `${tag}: no buy/share/review controls`, !banned.test(text) && (await page.locator('[aria-label*="avorite"], [aria-label*="avoriet"]').count()) === 0);
  await shot(page, `${tag}-10-overview`);
  await page.getByRole('tab').nth(1).click();
  await page.waitForURL('**tab=gifts');
  await settled(page);
  await shot(page, `${tag}-11-gifts`);
  await page.getByRole('tab').nth(2).click();
  await page.waitForURL('**tab=reviews');
  await settled(page);
  const reviewsText = await page.getByTestId('store-preview-panel').innerText();
  check('A3-07', `${tag}: Reviews is labelled placeholder copy, no stars or counts`, reviewsText.toLowerCase().includes(locale === 'nl' ? 'voorbeeldinhoud' : 'example content') && !/\d[.,]\d|★|\(\d+\)/.test(reviewsText));
  await shot(page, `${tag}-19-reviews`);
  await page.getByRole('tab').nth(3).click();
  await page.waitForURL('**tab=menu');
  await settled(page);
  const menuText = await page.getByTestId('store-preview-panel').innerText();
  check('A3-07', `${tag}: Menu is labelled placeholder copy, no dishes or prices`, menuText.toLowerCase().includes(locale === 'nl' ? 'voorbeeldinhoud' : 'example content') && !/€/.test(menuText));
  await shot(page, `${tag}-19-menu`);
  check('A3-27', `${tag}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  check('A3-16', `${tag}: tab switching wrote nothing`, state.writes.length === 0, state.writes.join(','));
  await ctx.close();
}

// ── Keyboard, refresh, relogin-style reload, return fallback ───────────────────
{
  const { ctx, page, state } = await open({ session: sessionFor('draft'), preview: PREVIEW('draft') });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.getByTestId('store-preview-banner').waitFor({ timeout: 10000 });
  await settled(page);
  check('A3-27', 'Focus lands on the business name on open', await page.evaluate(() => document.activeElement?.tagName === 'H1'));
  await page.locator('#place-tab-overview').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForURL('**tab=gifts');
  check('A3-27', 'ArrowRight moves tab and focus', await page.evaluate(() => document.activeElement?.id === 'place-tab-gifts'));
  await page.keyboard.press('End');
  await page.waitForURL('**tab=menu');
  await page.keyboard.press('ArrowRight');
  await page.waitForURL((u) => !u.search.includes('tab='));
  check('A3-27', 'End and wrap-around work', await page.evaluate(() => document.activeElement?.id === 'place-tab-overview'));
  const tabindexes = await page.getByRole('tab').evaluateAll((els) => els.map((e) => e.getAttribute('tabindex')));
  check('A3-27', 'Roving tabindex: only the active tab is in the Tab order', JSON.stringify(tabindexes) === JSON.stringify([null, '-1', '-1', '-1']), tabindexes.join(','));
  await page.getByRole('tab').nth(1).click();
  await page.waitForURL('**tab=gifts');
  state.preview = PREVIEW('draft', { gifts: [{ ...OFFER, title_nl: 'Nieuwe titel', price_cents: 8900 }] });
  await page.reload();
  await page.getByTestId('preview-gift-card').waitFor({ timeout: 10000 });
  const txt = await page.getByTestId('preview-gift-card').innerText();
  check('A3-21', 'Reload keeps the tab and shows the latest saved data', page.url().includes('tab=gifts') && txt.includes('Nieuwe titel') && txt.includes('€89,00'));
  await page.goto(`${BASE}/business/store-preview?from=https://evil.test`);
  await page.getByTestId('store-preview-banner').waitFor();
  await page.getByTestId('store-preview-return-notice').waitFor({ timeout: 4000 }).catch(() => {});
  check('A3-20', 'An unknown return key shows the safe message', (await page.getByTestId('store-preview-return-notice').count()) === 1);
  await page.getByTestId('store-preview-back').click();
  await page.waitForTimeout(800);
  check('A3-20', 'An unknown return key cannot navigate off-site', page.url().startsWith(`${BASE}/business/onboarding/review`), page.url());
  await ctx.close();
}

// ── Value, missing data, long title ────────────────────────────────────────────
{
  const { ctx, page } = await open({ session: sessionFor('draft'), preview: PREVIEW('draft', { gifts: [VALUE] }) });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.getByTestId('preview-gift-card').waitFor({ timeout: 10000 });
  await settled(page);
  const txt = await page.getByTestId('preview-gift-card').innerText();
  check('A3-05', 'Value shows its actual denomination and type', txt.includes('€25,00') && txt.includes('Tegoed'), txt.replace(/\n/g, ' '));
  await shot(page, 'nl-mobile-value-gift');
  await ctx.close();
}
{
  const LONG = 'Een bijzonder lange cadeautitel die echt over meerdere regels moet doorlopen zonder iets af te snijden of de kaart te verbreden op kleine schermen';
  const bare = { ...BUSINESS, category: null, description_nl: null, description_en: null, address: null, images: [], website: null, contact: { phone: null, email: null }, opening_hours: null, city: null };
  const { ctx, page } = await open({ session: sessionFor('draft'), preview: PREVIEW('draft', { business: bare, gifts: [{ ...OFFER, title_nl: LONG, image_url: null }] }), viewport: { width: 320, height: 640 } });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.getByTestId('preview-gift-card').waitFor({ timeout: 10000 });
  await settled(page);
  const txt = await preview(page).innerText();
  check('A3-23', 'Empty optional fields show neutral text, nothing invented', txt.includes('Nog niet ingevuld') && (await page.getByTestId('store-preview-no-photo').count()) === 1 && !/Open|Gesloten|★/.test(txt.replace('Openingstijden', '')));
  check('A3-24', 'Missing Gift image: neutral fallback, no fake artwork', (await page.getByTestId('preview-gift-card').locator('img').count()) === 0 && (await page.getByTestId('preview-gift-card').innerText()).includes('Nog geen foto toegevoegd'));
  check('A3-27', 'Long title wraps fully at 320px, no overflow', (await page.getByTestId('preview-gift-card').innerText()).includes(LONG) && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(page, 'nl-320-missing-data-long-title');
  await ctx.close();
}
{
  const { ctx, page } = await open({ session: sessionFor('draft'), preview: PREVIEW('draft') });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  const img = page.getByTestId('preview-gift-card').locator('img');
  await img.waitFor({ timeout: 10000 });
  await settled(page);
  const m = await img.evaluate((el) => ({ fit: getComputedStyle(el).objectFit, src: el.src }));
  check('A3-24', 'Offer artwork is the saved image, not cropped', m.fit === 'contain' && m.src === OFFER.image_url, JSON.stringify(m));
  await ctx.close();
}

// ── A3-25: loading, error, unknown status ──────────────────────────────────────
{
  const { ctx, page, state } = await open({ session: sessionFor('in_review'), preview: { delay: 1500, body: PREVIEW('in_review') } });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.getByText('Voorbeeld laden…').first().waitFor({ timeout: 10000 });
  check('A3-25', 'Loading shows no status at all', (await page.getByTestId('store-preview-status').count()) === 0);
  await page.getByTestId('store-preview-banner').waitFor();
  state.preview = 500;
  await page.reload();
  await page.getByTestId('store-preview-error').waitFor({ timeout: 10000 });
  check('A3-25', 'Fetch failure shows the error, no status or data', (await page.getByTestId('store-preview-status').count()) === 0 && (await page.getByTestId('preview-gift-card').count()) === 0);
  await shot(page, 'nl-mobile-error');
  state.preview = PREVIEW('in_review');
  await page.getByRole('button', { name: 'Opnieuw proberen' }).click();
  await page.getByTestId('store-preview-banner').waitFor({ timeout: 8000 });
  check('A3-25', 'Retry recovers', true);
  state.preview = PREVIEW('some_future_status');
  await page.reload();
  await page.getByTestId('store-preview-banner').waitFor({ timeout: 10000 });
  const t = await page.getByTestId('store-preview-banner').innerText();
  check('A3-25', 'Unknown status is never shown as Draft or Live', t.includes('Status wordt geladen') && !/Concept|Live/.test(t), t.replace(/\n/g, ' '));
  state.preview = 409;
  await page.reload();
  await page.getByTestId('store-preview-empty').waitFor({ timeout: 10000 });
  check('A3-02', 'Server says no saved Gift: empty message, no data', (await page.getByTestId('preview-gift-card').count()) === 0);
  state.preview = 403;
  await page.reload();
  await page.getByTestId('store-preview-error').waitFor({ timeout: 10000 });
  check('A3-14', 'A server 403 renders no business data', (await page.getByTestId('preview-gift-card').count()) === 0 && !(await page.locator('body').innerText()).includes('Bistro Noor'));
  await ctx.close();
}

// ── A3-12/15/17/29: LIVE, logged out, discoverability, public page unchanged ───
{
  const live = { onboarding_status: 'live', public_path: `/place/${LOC}` };
  const { ctx, page } = await open({ session: sessionFor('live', { store_preview_available: false, onboarding_gift: null }), preview: live });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.waitForURL(`**/place/${LOC}`, { timeout: 10000 }).catch(() => {});
  await settled(page);
  check('A3-12', 'At LIVE the stale preview link lands on the public page', page.url().endsWith(`/place/${LOC}`), page.url());
  check('A3-12', 'No preview banner on the public page', (await page.getByTestId('store-preview-banner').count()) === 0);
  const tabs = (await page.getByRole('tab').allInnerTexts()).map((s) => s.trim());
  const giftLink = await page.locator('a[href*="/gift/"]').count();
  const actions = await page.locator('button[aria-pressed]').count();
  check('A3-29', 'Public page keeps its own tabs, Gift links and actions', tabs.length === 4 && giftLink > 0 && actions > 0, tabs.join('/'));
  await shot(page, 'nl-mobile-public-page-at-live');
  await ctx.close();
}
{
  const { ctx, page, state } = await open({ session: null, preview: PREVIEW('draft'), signedIn: false });
  await page.goto(`${BASE}/business/store-preview?from=review`);
  await page.waitForURL('**/sign-in**', { timeout: 10000 }).catch(() => {});
  await settled(page);
  check('A3-15', 'Logged out: sent to sign-in, preview API never called', page.url().includes('/sign-in') && state.previewCalls === 0, page.url());
  await ctx.close();
}
{
  const res = await fetch(`${BASE}/business/store-preview`);
  const html = await res.text();
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  check('A3-17', 'Page sends noindex (header and meta), robots.txt disallows it', /noindex/.test(res.headers.get('x-robots-tag') ?? '') && /<meta name="robots" content="noindex/.test(html) && /Disallow: \/business\//.test(robots));
  check('A3-17', 'No OG tags or business data in the HTML', !/og:title|og:image|og:description|Bistro/.test(html));
  const sitemap = await fetch(`${BASE}/sitemap.xml`);
  check('A3-17', 'No sitemap exposes it', sitemap.status === 404 || !(await sitemap.text()).includes('store-preview'), `sitemap ${sitemap.status}`);
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log(failed.map((f) => `FAILED [${f.id}] ${f.name}`).join('\n')); process.exitCode = 1; }
