// Client answer 4 (Google listing links: queue + business page approve / reject / unlink / pick by Place ID) and LG.pdf point 4 (Gift
// Calendar annual dates warning on the dashboard + calendar page), in a real browser against the admin `next start` build.
// API mocked with state; nothing leaves localhost. NL (the portal default) and EN, desktop and phone.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-google-links-30nov.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-google-links-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; if (!c) console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); };

const OURS = { id: 'loc-1', name: 'Soulfood Originals', address: 'Snelly, 38, Amsterdamstraat, Haarlem, 2032 PR', postcode: null, city: 'Haarlem', coordinates: { lat: 52.379, lng: 4.6478 }, active: true };
const initialLinks = () => [
  { id: 'lk-pending', location_id: 'loc-1', place_id: 'ChIJsnelly0001', status: 'pending', source: 'business', google_name: '"Snelly"SUR.IND.AFHAAL', google_address: 'Amsterdamstraat 38, 2032 PR Haarlem, Nederland', distance_m: 2, match_score: 0.5, match_reason: 'address_only', decision_note: null },
  { id: 'lk-auto', location_id: 'loc-2', place_id: 'ChIJhappy00001', status: 'auto', source: 'auto', google_name: 'Happy Pizza Haarlem', google_address: 'Amsterdamstraat 66, 2032 PS Haarlem, Nederland', distance_m: 0, match_score: 1, match_reason: 'name_and_address', decision_note: null },
];
const GAPS = { checked_years: [2027, 2028], next_year_window: true, warning_from: '2027-09-01', items: [
  { id: 'h-eid', name_nl: 'Suikerfeest', name_en: 'Eid al-Fitr', missing_years: [2028], set_years: [2026, 2027] },
  { id: 'h-diwali', name_nl: 'Diwali', name_en: 'Diwali', missing_years: [2028], set_years: [2026, 2027] },
] };
const HOLIDAYS = [
  { id: 'h-eid', name_nl: 'Suikerfeest', name_en: 'Eid al-Fitr', country_code: 'GLOBAL', rule_type: 'explicit_dates', explicit_dates: { 2026: '2026-03-20', 2027: '2027-03-09' }, is_default: true, in_catalogue: true, active: true, duration_days: 1, weekend_shift: 'none' },
  { id: 'h-xmas', name_nl: 'Kerst', name_en: 'Christmas', country_code: 'NL', rule_type: 'fixed_date', rule_month: 12, rule_day: 25, is_default: true, in_catalogue: true, active: true, duration_days: 2, weekend_shift: 'none' },
];

const browser = await chromium.launch();
async function open(width, locale) {
  const st = { links: initialLinks(), decisions: [], manual: [] };
  const counts = () => Object.fromEntries(['auto', 'approved', 'pending', 'rejected', 'unlinked'].map((s) => [s, st.links.filter((l) => l.status === s).length]));
  const locState = () => {
    const rows = st.links.filter((l) => l.location_id === 'loc-1');
    return { available: true, configured: true, auto_link: true, ours: OURS, live: rows.find((r) => ['auto', 'approved'].includes(r.status)) ?? null, pending: rows.filter((r) => r.status === 'pending'), history: rows.filter((r) => ['rejected', 'unlinked'].includes(r.status)), saved_place_id: null };
  };
  const business = () => {
    const links = locState();
    return {
      id: 'loc-1', name: OURS.name, active: true, category: 'Eat & Drink', website: null, contact: {}, description_nl: null, description_en: null, opening_hours: null, weekly_hours: null, images: [],
      partner: { id: 'p-1', name: OURS.name, onboarding_status: 'live', status: 'active' },
      location: { address: OURS.address, postcode: null, city: 'Haarlem', coordinates: OURS.coordinates, updated_at: '2026-11-30T10:00:00Z' },
      geocoding_status: 'VALID', give_admin_notes: null, selectable_for_give: true, selectable_for_give_reasons: [], business_preferences: null, gifts: [],
      find_here: { available: false, selected: [], options: [] },
      google_place: { available: true, configured: true, place_id: links.live?.place_id ?? null, rating: links.live ? { rating: 4.4, count: 31, url: null, name: links.live.google_name } : null, links },
    };
  };
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((loc) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', loc); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; const m = req.method();
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
      if (p === '/api/admin/dashboard') return json({ needs_attention: {}, lg: { businesses_live: 1, gifts_published: 1, gifts_total: 1, purchases: 0, revenue_cents: 0 } });
      if (p === '/api/admin/actions') return json({ counts: { total: 0, urgent: 0 }, items: [] });
      if (p === '/api/admin/calendar-holidays/date-gaps') return json(GAPS);
      if (p === '/api/admin/calendar-holidays') return json({ holidays: HOLIDAYS });
      if (p === '/api/admin/google-links') {
        const s = url.searchParams.get('status') ?? 'pending';
        return json({ available: true, configured: true, auto_link: true, counts: counts(), items: st.links.filter((l) => s === 'all' || l.status === s).map((l) => ({ ...l, ours: l.location_id === 'loc-1' ? OURS : { id: 'loc-2', name: 'Happy pizza', address: 'Amsterdamstraat 66, 2032 PS Haarlem' } })) });
      }
      const dm = p.match(/^\/api\/admin\/google-links\/([^/]+)\/decision$/);
      if (dm && m === 'POST') {
        const b = req.postDataJSON(); st.decisions.push({ id: dm[1], ...b });
        const row = st.links.find((l) => l.id === dm[1]);
        const status = { approve: 'approved', reject: 'rejected', unlink: 'unlinked' }[b.decision];
        if (status === 'approved') st.links.filter((l) => l.location_id === row.location_id && l !== row && ['auto', 'approved', 'pending'].includes(l.status)).forEach((l) => { l.status = 'unlinked'; l.decision_note = 'replaced'; });
        row.status = status;
        return json(row.location_id === 'loc-1' ? locState() : { ours: { id: row.location_id } });
      }
      if (p === '/api/admin/give/business/loc-1/google-place' && m === 'PATCH') {
        const b = req.postDataJSON(); st.manual.push(b.place_id);
        if (b.place_id && !/^[A-Za-z0-9_-]{10,300}$/.test(b.place_id)) return json({ error: 'invalid_place_id' }, 400);
        st.links.filter((l) => l.location_id === 'loc-1' && ['auto', 'approved', 'pending'].includes(l.status)).forEach((l) => { l.status = 'unlinked'; l.decision_note = 'replaced'; });
        if (b.place_id) st.links.push({ id: `lk-${st.manual.length}`, location_id: 'loc-1', place_id: b.place_id, status: 'approved', source: 'admin', google_name: 'Soulfood Originals', google_address: 'Hagestraat 1, 2011 CT Haarlem', distance_m: 40, match_score: 0.6, match_reason: 'name_and_distance', decision_note: null });
        return json(business());
      }
      if (p === '/api/admin/give/business/loc-1') return json(business());
      // the business page's Availability panel (pre-existing) needs its real response shape, else the page error boundary shows
      if (p === '/api/admin/availability/location/loc-1') return json({ state: 'live', consumer_state: 'live', reason: '', effect: null, history: [], outstanding: { unredeemed_instances: 0, outstanding_balance_cents: 0, open_delivery_requests: 0 } });
      if (p === '/api/admin/locations/loc-1/logo') return json({ logo_url: null, pending_url: null, status: 'none', review_note: null });
      return json([]);
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  return { ctx, page, st, errs };
}

for (const width of [1280, 390]) {
  for (const locale of ['nl', 'en']) {
    const tag = `${width}px ${locale}`;
    const nl = locale === 'nl';
    // Queue: pending tab, reject the Soulfood -> Snelly suggestion; automatic tab shows the Happy pizza link
    {
      const { ctx, page, st, errs } = await open(width, locale);
      await page.goto(`${ADMIN}/lg-admin/google-links`, { waitUntil: 'networkidle' });
      await page.getByTestId('google-links-item').first().waitFor({ timeout: 20000 }).catch(() => {});
      check(`${tag} queue lists the pending suggestion`, await page.getByTestId('google-links-item').count() === 1);
      const card = await page.getByTestId('google-link-card').first().innerText();
      check(`${tag} our name and Google's side by side`, card.includes('Soulfood Originals') && card.includes('Snelly'));
      check(`${tag} reason + status text in the right language`, nl ? card.includes('Alleen het adres komt overeen') && card.includes('Te controleren') : card.includes('Only the address matches') && card.includes('To check'), card.slice(0, 200));
      await page.getByTestId('google-link-reject').first().click();
      await page.waitForTimeout(500);
      check(`${tag} reject sent`, st.decisions.at(-1)?.id === 'lk-pending' && st.decisions.at(-1)?.decision === 'reject');
      await page.getByTestId('google-links-empty').waitFor({ timeout: 5000 }).catch(() => {});
      check(`${tag} rejected suggestion leaves the queue`, await page.getByTestId('google-links-item').count() === 0);
      await page.getByTestId('google-links-tab-rejected').click();
      await page.getByTestId('google-links-item').first().waitFor({ timeout: 5000 }).catch(() => {});
      check(`${tag} rejected tab shows it with "link again"`, await page.getByTestId('google-link-approve').count() === 1 && (await page.getByTestId('google-link-approve').innerText()).includes(nl ? 'Opnieuw koppelen' : 'Link again'));
      await page.getByTestId('google-links-tab-auto').click();
      await page.waitForTimeout(400);
      check(`${tag} automatic tab lists the automatic link with unlink`, (await page.getByTestId('google-links-queue').innerText()).includes('Happy Pizza Haarlem') && await page.getByTestId('google-link-unlink').count() === 1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${tag} queue: no horizontal scroll`, overflow <= 1, String(overflow));
      if (width === 1280 || locale === 'nl') await page.screenshot({ path: `${SHOTS}/queue-${width}-${locale}.png`, fullPage: true });
      check(`${tag} queue: no page errors ${errs.join(' | ')}`, errs.length === 0);
      await ctx.close();
    }
    // Business page: approve the pending link, then pick another listing by Place ID
    {
      const { ctx, page, st, errs } = await open(width, locale);
      await page.goto(`${ADMIN}/lg-admin/give/business/loc-1`, { waitUntil: 'networkidle' });
      await page.getByTestId('google-place-pending').waitFor({ timeout: 20000 }).catch(() => {});
      check(`${tag} business page shows the uncertain match, not linked`, await page.getByTestId('google-place-pending').count() === 1 && await page.getByTestId('google-place-not-linked').count() === 1);
      await page.getByTestId('google-place-pending').getByTestId('google-link-approve').click();
      await page.getByTestId('google-place-linked').waitFor({ timeout: 5000 }).catch(() => {});
      check(`${tag} approve links it`, st.decisions.at(-1)?.decision === 'approve' && await page.getByTestId('google-place-linked').count() === 1);
      check(`${tag} approved status shown`, (await page.getByTestId('google-place-linked').innerText()).includes(nl ? 'Goedgekeurd' : 'Approved'));
      await page.getByTestId('google-place-id-input').fill('bad');
      await page.getByTestId('google-place-id-link').click();
      await page.waitForTimeout(400);
      check(`${tag} invalid Place ID refused`, (await page.locator('[role="alert"]').allInnerTexts()).some((t) => t.includes(nl ? 'geen geldige' : 'not a valid')));
      await page.getByTestId('google-place-id-input').fill('ChIJsoulfood0001');
      await page.getByTestId('google-place-id-link').click();
      await page.waitForTimeout(600);
      check(`${tag} Place ID linked by hand`, st.manual.at(-1) === 'ChIJsoulfood0001' && (await page.getByTestId('google-place-linked').innerText()).includes('Hagestraat'));
      await page.getByTestId('google-place-history-toggle').click();
      check(`${tag} replaced listing in the history`, (await page.getByTestId('google-link-card').count()) >= 2);
      if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/business-${width}.png`, fullPage: true });
      check(`${tag} business page: no page errors ${errs.join(' | ')}`, errs.length === 0);
      await ctx.close();
    }
    // Dashboard + calendar page: annual dates warning
    {
      const { ctx, page, errs } = await open(width, locale);
      await page.goto(`${ADMIN}/lg-admin`, { waitUntil: 'networkidle' });
      await page.getByTestId('calendar-date-gaps').waitFor({ timeout: 20000 }).catch(() => {});
      const banner = (await page.getByTestId('calendar-date-gaps').innerText().catch(() => '')) ?? '';
      check(`${tag} dashboard warning lists the occasions`, banner.includes('Suikerfeest') && banner.includes('Diwali') && banner.includes('2028'));
      check(`${tag} dashboard warning in the right language`, nl ? banner.includes('Giftkalender: 2 gelegenheden zonder datum') : banner.includes('Gift Calendar: 2 occasions without a date'), banner.slice(0, 120));
      await page.getByTestId('calendar-date-gaps-link').click();
      await page.waitForURL('**/lg-admin/calendar-holidays', { timeout: 10000 }).catch(() => {});
      await page.getByTestId('holiday-date-missing').first().waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} link opens the calendar page`, page.url().endsWith('/lg-admin/calendar-holidays'));
      check(`${tag} calendar page: banner + row badge on the missing one only`, await page.getByTestId('calendar-date-gaps').count() === 1 && await page.getByTestId('holiday-date-missing').count() === 1);
      const badge = await page.getByTestId('holiday-date-missing').innerText().catch(() => '');
      check(`${tag} badge text`, badge.includes(nl ? 'Datum ontbreekt voor 2028' : 'Date missing for 2028'), badge);
      const body = await page.locator('body').innerText();
      check(`${tag} set years shown in the rule column`, body.includes(nl ? 'Specifieke datums: 2026, 2027' : 'Specific dates: 2026, 2027'));
      if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/calendar-${width}.png`, fullPage: true });
      check(`${tag} calendar: no page errors ${errs.join(' | ')}`, errs.length === 0);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
