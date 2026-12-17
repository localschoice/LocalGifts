// Selected Partners (client brief 15 Dec 2026, V3): Admin offer picker on the business review (approve with an offer), the offer
// panel (email log, resend, reissue) after approval, and the Selected Partners page (follow-up, reminder settings, report + CSV).
// Real browser against the admin `next start` build; API mocked with state, nothing leaves localhost.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-selected-partners.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-selected-partners-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };

const offer = (m, extra = {}) => {
  const fee = Math.round((9900 * (12 - m)) / 12); const vat = Math.round(fee * 0.21);
  return { id: `offer-${m}`, version: 1, status: 'approved', free_months: m, selected_partner: m > 0, standard_fee_cents: 9900, annual_fee_cents: fee, vat_rate_bps: 2100, vat_cents: vat, total_cents: fee + vat, currency: 'EUR', benefit_percent: Math.round((m / 12) * 100), approved_at: '2026-12-16T09:00:00Z', locked_at: null, ...extra };
};
const OPTIONS = [0, 3, 6, 9].map((m) => offer(m));

const browser = await chromium.launch();
for (const [width, locale] of [[1280, 'nl'], [390, 'en']]) {
  const tag = `${locale} ${width}px`;
  const st = { status: 'in_review', approves: [], reissues: [], resends: [], settingsPut: [], offer: null, versions: [] };
  const partner = () => ({ id: 'p-1', name: 'Bloemenzaak Anna', email: 'anna@zaak.test', onboarding_status: st.status, phone_verified: true, in_person_verified: false, onboarding_gift_id: 'g-1', created_at: '2026-12-01T00:00:00Z', locale: 'nl' });
  const detail = () => ({
    partner: partner(),
    location: { id: 'loc-1', name: 'Bloemenzaak Anna', address: 'Zijlstraat 12, 2011 TN Haarlem', city: 'Haarlem', images: [], contact: {}, category: 'Shops' },
    gift: { id: 'g-1', type: 'value', title_nl: 'Cadeaubon', title_en: 'Gift card', status: 'draft', price_cents: 2500, translation_checked_at: '2026-12-01T00:00:00Z' },
    reviews: [{ id: 'rev-1', revision: 1, status: st.status === 'in_review' ? 'in_review' : 'approved', created_at: '2026-12-10T00:00:00Z', snapshot: {} }],
    latest_review: { id: 'rev-1', revision: 1, status: 'in_review', created_at: '2026-12-10T00:00:00Z', snapshot: {} },
    changed_since_submission: [], subscription: null, latest_paid_invoice: null, audit_history: [], payout_details: null, mollie: null,
  });
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((loc) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', loc); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.origin === ADMIN) return route.continue();
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/onboarding/reviews/p-1') return json(detail());
    if (p === '/api/admin/classification/options') return json({ categories: [], moments: [], interests: [], cuisines: [], options: [] });
    if (p.startsWith('/api/admin/gift-classification/')) return json({ category_ids: [], moment_ids: [], interest_ids: [], cuisine_ids: [], option_ids: [] });
    if (p === '/api/admin/selected-partners/offers') return json({ offers: OPTIONS });
    if (p === '/api/admin/partners/p-1/approve' && m === 'POST') {
      const b = req.postDataJSON(); st.approves.push(b);
      st.status = 'approved_awaiting_payment';
      st.offer = offer(b.offer_free_months ?? 0); st.versions = [st.offer];
      return json({ partner: partner(), offer: st.offer });
    }
    if (p === '/api/admin/partners/p-1/offer' && m === 'GET') {
      return json({ current: st.rejoin ? null : st.offer, paid: st.rejoin ? st.offer : null, versions: st.versions.map((v) => ({ ...v, reason: v.version === 2 ? 'Correctie' : null, assigned_by: 'admin-1', assigned_at: '2026-12-16T09:00:00Z' })),
        emails: st.offer?.selected_partner ? [{ id: 'em-1', offer_id: st.offer.id, kind: 'approval', status: 'sent', attempts: 1, sent_at: '2026-12-16T09:01:00Z', resent_count: st.resends.length, last_error: null, created_at: '2026-12-16T09:00:00Z', updated_at: '2026-12-16T09:01:00Z' }] : [],
        reminder_settings: { enabled: true, first_after_hours: 48, second_after_hours: 168 }, ...(st.rejoin ? { rejoin: true, can_assign: true } : {}) });
    }
    if (p === '/api/admin/partners/p-1/offer/reissue' && m === 'POST') {
      const b = req.postDataJSON(); st.reissues.push(b);
      const prev = st.offer; prev.status = 'superseded';
      st.offer = offer(b.free_months, { id: `offer-v2-${b.free_months}`, version: 2 }); st.versions = [st.offer, prev];
      return json({ data: st.offer, offer: st.offer });
    }
    if (/\/api\/admin\/selected-partners\/emails\/[^/]+\/resend/.test(p) && m === 'POST') { st.resends.push(p); return json({ email: { id: 'em-1', status: 'sent' } }); }
    if (p === '/api/admin/selected-partners/settings') {
      if (m === 'PUT') { const b = req.postDataJSON(); st.settingsPut.push(b.reminders); return json({ reminders: b.reminders }); }
      return json({ reminders: { enabled: true, first_after_hours: 48, second_after_hours: 168 } });
    }
    if (p === '/api/admin/selected-partners/follow-up') return json({ items: [
      { partner_id: 'p-3', business_name: 'Bakkerij Els', owner: 'Els', region: 'Haarlem e.o.', offer: offer(3), onboarding_status: 'live', reason: 'live_no_sale', since: '2026-11-10T00:00:00Z', last_activity: '2026-11-10T00:00:00Z' },
      { partner_id: 'p-2', business_name: 'Kaasboer Jan', owner: 'Jan', region: 'Haarlem e.o.', offer: offer(6), onboarding_status: 'paid_awaiting_activation', reason: 'paid_not_live', since: '2026-12-10T00:00:00Z', last_activity: '2026-12-10T00:00:00Z' },
    ] });
    if (p === '/api/admin/selected-partners/report') {
      const g = (key) => ({ key, approved: 4, paid: 3, approval_to_payment: { count: 3, of: 4, rate: 75 }, payment_to_live: { count: 2, of: 3, rate: 66.7, avg_days_to_live: 1.5 }, live_to_first_sale: { count: 1, of: 2, rate: 50 }, active_last_30_days: { count: 1, of: 2, rate: 50 }, renewal: { count: 0, of: 0, rate: null },
        financial: { subscription_revenue_net_cents: 12375, fee_revenue_net_cents: 329, gift_gmv_cents: 5000, refunds_cents: 0, known_costs_cents: null, contribution_cents: null, annual_fee_reduction_cents: 14850 } });
      const { key: _k, ...total } = g('all');
      return json({ filters: { from: null, to: null, offer: 'all', region: 'Haarlem e.o.', include_test: false }, regions: ['Haarlem e.o.'], total, by_offer: [g(0), g(6)], by_cohort: [g('2026-12')], by_region: [g('Haarlem e.o.')],
        rows: [{ partner_id: 'p-2', business_name: 'Kaasboer Jan', region: 'Haarlem e.o.', free_months: 6, annual_fee_cents: 4950, approved_at: '2026-12-01T00:00:00Z', paid_at: '2026-12-02T00:00:00Z', live_at: null, onboarding_status: 'paid_awaiting_activation', qualifying_sales: 0 }],
        notes: { costs: 'Acquisition, support and payment costs are not recorded in LocalGifts, so they are shown as unavailable.', vat: 'VAT note', test_mode: 'Test mode note' } });
    }
    return json({});
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (msg) => { if (msg.type() === 'error' && /TypeError|ReferenceError/.test(msg.text())) errs.push(msg.text()); });

  // 1. review page: picker, approve with 6 months
  await page.goto(`${ADMIN}/admin/onboarding/p-1`, { waitUntil: 'networkidle' });
  if (!(await page.getByText('Bloemenzaak Anna').first().waitFor({ timeout: 30000 }).then(() => true, () => false))) {
    await page.screenshot({ path: `${SHOTS}/fail-${locale}.png`, fullPage: true });
    console.log('review page did not render', page.url(), errs, (await page.locator('main').innerText().catch(() => '')).slice(0, 400));
    process.exit(2);
  }
  const body0 = await page.locator('body').innerText();
  const opts = await page.getByTestId('partner-offer-picker').innerText();
  check(`${tag} picker lists Standard €99 and 3/6/9 months with their fees`, /Standard[\s\S]*€99\.00/.test(opts) && opts.includes('€74.25') && opts.includes('€49.50') && opts.includes('€24.75'), opts);
  { const std = await page.getByTestId('assigned-offer').innerText();
    check(`${tag} Standard preselected: €99.00 excl., €119.79 incl. VAT`, std.includes('€99.00') && /€119[.,]79/.test(std) && /incl\.? (VAT|btw)/i.test(std), std); }
  await page.getByTestId('offer-option-6').click();
  const assigned = await page.getByTestId('assigned-offer').innerText();
  check(`${tag} 6 months: €49.50 excl., €10.40 VAT, €59.90 incl.`, assigned.includes('€49.50') && assigned.includes('€10.40') && assigned.includes('€59.90'), assigned);
  await page.screenshot({ path: `${SHOTS}/review-picker-${locale}-${width}.png`, fullPage: true });
  await page.getByRole('button', { name: /^(Approve|Goedkeuren)/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ timeout: 10000 });
  const dlg = await dialog.innerText();
  check(`${tag} confirm dialog shows the offer total`, /€59[.,]90/.test(dlg), dlg);
  await page.screenshot({ path: `${SHOTS}/review-confirm-${locale}-${width}.png` });
  await dialog.getByRole('checkbox').first().check();
  await dialog.getByRole('button', { name: /payment|betaling/i }).click();
  await page.waitForTimeout(1500);
  check(`${tag} approve sends offer_free_months 6`, st.approves[0]?.offer_free_months === 6, JSON.stringify(st.approves));

  // 2. offer panel after approval: email log, resend, reissue
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const body1 = await page.locator('body').innerText();
  check(`${tag} panel shows current offer and email log`, /€49[.,]50/.test(body1) && /approval|goedkeuring|sent|verzonden/i.test(body1), body1.slice(0, 400));
  await page.screenshot({ path: `${SHOTS}/offer-panel-${locale}-${width}.png`, fullPage: true });
  await page.getByRole('button', { name: /Send again|Opnieuw versturen/ }).first().click();
  await page.waitForTimeout(800);
  check(`${tag} resend calls the endpoint`, st.resends.length === 1);
  await page.getByRole('button', { name: /new offer|nieuw aanbod|Reissue|Change offer|Aanbod wijzigen/i }).first().click();
  const rdlg = page.getByRole('dialog');
  await rdlg.waitFor({ timeout: 10000 });
  await rdlg.getByText(/9 (months|maanden)/).first().click();
  await rdlg.locator('textarea, input[type=text]').first().fill('Correctie');
  await page.screenshot({ path: `${SHOTS}/reissue-${locale}-${width}.png` });
  await rdlg.getByRole('button', { name: /issue|send|versturen|uitgeven|opslaan|save/i }).last().click();
  await page.waitForTimeout(1500);
  check(`${tag} reissue sends 9 months + reason`, st.reissues[0]?.free_months === 9 && st.reissues[0]?.reason === 'Correctie', JSON.stringify(st.reissues));
  const body2 = await page.locator('body').innerText();
  check(`${tag} panel shows version 2`, /€24[.,]75/.test(body2) && /2/.test(body2));

  // 2b. rejoin (17 Dec 2026): a live business whose subscription ended can be assigned a new offer
  st.status = 'live'; st.rejoin = true; st.reissues = [];
  await page.reload({ waitUntil: 'networkidle' });
  check(`${tag} rejoin note shown`, await page.getByTestId('offer-rejoin-note').waitFor({ timeout: 15000 }).then(() => true, () => false));
  check(`${tag} rejoin: assign new offer button`, await page.getByRole('button', { name: /Assign new offer|Nieuw aanbod toewijzen|new offer|nieuw aanbod/i }).count() > 0);
  await page.screenshot({ path: `${SHOTS}/offer-rejoin-${locale}-${width}.png`, fullPage: true });

  // 3. Selected Partners page
  await page.goto(`${ADMIN}/lg-admin/selected-partners`, { waitUntil: 'networkidle' });
  if (!(await page.getByText('Kaasboer Jan').first().waitFor({ timeout: 30000 }).then(() => true, () => false))) {
    await page.screenshot({ path: `${SHOTS}/fail-sp-${locale}.png`, fullPage: true });
    console.log('Selected Partners page did not render', page.url(), errs.map((e) => e.split('\n').slice(0, 4).join(' / ')), (await page.locator('main').innerText().catch(() => '')).slice(0, 600));
    process.exit(2);
  }
  const body3 = await page.locator('body').innerText();
  check(`${tag} follow-up rows`, body3.includes('Kaasboer Jan') && body3.includes('Bakkerij Els'));
  check(`${tag} report rows`, body3.includes('Haarlem e.o.') && /75/.test(body3));
  await page.screenshot({ path: `${SHOTS}/selected-partners-${locale}-${width}.png`, fullPage: true });
  const r1 = page.locator('input[type=number]').first();
  await r1.fill('24');
  await page.getByRole('button', { name: /^(Save|Opslaan)/ }).first().click();
  await page.waitForTimeout(800);
  check(`${tag} reminder settings saved`, st.settingsPut[0]?.first_after_hours === 24, JSON.stringify(st.settingsPut));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.getByRole('button', { name: /CSV/ }).first().click()]);
  check(`${tag} CSV export downloads`, !!dl);
  check(`${tag} no page errors`, errs.length === 0, errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(`admin-selected-partners: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
