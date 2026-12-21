// Client report 21 Dec 2026: guided onboarding (Admin) stuck at Step 3 because the first Gift was saved with 365 days of validity
// (below the 24-month minimum) and there was no field to change it. This drives the real Admin wizard (API mocked, with the server's
// validity rule mirrored) through Step 3 for a new Gift and for an old 365-day draft, NL + EN, phone + desktop.
//   ADMIN=http://localhost:3472 node scripts/verify-admin-assisted-validity.mjs   (run from local-gifts/scripts as a _tmp copy)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const ADMIN = process.env.ADMIN || 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-assisted-validity-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass += 1; else { fail += 1; console.log('FAIL', name, extra); } };

const MIN = 731;
const browser = await chromium.launch();

async function run({ width, locale, savedValidity }) {
  const tag = `${locale} ${width}px ${savedValidity ?? 'new'}`;
  const st = { saves: [], stored: savedValidity ?? null };
  const gift = () => ({ id: 'g-1', location_id: 'loc-1', status: 'draft', type: 'value', category: 'eat_drink', title_nl: 'Diner', title_en: 'Dinner',
    price_cents: 5000, value_cents: 5000, validity_days: st.stored });
  const readiness = () => {
    const short = st.stored != null && st.stored < MIN;
    return { locationComplete: true, locationIssue: null, giftCount: 1, giftComplete: !short, giftIssue: short ? 'A Gift must be valid for at least 24 months from issue / purchase.' : null, payoutComplete: true, payoutIssue: null };
  };
  const detail = () => ({
    partner: { id: 'p-1', name: 'Bistro Noor', email: 'noor@zaak.test', locale: 'nl', onboarding_status: 'draft' },
    location: { id: 'loc-1', name: 'Bistro Noor', address: 'Zijlstraat 12, Haarlem', coordinates: { lat: 52.38, lng: 4.63 }, category: 'Restaurants', contact: { phone: '+31612345678' }, kvk_number: '12345678' },
    gift: gift(),
    payout: { account_holder_name: 'Noor BV', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO' },
    subscription: null, latestPaymentAttempt: null, reviews: [], readiness: readiness(), currentStep: 3,
  });
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((loc) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', loc); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-allow-credentials': 'true' }, body: JSON.stringify(body) });
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.port === '3472' && !url.pathname.startsWith('/api/')) return route.continue();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/onboarding/assisted/options') return json({ locationCategories: [{ id: 'c1', name: 'Restaurants' }], giftCategories: ['eat_drink', 'shops', 'experiences', 'services_care'], giftTypes: ['value', 'offer'], valueDenominationsCents: [2500, 5000, 7500, 10000], plans: [{ key: 'day_one', label: 'Day One', price_cents: 9900, total_cents: 11979 }] });
    if (p === '/api/admin/onboarding/assisted/drafts') return json({ drafts: [] });
    if (p === '/api/admin/onboarding/assisted/drafts/p-1') return json(detail());
    if (p === '/api/admin/onboarding/assisted/save-draft') {
      const body = req.postDataJSON(); st.saves.push(body);
      // mirror of the fixed server: a missing / too-short period becomes 24 months
      const v = body.gift?.validity_days ?? st.stored;
      st.stored = v == null || v < MIN ? MIN : v;
      return json({ partnerId: 'p-1', ...detail() });
    }
    return json({});
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${ADMIN}/lg-admin/onboarding/assisted?partnerId=p-1&step=3`, { waitUntil: 'networkidle' });
  const sel = page.getByTestId('gift-validity');
  if (!(await sel.waitFor({ timeout: 30000 }).then(() => true, () => false))) {
    await page.screenshot({ path: `${SHOTS}/fail-${locale}-${width}.png`, fullPage: true });
    check(`${tag} validity field shown`, false, (await page.locator('main').innerText().catch(() => '')).slice(0, 300));
    await ctx.close(); return;
  }
  check(`${tag} validity field shown`, true);
  const std = locale === 'nl' ? '24 maanden (standaard)' : '24 months (standard)';
  check(`${tag} default is 24 months`, (await sel.innerText()).includes(std), await sel.innerText());
  await sel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/step3-${locale}-${width}-${savedValidity ?? 'new'}.png` });

  // choices are the same as the regular Gift maker
  await sel.click();
  const opts = await page.getByRole('option').allInnerTexts();
  check(`${tag} options 24/36/48 months`, opts.length === 3 && opts.join('|').match(/24.*\|36.*\|48/) != null, opts.join(' | '));
  await page.getByRole('option').nth(1).click();
  await page.waitForTimeout(2500); // autosave
  check(`${tag} choosing 36 months saves 1096 days`, st.saves.some((s) => s.gift?.validity_days === 1096), JSON.stringify(st.saves.map((s) => s.gift?.validity_days)));
  await sel.click();
  await page.getByRole('option').first().click();
  await page.waitForTimeout(500);

  // autosave sends the value just typed, not the one before it (same fix covers every field)
  await page.locator('#gift-cond-nl').fill('Geldig di t/m zo');
  await page.waitForTimeout(2500);
  check(`${tag} autosave sends the latest typed text`, st.saves.at(-1)?.gift?.offer_conditions_nl === 'Geldig di t/m zo', JSON.stringify(st.saves.at(-1)?.gift?.offer_conditions_nl));

  // Save & Next -> Step 4, with a valid period
  st.saves.length = 0;
  await page.getByRole('button', { name: /Save & Next|Opslaan & volgende|Opslaan en volgende|Joint Review|Gezamenlijke/i }).last().click();
  await page.waitForTimeout(2000);
  const last = st.saves.at(-1);
  check(`${tag} Step 3 save sends 731 days`, last?.gift?.validity_days === 731, JSON.stringify(last?.gift));
  check(`${tag} stored period meets the 24-month rule`, st.stored >= MIN, String(st.stored));
  check(`${tag} moves on to Step 4`, await page.getByText(/Step 4: Joint Review|Stap 4/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), page.url());
  const errText = await page.locator('[role=alert], .text-destructive').allInnerTexts().catch(() => []);
  check(`${tag} no error shown`, !errText.some((t) => /24 (months|maanden)|Failed|mislukt/i.test(t)), errText.join(' | '));
  check(`${tag} no page errors`, errs.length === 0, errs.join(' | '));
  await page.screenshot({ path: `${SHOTS}/step4-${locale}-${width}-${savedValidity ?? 'new'}.png` });
  await ctx.close();
}

for (const [width, locale] of [[390, 'nl'], [1280, 'en']]) {
  await run({ width, locale, savedValidity: 365 }); // draft saved before the fix
  await run({ width, locale, savedValidity: null }); // no period yet
}
await browser.close();
console.log(`admin-assisted-validity: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
