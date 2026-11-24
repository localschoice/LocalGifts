/**
 * Approved content stays until Admin accepts, plus the open-refund badge in the Sales list: real browser against `next start`, business and
 * Admin apps, every API mocked with state, so a save really changes what the next read returns. No backend, no database; any request leaving
 * localhost is aborted.
 *
 * Run: next build in both apps; `npx next start -p 3471` here and `npx next start -p 3472` in admin; then
 *   A_BASE=http://localhost:3471 A_ADMIN=http://localhost:3472 A_SHOTS=<dir> node scripts/verify-approval-review.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.A_BASE ?? 'http://localhost:3471';
const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/approval-shots';
fs.mkdirSync(SHOTS, { recursive: true });

const LOC = 'loc-a';
const PHONE = { width: 390, height: 844 };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'customer-1', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const IMG = (n) => `https://img.test/${n}.png`;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const COPY = {
  nl: { save: 'Wijzigingen opslaan', formNote: 'Dit formulier toont je wijzigingen die op beoordeling wachten', banner: 'Je profielwijzigingen wachten op beoordeling', savedToast: 'Je wijziging wacht op beoordeling', hint: 'LocalGifts beoordeelt wijzigingen hier', hours: 'Deze openingstijden wachten op beoordeling', gallery: 'Je fotowijzigingen wachten op beoordeling', badge: 'Wacht op beoordeling', giftNote: 'Klanten zien nog de goedgekeurde versie', description: 'Beschrijving', photos: "Foto's", refundPending: 'Terugbetaling wordt verwerkt', refundFailed: 'Terugbetaling niet gelukt' },
  en: { save: 'Save changes', formNote: 'This form shows your changes that are waiting for review', banner: 'Your profile changes are pending review', savedToast: 'Your change is waiting for review', hint: 'LocalGifts reviews changes here', hours: 'These opening hours are waiting for review', gallery: 'Your photo changes are waiting for review', badge: 'Waiting for review', giftNote: 'Customers still see the approved version', description: 'Description', photos: 'Photos', refundPending: 'Refund processing', refundFailed: 'Refund failed' },
};

const WEEK = { monday: [{ open: '09:00', close: '17:00' }], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };

function freshState() {
  return {
    live: { id: LOC, name: 'Bistro Noor', kvk_number: '12345678', address: 'Kerkstraat 1', coordinates: { lat: 52, lng: 4 }, website: 'https://noor.test', contact: { phone: '0201234567', email: 'noor@test.invalid' }, description_nl: 'Oude tekst', description_en: 'Old text', images: [IMG(1), IMG(2)], opening_hours: { monday: '09:00-17:00' } },
    request: null,
    gift: { id: 'gift-1', location_id: LOC, type: 'value', title_nl: 'Tegoed', title_en: 'Credit', description_nl: 'Oud', description_en: 'Old', price_cents: 5000, value_cents: 5000, quantity_sold: 2, status: 'published', image_url: IMG(1), images: [IMG(1)], validity_days: 731, offer_conditions_nl: '', offer_conditions_en: '', is_flexible_value: false, flexible_markup_cents: 0, review_request: null, pending_change: null, redeemed_count: 0, revenue_cents: 0 },
    writes: [],
  };
}

const requestOf = (s) => (s.request ? { id: s.request.id, status: 'pending', proposed_fields: s.request.fields, previous_fields: {}, requested_at: '2026-11-06T10:00:00Z', decision_note: null } : null);
const pendingOf = (s) => (s.request ? { id: s.request.id, status: 'pending', fields: s.request.fields } : null);
const stage = (s, fields) => { s.request = { id: 'req-1', fields: { ...(s.request?.fields ?? {}), ...fields } }; };

function businessApi(s, locale, p, method, body) {
  if (p === '/api/business/me') return { role: 'owner', permissions: 'all', partnerId: 'partner-a', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
  if (p === '/api/business/locations') return [{ id: LOC, name: 'Bistro Noor' }];
  const base = `/api/business/locations/${LOC}`;
  if (p === `${base}/profile/change-request`) return requestOf(s);
  if (p === `${base}/lg/gift-change-request`) return s.gift.pending_change ? { id: s.gift.pending_change.id, status: 'pending', proposed_fields: s.gift.pending_change.fields, gift: { title_nl: s.gift.title_nl, title_en: s.gift.title_en } } : null;
  if (p === `${base}/profile`) {
    if (method === 'PATCH') {
      s.writes.push({ p, body });
      const fields = Object.fromEntries(['description_nl', 'description_en', 'website'].filter((k) => body[k] !== undefined && body[k] !== s.live[k]).map((k) => [k, body[k]]));
      if (Object.keys(fields).length) stage(s, fields);
      return { ...s.live, pending_change: pendingOf(s), pending_change_request: requestOf(s) };
    }
    return { ...s.live, pending_change: pendingOf(s) };
  }
  if (p === `${base}/hours`) {
    if (method === 'PUT') { s.writes.push({ p, body }); stage(s, { weekly_hours: body.weekly_hours }); return { weekly_hours: body.weekly_hours, timezone: 'Europe/Amsterdam', pending_review: true }; }
    const proposed = s.request?.fields?.weekly_hours;
    return { weekly_hours: proposed ?? WEEK, timezone: 'Europe/Amsterdam', pending_review: !!proposed };
  }
  if (p === `${base}/gallery`) {
    const list = s.request?.fields?.images ?? s.live.images;
    if (method === 'GET') return { photos: list.map((url) => ({ url, category: '', alt: '', pending: !!s.request && !s.live.images.includes(url) })), pending_review: !!s.request?.fields?.images };
    s.writes.push({ p, method });
    return { photos: [] };
  }
  if (p === `${base}/gallery/order`) { s.writes.push({ p, body }); stage(s, { images: body.urls }); return { photos: [] }; }
  if (p === `${base}/lg/gifts`) return { location: { id: LOC, name: 'Bistro Noor' }, gifts: [s.gift] };
  if (p === `${base}/lg/gifts/gift-1`) {
    if (method === 'PATCH') {
      s.writes.push({ p, body });
      const fields = body.title_nl !== s.gift.title_nl ? { title_nl: body.title_nl } : {};
      if (Object.keys(fields).length) s.gift.pending_change = { id: 'gcr-1', status: 'pending', decision_note: null, fields };
      return { ...s.gift, pending_change_request: s.gift.pending_change ? { id: 'gcr-1' } : null };
    }
    return s.gift;
  }
  if (p === `${base}/lg/sales`) {
    const sale = (id, status, refund, title) => ({ id, gift_id_public: `LG-${id}`, type: 'value', status, price_paid_cents: 5000, value_cents: 5000, created_at: '2026-11-02T15:22:00Z', gift: { title_nl: title, title_en: title }, refund });
    return { sales: [sale('s1', 'delivered', { state: 'pending', amount_cents: 5000 }, 'Lopend'), sale('s2', 'delivered', { state: 'failed', amount_cents: 5000 }, 'Mislukt'), sale('s3', 'delivered', null, 'Gewoon')], page: 1, limit: 50, total: 3, summary: { revenue_cents: 15000, orders: 3 } };
  }
  return null;
}

const browser = await chromium.launch();

async function open(s, locale, viewport = PHONE) {
  const ctx = await browser.newContext({ viewport });
  const state = { leaks: [], errors: [] };
  await ctx.addInitScript(({ session, loc }) => {
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(session));
    localStorage.setItem('lg_locale', loc);
    localStorage.setItem('lg_cookie_consent', 'all');
  }, { session: SESSION, loc: locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PIXEL });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      let body = null;
      try { body = req.postDataJSON(); } catch { /* multipart */ }
      return json(businessApi(s, locale, url.pathname, req.method(), body));
    }
    if (url.hostname !== 'localhost') {
      if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com|ggpht\.com)$/.test(url.hostname)) state.leaks.push(req.url()); // the map picker's Google Maps script and tiles (19 Nov 2026)
      return route.abort();
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => state.errors.push(e.message));
  return { ctx, page, state };
}

const settled = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(400); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

for (const locale of ['nl', 'en']) {
  const c = COPY[locale];

  // Profile: hint, save, waiting state, reload keeps the proposal, live value untouched in the mock's row.
  {
    const s = freshState();
    const { ctx, page, state } = await open(s, locale);
    await page.goto(`${BASE}/business/more/profile`);
    await page.getByRole('button', { name: c.save }).waitFor({ timeout: 20000 });
    await settled(page);
    check(`${locale} profile: review hint before any change`, (await page.locator('body').innerText()).includes(c.hint));
    check(`${locale} profile: no waiting state yet`, await page.getByTestId('profile-review-note').count() === 0);

    const description = page.locator('textarea').first();
    await description.fill('Nieuwe tekst voor klanten');
    await page.getByRole('button', { name: c.save }).click();
    await page.getByText(c.savedToast).first().waitFor({ timeout: 8000 });
    await settled(page);
    const sent = s.writes.at(-1).body;
    check(`${locale} profile: first save has no request id`, sent.pending_change_id === undefined);
    check(`${locale} profile: read-only email is not turned into a change`, sent.contact.email === 'noor@test.invalid');
    let text = await page.locator('body').innerText();
    check(`${locale} profile: banner names the waiting field`, text.includes(c.banner) && text.includes(c.description));
    await page.screenshot({ path: path.join(SHOTS, `profile-${locale}.png`), fullPage: true });

    await page.reload();
    await page.getByTestId('profile-review-note').waitFor({ timeout: 15000 });
    await settled(page);
    text = await page.locator('body').innerText();
    check(`${locale} profile: waiting note after a reload`, text.includes(c.formNote));
    check(`${locale} profile: the form shows the proposal, not the live value`, await page.locator('textarea').first().inputValue() === 'Nieuwe tekst voor klanten');
    await page.getByRole('button', { name: c.save }).click();
    await settled(page);
    check(`${locale} profile: a save from the proposal sends its id`, s.writes.at(-1).body.pending_change_id === 'req-1');
    check(`${locale} profile: no crash, no overflow, nothing external`, state.errors.length === 0 && !(await overflow(page)) && state.leaks.length === 0, [...state.errors, ...state.leaks].join('; '));
    await ctx.close();
  }

  // Hours
  {
    const s = freshState();
    const { ctx, page, state } = await open(s, locale);
    await page.goto(`${BASE}/business/more/hours`);
    await page.getByTestId('hours-monday').waitFor({ timeout: 20000 });
    await settled(page);
    check(`${locale} hours: no note before a change`, await page.getByTestId('hours-review-note').count() === 0);
    await page.getByTestId('hours-tuesday').getByRole('switch').click();
    await page.locator('button', { hasText: locale === 'nl' ? 'Openingstijden opslaan' : 'Save opening hours' }).click();
    await page.getByTestId('hours-review-note').waitFor({ timeout: 8000 });
    await settled(page);
    const text = await page.locator('body').innerText();
    check(`${locale} hours: waiting note and global banner after saving`, text.includes(c.hours) && text.includes(c.banner));
    await page.screenshot({ path: path.join(SHOTS, `hours-${locale}.png`), fullPage: true });
    check(`${locale} hours: no crash, no overflow`, state.errors.length === 0 && !(await overflow(page)), state.errors.join('; '));
    await ctx.close();
  }

  // Gallery
  {
    const s = freshState();
    stage(s, { images: [IMG(2), IMG(1), IMG(3)] });
    const { ctx, page, state } = await open(s, locale);
    await page.goto(`${BASE}/business/more/gallery`);
    await page.getByTestId('gallery-review-note').waitFor({ timeout: 20000 });
    await settled(page);
    const text = await page.locator('body').innerText();
    check(`${locale} gallery: waiting note`, text.includes(c.gallery));
    const pills = await page.getByText(c.badge, { exact: true }).count();
    check(`${locale} gallery: only the new photo is marked`, pills === 1, String(pills));
    check(`${locale} gallery: banner says photos`, text.includes(c.photos));
    await page.screenshot({ path: path.join(SHOTS, `gallery-${locale}.png`), fullPage: true });
    check(`${locale} gallery: no crash, no overflow`, state.errors.length === 0 && !(await overflow(page)), state.errors.join('; '));
    await ctx.close();
  }

  // Gift: list badge, detail note, Edit opens the proposal
  {
    const s = freshState();
    s.gift.pending_change = { id: 'gcr-1', status: 'pending', decision_note: null, fields: { title_nl: 'Nieuw tegoed', description_nl: 'Nieuw' } };
    const { ctx, page, state } = await open(s, locale);
    await page.goto(`${BASE}/business/gifts`);
    await page.getByTestId('gift-waiting-badge').first().waitFor({ timeout: 20000 });
    await settled(page);
    await page.screenshot({ path: path.join(SHOTS, `gift-list-${locale}.png`), fullPage: true });
    check(`${locale} gift list: badge on the row`, (await page.getByTestId('gift-waiting-badge').first().innerText()).toLowerCase() === c.badge.toLowerCase());

    await page.goto(`${BASE}/business/gifts/gift-1`);
    await page.getByTestId('gift-review-note').waitFor({ timeout: 15000 });
    await settled(page);
    const text = await page.getByTestId('gift-review-note').innerText();
    check(`${locale} gift detail: note says what customers see`, text.includes(c.giftNote));
    check(`${locale} gift detail: names the fields`, text.includes(c.description));
    await page.screenshot({ path: path.join(SHOTS, `gift-detail-${locale}.png`), fullPage: true });

    await page.getByRole('button', { name: locale === 'nl' ? 'Bewerken' : 'Edit', exact: true }).click();
    await page.waitForURL('**/business/gifts/create/details', { timeout: 15000 });
    await settled(page);
    const wizard = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-gift-wizard-draft') ?? '{}').state);
    check(`${locale} gift wizard: opens the proposal and remembers the request`, wizard?.details?.name === 'Nieuw tegoed' && wizard?.editingPendingChangeId === 'gcr-1', JSON.stringify(wizard?.details?.name));
    check(`${locale} gift: no crash, no overflow`, state.errors.length === 0 && !(await overflow(page)), state.errors.join('; '));
    await ctx.close();
  }

  // Sales list
  {
    const s = freshState();
    const { ctx, page, state } = await open(s, locale);
    await page.goto(`${BASE}/business/sales`);
    await page.getByTestId('sale-refund-badge').first().waitFor({ timeout: 20000 });
    await settled(page);
    const badges = (await page.getByTestId('sale-refund-badge').allInnerTexts()).map((b) => b.toLowerCase());
    check(`${locale} sales: pending and failed refund each have their label, the plain sale none`, badges.length === 2 && badges[0] === c.refundPending.toLowerCase() && badges[1] === c.refundFailed.toLowerCase(), badges.join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `sales-${locale}.png`), fullPage: true });
    // A long label in a narrow column squeezes the title and runs over the date without overflowing the page.
    const rows = await page.locator('main li, li').evaluateAll((items) => items.filter((li) => li.querySelector('[data-testid="sale-refund-badge"]')).map((li) => {
      const badge = li.querySelector('[data-testid="sale-refund-badge"]').getBoundingClientRect();
      const title = li.querySelector('p').getBoundingClientRect();
      const date = li.querySelectorAll('p')[1].getBoundingClientRect();
      return { titleWidth: title.width, clear: badge.top >= date.bottom - 1, inside: badge.right <= li.getBoundingClientRect().right };
    }));
    check(`${locale} sales: the badge leaves the title its width and does not cover the date`, rows.length === 2 && rows.every((r) => r.titleWidth > 100 && r.clear && r.inside), JSON.stringify(rows));
    check(`${locale} sales: no crash, no overflow`, state.errors.length === 0 && !(await overflow(page)), state.errors.join('; '));
    await ctx.close();
  }
}

// Admin review screens
{
  const seen = [];
  const request = {
    id: 'req-1', status: 'pending', updated_at: '2026-11-06T10:00:00.123456+00:00', requested_at: '2026-11-06T09:00:00Z', location_id: LOC, partner_id: 'partner-a',
    location: { id: LOC, name: 'Bistro Noor' }, partner: { id: 'partner-a', name: 'Noor', email: 'noor@test.invalid' },
    previous_fields: { description_nl: 'Oud', images: [IMG(1)], weekly_hours: null, contact: { phone: '020' } },
    proposed_fields: { description_nl: 'Nieuw', images: [IMG(1), IMG(2)], weekly_hours: { ...WEEK, friday: [{ open: '12:00', close: '15:00' }, { open: '17:00', close: '22:00' }] }, contact: { phone: '030', email: 'n@test.invalid' } },
  };
  const gift = {
    id: 'gcr-1', status: 'pending', updated_at: '2026-11-06T10:00:00.5+00:00', requested_at: '2026-11-06T09:00:00Z', gift_id: 'gift-1', partner_id: 'partner-a', gift: { id: 'gift-1', title_nl: 'Tegoed', title_en: 'Credit' }, partner: { id: 'partner-a', name: 'Noor', email: 'noor@test.invalid' },
    previous_fields: { title_nl: 'Tegoed', image_url: IMG(1), inclusions: ['Koffie'], is_flexible_value: false, reference_value_cents: 5000 },
    proposed_fields: { title_nl: 'Nieuw', image_url: IMG(2), inclusions: ['Koffie', 'Taart'], is_flexible_value: true, reference_value_cents: 7900 },
  };
  let refuseNext = true;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  const leaks = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    // apiFetch sends credentials, and a browser refuses `*` for those.
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PIXEL });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin' });
      if (p === '/api/admin/profile-changes/req-1') return json(request);
      if (p === '/api/admin/gift-changes/gcr-1') return json(gift);
      if (p.endsWith('/approve')) {
        seen.push({ p, body: req.postDataJSON() });
        if (refuseNext) { refuseNext = false; const message = 'The business changed this request while you were reviewing it. Reload to see the latest version.'; return json({ error: message, message, code: 'request_changed' }, 409); }
        return json({ ...request, status: 'approved' });
      }
      return json({});
    }
    if (url.hostname !== 'localhost') { leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${ADMIN}/admin/profile-changes/req-1`);
  await page.getByText('Description (NL)').waitFor({ timeout: 20000 });
  await settled(page);
  const text = await page.locator('body').innerText();
  check('admin profile: readable labels', ['Photos, in order', 'Opening hours', 'Contact'].every((l) => text.includes(l)));
  check('admin profile: photos are shown as photos', await page.locator('table img').count() === 3, String(await page.locator('table img').count()));
  check('admin profile: hours read as times, split periods included', text.includes('12:00–15:00, 17:00–22:00') && text.includes('Closed'));
  check('admin profile: no [object Object]', !text.includes('[object Object]'));
  await page.screenshot({ path: path.join(SHOTS, 'admin-profile.png'), fullPage: true });

  await page.getByRole('button', { name: /approve/i }).first().click();
  await page.getByText('The business changed this request').waitFor({ timeout: 8000 });
  check('admin profile: approve sends the version Admin saw', seen.at(-1)?.body?.expected_updated_at === request.updated_at, JSON.stringify(seen.at(-1)?.body));
  check('admin profile: a refused approve explains why', true);

  await page.goto(`${ADMIN}/admin/gift-changes/gcr-1`);
  await page.getByText('Title (NL)').waitFor({ timeout: 20000 });
  await settled(page);
  const giftText = await page.locator('body').innerText();
  check('admin gift: new fields readable', ['Main image', "What's included", 'Flexible value', 'Koffie, Taart', '€79.00', 'Yes'].every((l) => giftText.includes(l)));
  await page.screenshot({ path: path.join(SHOTS, 'admin-gift.png'), fullPage: true });
  await page.getByRole('button', { name: /approve/i }).first().click();
  await settled(page);
  check('admin gift: approve sends the version Admin saw', seen.at(-1)?.body?.expected_updated_at === gift.updated_at);
  check('admin: no crash, nothing external', errors.length === 0 && leaks.length === 0, [...errors, ...leaks].join('; '));
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
