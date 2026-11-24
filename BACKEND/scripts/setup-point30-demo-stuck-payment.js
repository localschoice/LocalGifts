/**
 * scripts/setup-point30-demo-stuck-payment.js
 *
 * Creates ONE real, persistent (not auto-cleaned-up) stuck LG payment so
 * the project owner can see the real Attention feed + Retry flow live in
 * the actual admin UI, not just in a test script's console output.
 *
 * Same real failure-forcing technique as
 * scripts/verify-point30-post-payment-recovery.js (a genuinely
 * inconsistent in-memory checkout intent, causing a real DB CHECK
 * constraint violation on the actual gift_instances INSERT) — a real
 * Mollie test-mode payment, a real breadcrumb, a real Attention-feed row.
 *
 * Usage: node scripts/setup-point30-demo-stuck-payment.js
 * Requires: backend on :3001.
 *
 * Cleanup (after you're done looking): node scripts/cleanup-point30-demo.js <output from this script>
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { processPaidLgGiftPurchase } from '../controllers/lg.webhook.controller.js';
import { acquireIdempotencyLock } from '../services/webhook.service.js';
import { getGiftPaymentRow, getCheckoutIntent } from '../services/lg.checkout.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();

async function main() {
  console.log('Setting up a real, persistent stuck LG payment for you to view live…\n');

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point30 Demo Partner ${RUN}`, email: `point30-demo-partner-${RUN}@example.com`,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    active: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point30 Demo Biz ${RUN}`, slug: `smoke-point30-demo-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Demo St', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point30 Demo Gift', title_en: '[SMOKE TEST] Point30 Demo Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();

  const buyerEmail = `point30-demo-buyer-${RUN}@example.com`;
  const intentRes = await fetch(`${API}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_id: gift.id, is_gift: false, buyer_email: buyerEmail, buyer_name: '[SMOKE TEST] Point30 Demo Buyer', delivery_mode: 'now', locale: 'en' }),
  });
  const intentBody = await intentRes.json();
  const payRes = await fetch(`${API}/api/lg/checkout/intent/${intentBody.intent_id}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() } });
  const payBody = await payRes.json();
  const paymentRowId = payBody.payment_id;
  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentRowId).single();
  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);

  // Force the real failure — same technique the verification script uses.
  await acquireIdempotencyLock(molliePayment.id, 'paid');
  const realPaymentRow = await getGiftPaymentRow(paymentRowId);
  const realIntent = await getCheckoutIntent(intentBody.intent_id);
  const corruptedIntent = { ...realIntent, is_gift: true, recipient_email: null };
  await processPaidLgGiftPurchase(realPaymentRow, corruptedIntent, paymentRowId);

  const { data: stuckPayment } = await supabaseAdmin.from('payments').select('*').eq('id', paymentRowId).single();

  // A real admin account you can log in with to see this.
  const adminEmail = `point30-demo-admin-${RUN}@example.com`;
  const adminPassword = 'DemoAdmin123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });

  console.log('✅ Done. A real stuck LG payment now exists:\n');
  console.log(`  Payment id:        ${paymentRowId}`);
  console.log(`  Buyer email:       ${buyerEmail}`);
  console.log(`  Amount:            €${(stuckPayment.amount_cents / 100).toFixed(2)}`);
  console.log(`  Processing error:  ${stuckPayment.lg_processing_error}`);
  console.log(`  Failed at:         ${stuckPayment.lg_processing_failed_at}`);
  console.log('');
  console.log('  Log into the admin panel with:');
  console.log(`    Email:    ${adminEmail}`);
  console.log(`    Password: ${adminPassword}`);
  console.log('');
  console.log('  Then go to /admin/lg → the "Attention" tab → "Stuck LG payments" card.');
  console.log('  You\'ll see this exact payment there, with a real "Retry" button.');
  console.log('  Click it — it will succeed (the underlying data was never actually corrupted,');
  console.log('  only the in-memory copy used to force the failure) and a real Gift instance will be created.');
  console.log('');
  console.log(`  When you're done, clean up with:`);
  console.log(`    node scripts/cleanup-point30-demo.js ${paymentRowId} ${intentBody.intent_id} ${gift.id} ${location.id} ${partner.id} ${adminEmail}`);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
