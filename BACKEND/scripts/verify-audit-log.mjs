/**
 * scripts/verify-audit-log.mjs
 *
 * LocalGifts 1.0 LG Admin "Audit logs and recovery actions": (1) every step of the payout lifecycle now writes an audit record (bank details
 * rejected / verified, payout requested / cancelled by the business, batch created / paid / cancelled by Admin); (2) the global audit log
 * endpoint returns them with business + readable actor, filters and pagination; (3) the /lg-admin/audit-log page shows and filters them.
 *
 * NOTE: audit_events is immutable by design (a trigger refuses DELETE), so the [SMOKE TEST] business this creates can never be deleted afterwards.
 *
 * Usage: node scripts/verify-audit-log.mjs      Requires: backend :3001, admin app :3002.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const ADMIN_APP = 'http://localhost:3002';
const RUN = Date.now();
let pass = 0, fail = 0;
const check = (label, cond, extra) => { cond ? pass++ : fail++; console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : extra ? ' - ' + extra : ''}`); };
const json = (headers, body) => ({ method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });

async function main() {
  console.log('\nAudit log (LocalGifts 1.0 LG Admin)\n');
  const ownerEmail = `auditlog-owner-${RUN}@example.com`;
  const ownerPassword = `SmokeTest!${RUN}`;
  const ownerName = `[SMOKE TEST] AuditLog Owner ${RUN}`;
  const businessName = `[SMOKE TEST] AuditLog Biz ${RUN}`;

  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: ownerPassword, email_confirm: true, user_metadata: { name: ownerName } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: ownerName, email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: businessName, email: ownerEmail, referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: businessName, slug: `smoke-auditlog-${RUN}`, category: 'Eat & Drink', description_nl: 't', description_en: 't', address: '1 Audit St', active: true,
    partner_id: partner.id, scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Audit Gift', title_en: '[SMOKE TEST] Audit Gift', category: 'eat_drink', price_cents: 6000, value_cents: 6000, status: 'published',
  }).select().single();
  const redeemed = async (cents, tag) => {
    const pub = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    await supabaseAdmin.from('gift_instances').insert({
      gift_id_public: pub, secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: gift.id, location_id: location.id, type: 'value',
      buyer_email: `delivered+auditlog${tag}-${RUN}@resend.dev`, is_gift: false, value_cents: cents, balance_cents: cents, price_paid_cents: cents, status: 'delivered', delivered_at: new Date().toISOString(),
    });
    await redeemGiftInstance({ gift_id_public: pub, amount_cents: cents, locationId: location.id, actor: { partnerId: partner.id, actorId: authUser.user.id, actorType: 'business_owner' } });
  };
  await redeemed(6000, 'a');

  const adminEmail = `auditlog-admin-${RUN}@example.com`;
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
  const { token: adminToken } = await (await fetch(`${API}/api/admin/login`, json({ 'Content-Type': 'application/json' }, { email: adminEmail, password: 'TestAdminPass123!' }))).json();
  const ah = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
  const { access_token: ownerToken } = await (await fetch(`${API}/api/auth/login`, json({ 'Content-Type': 'application/json' }, { email: ownerEmail, password: ownerPassword }))).json();
  const oh = { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' };

  console.log('-- drive the real payout flow --');
  await fetch(`${API}/api/business/payout-details`, { method: 'PATCH', headers: oh, body: JSON.stringify({ account_holder_name: '[SMOKE TEST] AuditLog', iban: 'NL91ABNA0417164300', bank_name: '[SMOKE TEST] Bank', agree_to_terms: true }) });
  let r = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/reject`, json(ah, { note: 'IBAN looks wrong' }));
  check('admin rejects the bank details with a reason', r.status === 200);
  r = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, json(ah));
  check('admin verifies the bank details', r.status === 200);
  r = await fetch(`${API}/api/business/lg-payouts/request`, json(oh, { amount_cents: 5000 }));
  const req1 = await r.json();
  check('business requests EUR 50', r.status === 201, JSON.stringify(req1));
  r = await fetch(`${API}/api/business/lg-payouts/batches/${req1.id}/cancel`, json(oh));
  check('business cancels it', r.status === 200);
  r = await fetch(`${API}/api/business/lg-payouts/request`, json(oh, { amount_cents: 6000 }));
  const req2 = await r.json();
  check('business requests the full EUR 60', r.status === 201, JSON.stringify(req2));
  r = await fetch(`${API}/api/admin/lg-payouts/batches/${req2.id}/mark-paid`, json(ah, { reference: '[SMOKE TEST] audit ref' }));
  check('admin marks it paid', r.status === 200);
  await redeemed(2000, 'b');
  r = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, json(ah));
  const batch = await r.json();
  check('admin creates a batch for the new EUR 20', r.status === 201, JSON.stringify(batch));
  r = await fetch(`${API}/api/admin/lg-payouts/batches/${batch.id}/cancel`, json(ah));
  check('admin cancels that batch', r.status === 200);

  console.log('-- the global audit log API --');
  const get = async (qs, headers = ah) => { const res = await fetch(`${API}/api/admin/audit-log?${qs}`, { headers }); return { status: res.status, body: await res.json().catch(() => ({})) }; };
  const mine = await get(`partner_id=${partner.id}&limit=50`);
  const actions = (mine.body.events ?? []).map((e) => e.action);
  const expected = ['payout_details_rejected', 'payout_details_verified', 'lg_payout_requested', 'lg_payout_request_cancelled', 'lg_payout_requested', 'lg_payout_batch_paid', 'lg_payout_batch_created', 'lg_payout_batch_cancelled'];
  // The business's whole trail also holds the two gift redemptions the fixture performed (a real, correct audit record), so 8 payout steps + 2.
  const payoutActions = actions.filter((a) => a !== 'gift_redeemed');
  check('every payout step left an audit record (8), next to the 2 redemptions', JSON.stringify([...payoutActions].sort()) === JSON.stringify([...expected].sort()) && mine.body.total === 10 && actions.filter((a) => a === 'gift_redeemed').length === 2, JSON.stringify(actions));
  const times = (mine.body.events ?? []).map((e) => e.created_at);
  check('newest first', times.every((t, i) => i === 0 || times[i - 1] >= t));
  const requested = (mine.body.events ?? []).filter((e) => e.action === 'lg_payout_requested');
  const firstReq = requested.find((e) => e.metadata?.requested_cents === 5000);
  check('a request records who asked: the business owner, shown by name and email', firstReq?.actor_type === 'business_owner' && firstReq.actor_label?.includes(ownerName) && firstReq.actor_label.includes(ownerEmail), JSON.stringify(firstReq));
  check('a request records the amount and whether it was the full balance', firstReq?.metadata?.payable_cents === 5000 && firstReq.metadata.full_balance === false && requested.some((e) => e.metadata?.full_balance === true));
  check('the business name is on every record', (mine.body.events ?? []).every((e) => e.partner_name === businessName));
  const paid = (mine.body.events ?? []).find((e) => e.action === 'lg_payout_batch_paid');
  check('marking paid records the admin (by e-mail), the reference and the amount', paid?.actor_type === 'admin' && paid.actor_label === adminEmail && paid.metadata?.reference === '[SMOKE TEST] audit ref' && paid.metadata.payable_cents === 6000 && paid.metadata.requested_by_partner === true, JSON.stringify(paid));
  const rejected = (mine.body.events ?? []).find((e) => e.action === 'payout_details_rejected');
  check('a rejection keeps its reason', rejected?.reason === 'IBAN looks wrong' && rejected.entity_type === 'payout_details');
  const cancelledReq = (mine.body.events ?? []).find((e) => e.action === 'lg_payout_request_cancelled');
  check("a business cancelling its own request is recorded as the business, not the admin", cancelledReq?.actor_type === 'business_owner');

  console.log('-- filters and pagination --');
  let f = await get(`partner_id=${partner.id}&action=lg_payout_requested`);
  check('filter by action', f.body.total === 2 && f.body.events.every((e) => e.action === 'lg_payout_requested'), JSON.stringify(f.body.total));
  f = await get(`partner_id=${partner.id}&actor_type=business_owner`);
  check('filter by who did it (business owner: 2 requests + 1 cancel + 2 redemptions)', f.body.total === 5, String(f.body.total));
  f = await get(`partner_id=${partner.id}&actor_type=admin`);
  check('filter by who did it (admin: 5 actions)', f.body.total === 5, String(f.body.total));
  f = await get(`q=AuditLog Biz ${RUN}&limit=50`);
  check('search by business name', f.body.total === 10, String(f.body.total));
  f = await get(`q=${batch.id}`);
  check('search by an id finds the record about that batch', f.body.events?.some((e) => e.entity_id === batch.id && e.action === 'lg_payout_batch_created'), JSON.stringify(f.body.events?.map((e) => e.action)));
  const tomorrow = new Date(Date.now() + 36e5 * 24).toISOString();
  const yesterday = new Date(Date.now() - 36e5 * 24).toISOString();
  f = await get(`partner_id=${partner.id}&from=${encodeURIComponent(tomorrow)}`);
  check('date filter: nothing from tomorrow on', f.body.total === 0);
  f = await get(`partner_id=${partner.id}&to=${encodeURIComponent(yesterday)}`);
  check('date filter: nothing up to yesterday', f.body.total === 0);
  f = await get(`partner_id=${partner.id}&from=${encodeURIComponent(yesterday)}&to=${encodeURIComponent(tomorrow)}`);
  check('date filter: everything in a window around now', f.body.total === 10, String(f.body.total));
  const pages = [];
  for (const n of [1, 2, 3, 4]) pages.push(await get(`partner_id=${partner.id}&limit=3&page=${n}`));
  const ids = pages.flatMap((pg) => pg.body.events.map((e) => e.id));
  check('pagination: 3 + 3 + 3 + 1 records with no overlap and the right total', pages.map((pg) => pg.body.events.length).join(',') === '3,3,3,1' && new Set(ids).size === 10 && pages[0].body.total === 10, pages.map((pg) => pg.body.events.length).join(','));
  f = await get('source=platform&limit=5');
  check('the platform-wide source returns only business-less records (or none exist yet)', f.status === 200 && f.body.events.every((e) => e.source === 'platform' && e.partner_id === null && e.actor_type === 'admin'));
  f = await get('source=business&limit=50');
  check('the business source never includes platform records', f.status === 200 && f.body.events.every((e) => e.source === 'business'));
  f = await get(`action=bogus`);
  check('an unknown action is refused (400)', f.status === 400);
  f = await get(`source=bogus`);
  check('an unknown source is refused (400)', f.status === 400);
  f = await get(`partner_id=not-an-id`);
  check('a bad business id is refused (400)', f.status === 400);
  f = await get(`limit=1`, { 'Content-Type': 'application/json' });
  check('without an admin login: refused (401)', f.status === 401, String(f.status));
  f = await get(`limit=1`, { Authorization: `Bearer ${ownerToken}` });
  check('a business login cannot read it either', f.status === 401 || f.status === 403, String(f.status));
  const opts = await (await fetch(`${API}/api/admin/audit-log/options`, { headers: ah })).json();
  check('filter options list the new payout actions', opts.actions?.includes('lg_payout_requested') && opts.actions.includes('lg_payout_batch_paid') && opts.actor_types?.includes('admin'));

  console.log('-- the page, in a real browser --');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.addInitScript((t) => { try { localStorage.setItem('admin_token', t); } catch {} }, adminToken);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${ADMIN_APP}/lg-admin/audit-log`);
    await page.getByTestId('audit-search').waitFor({ timeout: 30000 });
    await page.getByTestId('audit-search').fill(`AuditLog Biz ${RUN}`);
    await page.getByTestId('audit-apply').click();
    await page.getByTestId('audit-row').first().waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="audit-row"]').length === 10, null, { timeout: 15000 });
    check('searching the business name shows its 10 records', true);
    const text = await page.getByTestId('audit-row').first().innerText();
    check('a row shows the action, business and actor', /Lg payout|Payout details/.test(text) && text.includes(businessName), text);
    await page.getByTestId('audit-action').click();
    await page.getByRole('option', { name: 'Lg payout requested' }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="audit-row"]').length === 2, null, { timeout: 15000 });
    check('choosing the action "Lg payout requested" narrows it to 2', true);
    await page.getByTestId('audit-row').first().click();
    await page.getByTestId('audit-detail').waitFor({ timeout: 10000 });
    const detail = await page.getByTestId('audit-detail').innerText();
    check('opening a row shows action, business, actor and the recorded values', detail.includes('lg_payout_requested') && detail.includes(businessName) && detail.includes(ownerEmail) && /requested_cents/.test(detail), detail);
    await page.keyboard.press('Escape');
    await page.getByTestId('audit-reset').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="audit-reset"]'), null, { timeout: 10000 });
    check('Reset clears the filters', (await page.getByTestId('audit-search').inputValue()) === '');
    check('no uncaught page errors', errors.length === 0, errors.join(' | '));
  } finally {
    await browser.close();
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  // audit_events cannot be deleted (immutable by design), so the business and its records are left in place, tagged [SMOKE TEST].
  const { data: left } = await supabaseAdmin.from('lg_payout_batches').select('id').eq('partner_id', partner.id);
  const ids2 = (left ?? []).map((b) => b.id);
  if (ids2.length) await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().in('batch_id', ids2);
  console.log(`Left in place (immutable audit records pin them): business "${businessName}", its profile and the admin ${adminEmail}.`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('\nCrashed:', err); process.exit(1); });
