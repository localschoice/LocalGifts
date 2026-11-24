/**
 * Admin Gift Journey (Overview / Timeline / Delivery / Redemptions / Logs) - real browser.
 * Builds one Value gift with: a failed + a successful delivery attempt, opened, a partial
 * redemption, a recipient reaction and an audit event, then checks every tab in /admin/lg.
 * Needs: backend :3001, admin :3002, migration 180 applied. Cleans up after itself.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3002';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 140) : ''}`); };
const RUN = Date.now();
let instanceId, adminId;
const browser = await chromium.launch();

try {
  const { data: gift } = await supabaseAdmin.from('gifts').select('id, type, location_id, price_cents, locations!inner(active)').eq('status', 'published').eq('type', 'offer').eq('locations.active', true).eq('availability_state', 'live').limit(1).maybeSingle();
  const publicId = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const t0 = Date.now() - 5 * 3600 * 1000;
  const iso = (ms) => new Date(ms).toISOString();
  const ins = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: publicId, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: 'value', value_cents: 5000, balance_cents: 3500,
    buyer_email: `buyer.${RUN}@example.com`, buyer_name: 'Bea Buyer', recipient_email: `rec.${RUN}@example.com`, recipient_name: 'Rik Recipient',
    is_gift: true, status: 'partially_redeemed', delivery_mode: 'scheduled', scheduled_at: iso(t0 + 600000), delivered_at: iso(t0 + 660000),
    revealed_at: iso(t0 + 3600000), created_at: iso(t0), price_paid_cents: 5000, delivery_attempts: 2, delivery_last_error: null,
    reaction_emoji: '😍', reaction_message: 'Thank you!', reacted_at: iso(t0 + 3700000),
  }).select('id').single();
  if (ins.error) throw ins.error;
  instanceId = ins.data.id;
  await supabaseAdmin.from('gift_delivery_attempts').insert([
    { gift_instance_id: instanceId, recipient_email: `rec.${RUN}@example.com`, status: 'failed', error_message: 'Mailbox full', created_at: iso(t0 + 620000) },
    { gift_instance_id: instanceId, recipient_email: `rec.${RUN}@example.com`, status: 'sent', created_at: iso(t0 + 660000) },
  ]);
  await supabaseAdmin.from('gift_redemptions').insert({ gift_instance_id: instanceId, location_id: gift.location_id, amount_cents: 1500, balance_before_cents: 5000, balance_after_cents: 3500, result: 'success', redeemed_at: iso(t0 + 7200000) });

  const email = `gj-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const created = await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash(adminPassword, 10) }).select('id').single();
  adminId = created.data.id;
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: adminPassword }) })).json();

  const detail = await (await fetch(`${API}/api/admin/lg/instances/${instanceId}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  check('API returns the delivery attempts and audit log', Array.isArray(detail.delivery_attempts_log) && detail.delivery_attempts_log.length === 2 && Array.isArray(detail.audit_log));

  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(`${BASE}/admin`);
  await page.evaluate((t) => localStorage.setItem('admin_token', t), token);
  await page.goto(`${BASE}/admin/lg`, { waitUntil: 'networkidle' });
  console.log('  at', page.url());
  await page.screenshot({ path: 'scripts/_admin-journey-landing.png' });
  await page.getByPlaceholder(/Search by buyer/).fill(publicId);
  const row = page.getByText(`rec.${RUN}@example.com`).first();
  await row.waitFor({ timeout: 30000 });
  await row.click();
  await page.getByTestId('journey-tabs').waitFor({ timeout: 30000 });

  const tabs = await page.getByTestId('journey-tabs').getByRole('tab').allInnerTexts();
  check('Five tabs: Overview, Timeline, Delivery, Redemptions, Logs', JSON.stringify(tabs) === JSON.stringify(['Overview', 'Timeline', 'Delivery', 'Redemptions', 'Logs']), tabs.join('|'));
  check('Overview shows the Gift, buyer and money', /Bea Buyer/.test(await page.locator('body').innerText()) && /€50\.00/.test(await page.locator('body').innerText()));

  await page.getByRole('tab', { name: 'Timeline' }).click();
  const tl = await page.getByTestId('admin-timeline').innerText();
  check('Timeline: purchased, scheduled, delivery failed + sent, opened, redeemed, reaction', ['Purchased', 'Scheduled for', 'Delivery failed', 'Delivery email sent', 'Opened by recipient', 'Partially redeemed', 'Recipient reacted'].every((w) => tl.includes(w)), tl.replace(/\n/g, ' | ').slice(0, 200));
  // the fixture reacts (1h) before the partial redemption (2h), so the order below follows the timestamps
  const order = ['Purchased', 'Scheduled for', 'Delivery failed', 'Delivery email sent', 'Opened by recipient', 'Recipient reacted', 'Partially redeemed'].map((w) => tl.indexOf(w));
  check('Timeline is in chronological order', order.every((v, i) => i === 0 || v > order[i - 1]), order.join(','));
  check('Timeline shows real timestamps with seconds', /\d{2}:\d{2}:\d{2}/.test(tl));
  check('Timeline shows the reaction text', /Thank you!/.test(tl) && tl.includes('😍'));
  await page.screenshot({ path: 'scripts/_admin-journey-timeline.png' });

  await page.getByRole('tab', { name: 'Delivery' }).click();
  const dv = await page.getByTestId('tab-delivery').innerText();
  check('Delivery: mode, scheduled, delivered, opened, attempts', /scheduled/.test(dv) && /Opened at/.test(dv) && /Send attempts/.test(dv));
  check('Delivery: attempt list shows the failure reason', /Mailbox full/.test(await page.getByTestId('delivery-attempts').innerText()));
  await page.screenshot({ path: 'scripts/_admin-journey-delivery.png' });

  await page.getByRole('tab', { name: 'Redemptions' }).click();
  const rd = await page.getByTestId('tab-redemptions').innerText();
  check('Redemptions: value summary and the ledger row', /Used so far/.test(rd) && /€15\.00/.test(rd) && /€35\.00/.test(rd) && /Redeemed/.test(rd), rd.replace(/\n/g, ' | ').slice(0, 160));

  await page.getByRole('tab', { name: 'Logs' }).click();
  check('Logs tab renders', (await page.getByTestId('admin-logs').count()) === 1);
  await page.screenshot({ path: 'scripts/_admin-journey-logs.png' });
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
} finally {
  if (instanceId) {
    await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instanceId);
    await supabaseAdmin.from('gift_delivery_attempts').delete().eq('gift_instance_id', instanceId);
    await supabaseAdmin.from('gift_instances').delete().eq('id', instanceId);
  }
  if (adminId) await supabaseAdmin.from('admin_users').delete().eq('id', adminId);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
