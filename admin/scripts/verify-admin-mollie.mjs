// Mollie Connect (8 Dec 2026) Admin screens in a real browser against the admin `next start` build. API mocked with state; nothing
// leaves localhost. Covers: Confirm Go Live panel (Mollie block + "Mollie account ready" checklist row; switch-over off = info only,
// on = blocks when not ready; 409 mollie_not_ready message), the partner detail modal's read-only Mollie section with Refresh, and
// the NL admin locale (/lg-admin).
// The partner modal is opened from /lg-admin/partners (the classic /admin list shows Locals Choice partners only).
// Run: in admin `npx next start -p 3160`, then  A_ADMIN=http://localhost:3160 node scripts/verify-admin-mollie.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3160';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-mollie-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else { fail += 1; console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); } };

const PID = 'p-1';
const base = { configured: true, create_account_available: false, switch_at: '2027-01-01T00:00:00.000Z', switch_active: false, testmode: false };
const MOLLIE = {
  notReady: { ...base, state: 'needs_data', connected: true, ready: false, organization_name: 'Bistro Noor B.V.', profile_id: 'pfl_1', onboarding_status: 'needs-data', can_receive_payments: false, can_receive_settlements: false, methods_enabled: [], last_error: null, connected_at: '2026-12-08T10:00:00Z', last_synced_at: '2026-12-08T10:05:00Z' },
  ready: { ...base, state: 'ready', connected: true, ready: true, organization_name: 'Bistro Noor B.V.', profile_id: 'pfl_1', onboarding_status: 'completed', can_receive_payments: true, can_receive_settlements: true, methods_enabled: ['ideal', 'applepay'], last_error: null, connected_at: '2026-12-08T10:00:00Z', last_synced_at: '2026-12-09T09:00:00Z' },
  notConnected: { ...base, state: 'not_connected', connected: false, ready: false },
};
const withSwitch = (m, active) => ({ ...m, switch_active: active, switch_at: active ? '2026-12-01T00:00:00.000Z' : base.switch_at });

function reviewDetail({ mollie, payout = { verification_status: 'verified' } }) {
  const review = { id: 'rev-1', partner_id: PID, revision: 1, status: 'approved', review_target: 'business_and_first_gift', submitted_at: '2026-12-01T10:00:00Z', resolved_at: '2026-12-02T10:00:00Z', snapshot: {} };
  return {
    partner: { id: PID, name: 'Bistro Noor', email: 'noor@test.invalid', onboarding_status: 'paid_awaiting_activation', phone_verified: true, in_person_verified: false, active: true, submitted_at: '2026-12-01T10:00:00Z', verification_note: null },
    location: { id: 'loc-1', name: 'Bistro Noor', address: 'Grote Markt 1, Haarlem', coordinates: { lat: 52.38, lng: 4.63 }, contact: { phone: '+31 6 1234 5678' }, category: 'eat_drink' },
    gift: { id: 'g-1', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', price_cents: 2500, value_cents: 2500, validity_days: 730, status: 'draft' },
    reviews: [review], latest_review: review,
    changed_since_submission: { location: [], gift: [], hasChanges: false, diffs: [] },
    subscription: { id: 'sub-1', plan_type: 'day_one', status: 'active', price_cents: 9900 },
    latest_paid_invoice: { amount_cents: 9900, currency: 'EUR', status: 'paid', mollie_payment_id: 'tr_test1', paid_at: '2026-12-03T10:00:00Z' },
    audit_history: [], payout_details: payout, mollie,
  };
}

const browser = await chromium.launch();
async function open({ width = 1280, locale = 'en', detail, confirm, partnerMollie, syncMollie, partnerMollieStatus = 200, syncStatus = 200 } = {}) {
  const st = { confirms: 0, mollieGets: 0, syncs: 0, detailGets: 0 };
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', l); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/classification/options') return json({ categories: [], moments: [], interests: [], cuisines: [], options: [] });
    if (p === '/api/admin/gift-classification/g-1') return json({ category_ids: [], moment_ids: [], interest_ids: [], cuisine_ids: [], option_ids: [] });
    if (p === `/api/admin/onboarding/reviews/${PID}`) { st.detailGets += 1; return json(typeof detail === 'function' ? detail(st) : detail); }
    if (p === `/api/admin/partners/${PID}/confirm-go-live` && m === 'POST') { st.confirms += 1; return json(confirm.body, confirm.status); }
    if (p === `/api/admin/partners/${PID}/mollie/sync` && m === 'POST') { st.syncs += 1; return syncStatus === 200 ? json(syncMollie) : json({ error: 'mollie_unreachable', code: 'mollie_unreachable' }, syncStatus); }
    if (p === `/api/admin/partners/${PID}/mollie`) { st.mollieGets += 1; return partnerMollieStatus === 200 ? json(partnerMollie) : json({ error: 'boom' }, partnerMollieStatus); }
    if (p === '/api/admin/partners') return json([{ id: PID, name: 'Bistro Noor', email: 'noor@test.invalid', referral_code: 'NOOR1', submitted_at: '2026-12-01T10:00:00Z', onboarding_status: 'live', active: true, status: 'active', created_at: '2026-11-30T10:00:00Z' }]);
    if (p === `/api/admin/partners/${PID}`) return json({ id: PID, name: 'Bistro Noor', email: 'noor@test.invalid', referral_code: 'NOOR1', submitted_at: '2026-12-01T10:00:00Z', onboarding_status: 'live', active: true, status: 'active', locale: 'nl', created_at: '2026-11-30T10:00:00Z', total_referrals: 0, total_rewards: 0, rewards_by_status: { Pending: 0, Paid: 0 }, locations: [], referral_history: [] });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}

const rowText = async (page, label) => {
  const rows = page.locator('div.flex.items-start.gap-2.py-1\\.5');
  const n = await rows.count();
  for (let i = 0; i < n; i += 1) { const t = await rows.nth(i).innerText(); if (t.startsWith(label)) return { text: t, icon: await rows.nth(i).locator('svg').first().getAttribute('class') }; }
  return null;
};
const iconState = (cls) => (cls?.includes('text-success') ? 'pass' : cls?.includes('text-destructive') ? 'fail' : cls ? 'unknown' : 'missing');
const goLiveBtn = (page) => page.getByRole('button', { name: 'Confirm Go Live', exact: true });

async function openPanel(opts, portal = 'admin') {
  const o = await open(opts);
  await o.page.goto(`${ADMIN}/${portal}/onboarding/${PID}`, { waitUntil: 'networkidle' });
  await o.page.getByTestId('admin-golive-mollie').waitFor({ timeout: 20000 }).catch(() => {});
  return o;
}

// ── Confirm Go Live panel ────────────────────────────────────────────────────
for (const width of [1280, 390]) {
  const tag = `${width}px`;
  // A: before switch-over, Mollie not ready -> info only, payout row decides, button enabled
  {
    const { ctx, page, errs } = await openPanel({ width, detail: reviewDetail({ mollie: withSwitch(MOLLIE.notReady, false) }) });
    const block = page.getByTestId('admin-golive-mollie');
    check(`${tag} A Mollie block rendered`, await block.count() === 1);
    const bt = await block.innerText().catch(() => '');
    check(`${tag} A block shows state + org`, bt.includes('Mollie needs more details') && bt.includes('Bistro Noor B.V.') && bt.includes('Methods on') && bt.includes('None'), bt);
    check(`${tag} A block shows switch-over without (active)`, bt.includes('Switch-over') && !bt.includes('(active)'), bt);
    const r = await rowText(page, 'Mollie account ready');
    check(`${tag} A checklist row present, neutral (not fail)`, iconState(r?.icon) === 'unknown', JSON.stringify(r));
    check(`${tag} A row says required from switch-over`, r?.text.includes('Mollie needs more details · required from the switch-over date'), r?.text);
    check(`${tag} A payout row still shown before switch-over`, !!(await rowText(page, 'Payout details verified')));
    check(`${tag} A Confirm Go Live enabled (Mollie not blocking)`, await goLiveBtn(page).isEnabled());
    check(`${tag} A no "not ready" box`, !(await page.locator('body').innerText()).includes('Not ready to go live yet'));
    await page.screenshot({ path: `${SHOTS}/A-before-switch-not-ready-${width}.png`, fullPage: true });
    check(`${tag} A no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
  // B: before switch-over, Mollie ready -> pass
  {
    const { ctx, page, errs } = await openPanel({ width, detail: reviewDetail({ mollie: withSwitch(MOLLIE.ready, false) }) });
    const r = await rowText(page, 'Mollie account ready');
    check(`${tag} B row pass when ready`, iconState(r?.icon) === 'pass', JSON.stringify(r));
    const bt = await page.getByTestId('admin-golive-mollie').innerText();
    check(`${tag} B block shows ready + methods`, bt.includes('Ready to receive payments') && bt.includes('iDEAL, Apple Pay'), bt);
    check(`${tag} B state coloured success`, (await page.getByTestId('admin-mollie-state').getAttribute('class'))?.includes('text-success'));
    check(`${tag} B Confirm enabled`, await goLiveBtn(page).isEnabled());
    check(`${tag} B no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
  // C: after switch-over, Mollie not ready -> fail, payout row gone (even with unverified payout), button disabled
  {
    const { ctx, page, errs } = await openPanel({ width, detail: reviewDetail({ mollie: withSwitch(MOLLIE.notConnected, true), payout: null }) });
    const r = await rowText(page, 'Mollie account ready');
    check(`${tag} C row fail after switch-over`, iconState(r?.icon) === 'fail', JSON.stringify(r));
    check(`${tag} C row detail is the state only`, r?.text.trim().endsWith('Not connected') && !r?.text.includes('switch-over date'), r?.text);
    check(`${tag} C payout row hidden after switch-over`, !(await rowText(page, 'Payout details verified')));
    const bt = await page.getByTestId('admin-golive-mollie').innerText();
    check(`${tag} C block: not connected, switch-over (active), no org rows`, bt.includes('Not connected') && bt.includes('(active)') && !bt.includes('Methods on'), bt);
    const body = await page.locator('body').innerText();
    check(`${tag} C "not ready" box lists Mollie`, body.includes('Not ready to go live yet') && body.includes('Mollie account ready — Not connected'));
    check(`${tag} C Confirm Go Live disabled`, await goLiveBtn(page).isDisabled());
    await page.screenshot({ path: `${SHOTS}/C-after-switch-not-ready-${width}.png`, fullPage: true });
    check(`${tag} C no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
  // D: after switch-over, preview ready (payout missing is fine), server answers 409 mollie_not_ready -> mapped message
  {
    const { ctx, page, st, errs } = await openPanel({ width, detail: reviewDetail({ mollie: withSwitch(MOLLIE.ready, true), payout: null }), confirm: { status: 409, body: { error: 'mollie_not_ready', message: 'This business has not connected a Mollie account that can receive payments yet.' } } });
    check(`${tag} D Confirm enabled when ready after switch-over (payout not needed)`, await goLiveBtn(page).isEnabled());
    await goLiveBtn(page).click();
    await page.getByRole('button', { name: 'Confirm go-live', exact: true }).click();
    await page.locator('p[role="alert"]').first().waitFor({ timeout: 5000 }).catch(() => {});
    const alert = await page.locator('p[role="alert"]').first().innerText().catch(() => '');
    check(`${tag} D confirm called once`, st.confirms === 1, String(st.confirms));
    check(`${tag} D mollie_not_ready message shown`, alert.includes('has not connected a Mollie account that can receive payments yet'), alert);
    await page.locator('[role="dialog"]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
    check(`${tag} D confirm dialog closed so the message is visible`, await page.locator('[role="dialog"]').count() === 0 && await page.locator('p[role="alert"]').first().isVisible());
    check(`${tag} D detail refetched after the failed confirm`, st.detailGets >= 2, String(st.detailGets));
    await page.screenshot({ path: `${SHOTS}/D-409-${width}.png`, fullPage: true });
    check(`${tag} D no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
}
// E: mollie field null (status read failed server-side)
{
  const { ctx, page, errs } = await openPanel({ detail: reviewDetail({ mollie: null }) });
  const bt = await page.getByTestId('admin-golive-mollie').innerText().catch(() => '');
  check('E null mollie: block says unavailable', bt.includes('Mollie status unavailable.'), bt);
  const r = await rowText(page, 'Mollie account ready');
  check('E null mollie: row neutral + unavailable', iconState(r?.icon) === 'unknown' && r?.text.includes('Mollie status unavailable.'), JSON.stringify(r));
  check('E Confirm enabled (payout verified, no switch info)', await goLiveBtn(page).isEnabled());
  check(`E no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}
// F: server not configured + test mode + last error rows
{
  const m = { ...withSwitch(MOLLIE.notReady, false), configured: false, testmode: true, state: 'error', last_error: 'invalid_grant' };
  const { ctx, page, errs } = await openPanel({ detail: reviewDetail({ mollie: m }) });
  const bt = await page.getByTestId('admin-golive-mollie').innerText().catch(() => '');
  check('F error state + last error + test mode + not configured note', bt.includes('Connection error, reconnect needed') && bt.includes('invalid_grant') && bt.includes('Test mode') && bt.includes('not configured on the server'), bt);
  check(`F no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}

// ── Partner detail modal: Mollie section + Refresh ───────────────────────────
async function openModal(opts, portal = 'lg-admin') {
  const o = await open(opts);
  await o.page.goto(`${ADMIN}/${portal}/partners`, { waitUntil: 'networkidle' });
  await o.page.getByText('Bistro Noor').first().click({ timeout: 20000 });
  await o.page.getByTestId('admin-partner-mollie').waitFor({ timeout: 10000 }).catch(() => {});
  return o;
}
for (const width of [1280, 390]) {
  const tag = `${width}px modal`;
  {
    const { ctx, page, st, errs } = await openModal({ width, partnerMollie: withSwitch(MOLLIE.notReady, false), syncMollie: withSwitch(MOLLIE.ready, false) });
    const sec = page.getByTestId('admin-partner-mollie');
    check(`${tag} section rendered`, await sec.count() === 1);
    await sec.getByTestId('admin-mollie-state').waitFor({ timeout: 10000 }).catch(() => {});
    check(`${tag} GET mollie called`, st.mollieGets >= 1, String(st.mollieGets));
    check(`${tag} shows not-ready state`, (await sec.innerText()).includes('Mollie needs more details'));
    await page.screenshot({ path: `${SHOTS}/modal-before-refresh-${width}.png`, fullPage: false });
    await sec.getByTestId('admin-mollie-refresh').click();
    await sec.getByText('Ready to receive payments').waitFor({ timeout: 5000 }).catch(() => {});
    check(`${tag} Refresh POSTs sync once`, st.syncs === 1, String(st.syncs));
    const t = await sec.innerText();
    check(`${tag} after Refresh shows ready + methods`, t.includes('Ready to receive payments') && t.includes('iDEAL, Apple Pay'), t);
    check(`${tag} no write controls (read-only)`, await sec.locator('input, select, textarea').count() === 0 && await sec.getByRole('button').count() === 1);
    await page.screenshot({ path: `${SHOTS}/modal-after-refresh-${width}.png`, fullPage: false });
    check(`${tag} no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
}
{
  const { ctx, page, errs } = await openModal({ partnerMollieStatus: 500, syncStatus: 502, syncMollie: null });
  const sec = page.getByTestId('admin-partner-mollie');
  await sec.getByText('Could not load the Mollie status.').waitFor({ timeout: 10000 }).catch(() => {});
  check('modal GET error message', (await sec.innerText()).includes('Could not load the Mollie status.'));
  await sec.getByTestId('admin-mollie-refresh').click();
  await sec.getByRole('alert').waitFor({ timeout: 5000 }).catch(() => {});
  check('modal sync error alert', (await sec.innerText()).includes('Refreshing from Mollie did not work.'));
  check(`modal errors: no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}

// ── NL locale (/lg-admin) ────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await openPanel({ locale: 'nl', detail: reviewDetail({ mollie: withSwitch(MOLLIE.notReady, false) }), confirm: { status: 200, body: {} } }, 'lg-admin');
  await page.waitForTimeout(800);
  const bt = await page.getByTestId('admin-golive-mollie').innerText().catch(() => '');
  check('NL panel block in Dutch', bt.includes('Mollie heeft meer gegevens nodig') && bt.includes('Mollie-account') && bt.includes('Betaalmethoden aan') && bt.includes('Overstapdatum') && bt.includes('Laatst gecontroleerd'), bt);
  const body = await page.locator('body').innerText();
  check('NL checklist row label in Dutch', body.includes('Mollie-account klaar'), body.slice(0, 400));
  check('NL row detail pattern in Dutch', body.includes('Mollie heeft meer gegevens nodig · verplicht vanaf de overstapdatum'));
  const leftovers = ['Mollie needs more details', 'Mollie account ready', 'Methods on', 'required from the switch-over date', 'Last checked'].filter((s) => body.includes(s));
  check('NL no English Mollie strings left', leftovers.length === 0, leftovers.join(', '));
  await page.screenshot({ path: `${SHOTS}/NL-panel.png`, fullPage: true });
  check(`NL panel no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}
{
  const { ctx, page, errs } = await openPanel({ locale: 'nl', detail: reviewDetail({ mollie: withSwitch(MOLLIE.ready, true), payout: null }), confirm: { status: 409, body: { error: 'mollie_not_ready', message: 'This business has not connected a Mollie account that can receive payments yet.' } } }, 'lg-admin');
  await page.waitForTimeout(800);
  const bt = await page.getByTestId('admin-golive-mollie').innerText().catch(() => '');
  check('NL ready + (actief)', bt.includes('Klaar om betalingen te ontvangen') && bt.includes('(actief)'), bt);
  const btn = page.locator('button.bg-success').first();
  await btn.click();
  await page.locator('[role="dialog"] button.bg-success').click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1000);
  const alert = await page.locator('p[role="alert"]').first().innerText().catch(() => '');
  check('NL 409 mollie_not_ready message in Dutch', alert.includes('Deze zaak heeft nog geen Mollie-account gekoppeld'), alert);
  check('NL 409 dialog closed', await page.locator('[role="dialog"]').count() === 0);
  check('NL 409 message visible', await page.locator('p[role="alert"]').first().isVisible());
  await page.screenshot({ path: `${SHOTS}/NL-409.png`, fullPage: true });
  check(`NL 409 no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}
{
  const { ctx, page, errs } = await openModal({ locale: 'nl', partnerMollie: withSwitch(MOLLIE.notConnected, false), syncMollie: withSwitch(MOLLIE.notConnected, false) }, 'lg-admin');
  await page.waitForTimeout(800);
  const t = await page.getByTestId('admin-partner-mollie').innerText().catch(() => '');
  check('NL modal state in Dutch', t.includes('Niet gekoppeld'), t);
  await page.screenshot({ path: `${SHOTS}/NL-modal.png`, fullPage: false });
  check(`NL modal no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
