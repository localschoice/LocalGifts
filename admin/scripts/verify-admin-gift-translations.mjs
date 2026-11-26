// #62 Admin Gift Translations: the Gift review sheet shows NL | EN name + description, a completeness status, and Admin can edit
// them before approving (saved through PATCH /api/admin/give/gifts/:id). Admin `next start` build, API mocked with state.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-gift-translations.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-gift-tr-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else { fail += 1; console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); } };

const browser = await chromium.launch();
for (const [width, locale] of [[1280, 'en'], [390, 'nl']]) {
  const tag = `${width}px ${locale}`;
  const gift = { id: 'g-1', type: 'offer', title_nl: 'Diner voor twee', title_en: '', description_nl: 'Drie gangen.', description_en: null, category: 'eat_drink', price_cents: 7900, value_cents: null, reference_value_cents: 9500, reference_value_verified_at: '2026-11-20T10:00:00Z', offer_conditions_nl: null, offer_conditions_en: null, status: 'draft' };
  const st = { patches: [] };
  const review = () => ({ id: 'r-1', gift_id: 'g-1', partner_id: 'p-1', location_id: 'loc-1', status: 'pending', note: null, requested_at: '2026-11-25T10:00:00Z', created_at: '2026-11-25T10:00:00Z', gift: { ...gift }, location: { id: 'loc-1', name: 'Bistro Noor' }, partner: { id: 'p-1', name: 'Bistro Noor', onboarding_status: 'live' } });
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', l); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/classification/options') return json({ categories: [], moments: [], interests: [], cuisines: [], options: [] });
    if (p === '/api/admin/gift-classification/g-1') return json({ category_ids: [], moment_ids: [], interest_ids: [], cuisine_ids: [], option_ids: [] });
    if (p === '/api/admin/lg/gift-reviews') return json({ reviews: [review()], page: 1, limit: 20, total: 1 });
    if (p === '/api/admin/give/gifts/g-1' && req.method() === 'PATCH') { const b = req.postDataJSON(); st.patches.push(b); Object.assign(gift, b); return json({ ...gift }); }
    if (p === '/api/admin/give/gifts/g-1') return json({ ...gift, give_settings: { category: null, preferences: [], occasions: [], wishes: [], goal_wishes: [], attributes: [] }, taxonomy_options: { categories: [], occasions: [] } });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${ADMIN}/lg-admin/gifts?tab=gift-reviews&status=pending`, { waitUntil: 'networkidle' });
  await page.getByText('Diner voor twee').first().click({ timeout: 20000 });
  const panel = page.getByTestId('gift-translations');
  await panel.waitFor({ timeout: 10000 }).catch(() => {});
  check(`${tag} translations panel in the review sheet`, await panel.count() === 1);
  check(`${tag} NL and EN columns`, await page.getByTestId('gift-tr-col-nl').count() === 1 && await page.getByTestId('gift-tr-col-en').count() === 1);
  const status = page.getByTestId('gift-translations-status');
  check(`${tag} incomplete status lists the missing English fields`, await status.getAttribute('data-complete') === 'false' && /Name \(EN\)|Naam \(EN\)/.test(await status.innerText()) && /Description \(EN\)|Beschrijving \(EN\)/.test(await status.innerText()), await status.innerText());
  if (locale === 'nl') check(`${tag} panel in Dutch`, /Vertalingen/i.test(await panel.innerText()) && /Naam \(EN\)/.test(await status.innerText()) && /Vertaling onvolledig/.test(await status.innerText()), await panel.innerText());
  await page.getByTestId('gift-translations-edit').click();
  await page.getByTestId('gift-tr-title_en').fill('Dinner for two');
  await page.getByTestId('gift-tr-description_en').fill('Three courses.');
  await page.getByTestId('gift-translations-save').click();
  await page.waitForTimeout(600);
  check(`${tag} save sends only the changed fields`, JSON.stringify(st.patches.at(-1)) === JSON.stringify({ title_en: 'Dinner for two', description_en: 'Three courses.' }), JSON.stringify(st.patches));
  check(`${tag} status turns complete after saving`, await status.getAttribute('data-complete') === 'true');
  check(`${tag} saved English shown`, (await page.getByTestId('gift-tr-col-en').innerText()).includes('Dinner for two'));
  await page.screenshot({ path: `${SHOTS}/review-${width}-${locale}.png`, fullPage: true });
  check(`${tag} no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
