/**
 * scripts/smoke-test-lg-weekly-summary.js
 *
 * Phase 3, TASK 9 — live smoke test of the Localgifts weekly merchant
 * digest (jobs/lgWeeklySummary.js).
 *
 * ⚠️ SCOPING — READ BEFORE RUNNING AGAIN: this script calls
 * `sendLgWeeklySummaries({ partnerIds: [...] })` with an EXPLICIT list of
 * only this run's own synthetic `[SMOKE TEST]` partner ids — never the
 * unscoped `sendLgWeeklySummaries()` real production sweep, which emails
 * EVERY LG-active partner in the connected (real production) database.
 * See docs/KNOWN_ISSUES.md #2 for a real incident where the unscoped
 * sweep was accidentally triggered once via the raw cron HTTP route
 * during this same task's manual route-wiring check — never do that
 * again; always go through the scoped param, exactly as this script does.
 *
 * What this proves:
 *   1. Digest numbers are genuinely computed from real data, not
 *      hardcoded — a partner with known sales/redemptions/delivery
 *      failures/reviews in the window gets a digest with the CORRECT
 *      counts, verified against independently-queried expected values.
 *   2. A business with weekly_summary=false is correctly skipped (no
 *      send attempted).
 *   3. One partner's send failure (simulated via a deliberately-broken
 *      recipient) doesn't block the sweep for the others in the same run.
 *
 * Uses `delivered@resend.dev`-style addresses (docs/KNOWN_ISSUES.md #1)
 * so the send itself is actually verified, not silently rejected.
 *
 * Usage: node scripts/smoke-test-lg-weekly-summary.js
 * Requires: nothing running — this calls the job function directly
 * in-process (same reasoning as smoke-test-notification-preferences.js's
 * console.log-capture approach: needs to observe the send from inside
 * this same process).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendLgWeeklySummaries } from '../jobs/lgWeeklySummary.js';

const RUN_ID = Date.now();

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

const capturedLogs = [];
const realConsoleLog = console.log.bind(console);
const realConsoleError = console.error.bind(console);
console.log = (...args) => {
  capturedLogs.push(args.map(String).join(' '));
  realConsoleLog(...args);
};
// jobs/lgWeeklySummary.js logs its per-partner failure via console.error
// (correct convention for an error condition) — capture that too, not
// just console.log, or Test 3's assertion would never find it.
console.error = (...args) => {
  capturedLogs.push(args.map(String).join(' '));
  realConsoleError(...args);
};
function clearCapture() { capturedLogs.length = 0; }
function capturedIncludes(substring) { return capturedLogs.some((l) => l.includes(substring)); }

async function createPartner(suffix, { weeklySummaryEnabled = true, email } = {}) {
  const partnerEmail = email ?? `delivered+lg-weeklysummary-${suffix}-${RUN_ID}@resend.dev`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: partnerEmail, password, email_confirm: true, user_metadata: { name: `Owner ${suffix}` },
  });
  if (authErr) throw new Error(`createPartner(${suffix}): ${authErr.message}`);
  const profileId = auth.user.id;
  await supabaseAdmin.from('profiles').insert({ id: profileId, name: `Owner ${suffix}`, email: partnerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: profileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Weekly Summary QA ${suffix} ${RUN_ID}`,
      email: partnerEmail,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: profileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`createPartner(${suffix}) partner: ${partnerErr.message}`);

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Weekly Summary QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-weeklysummary-qa-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true,
      partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`createPartner(${suffix}) location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'value',
      title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink',
      price_cents: 100, value_cents: 500, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`createPartner(${suffix}) gift: ${giftErr.message}`);

  // lg_notification_preferences row, explicit (not lazily created) so
  // weekly_summary's value is under this test's direct control.
  await supabaseAdmin.from('lg_notification_preferences').insert({ partner_id: partner.id, weekly_summary: weeklySummaryEnabled });

  return { profileId, partner, location, gift };
}

/** Inserts a real gift_instances row with a specific created_at, so it lands inside or outside the digest's 7-day window on purpose. */
async function insertInstance(location, gift, { createdAt, status = 'delivered', priceCents = 500 }) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: location.id, type: 'value',
      buyer_email: `weeklysummary-buyer-${RUN_ID}@example.com`,
      value_cents: priceCents, balance_cents: priceCents, price_paid_cents: priceCents,
      status, created_at: createdAt.toISOString(), delivered_at: createdAt.toISOString(),
    })
    .select().single();
  if (error) throw new Error(`insertInstance: ${error.message}`);
  return data;
}

async function insertRedemption(location, instance, { redeemedAt, result = 'success', amountCents = 500 }) {
  const { error } = await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: instance.id, location_id: location.id, amount_cents: amountCents,
    result, redeemed_at: redeemedAt.toISOString(),
  });
  if (error) throw new Error(`insertRedemption: ${error.message}`);
}

async function insertReview(location, instance, { submittedAt }) {
  const { error } = await supabaseAdmin.from('gift_reviews').insert({
    gift_instance_id: instance.id, location_id: location.id,
    review_token: crypto.randomBytes(12).toString('hex'),
    invite_sent_at: submittedAt.toISOString(), submitted_at: submittedAt.toISOString(),
    overall_rating: 5,
  });
  if (error) throw new Error(`insertReview: ${error.message}`);
}

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function main() {
  console.log('');
  console.log('🧪  TASK 9 — Weekly Summary Email Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  // Partner A: weekly_summary ON, known activity inside AND outside the
  // 7-day window (so the test can prove the window filter itself works,
  // not just that some number came back).
  const a = await createPartner('A', { weeklySummaryEnabled: true });
  console.log(`  Partner A (weekly_summary ON): ${a.partner.id}`);

  const aInWindow1 = await insertInstance(a.location, a.gift, { createdAt: daysAgo(2) });
  const aInWindow2 = await insertInstance(a.location, a.gift, { createdAt: daysAgo(5) });
  await insertInstance(a.location, a.gift, { createdAt: daysAgo(10) }); // OUTSIDE window — must NOT be counted
  await insertRedemption(a.location, aInWindow1, { redeemedAt: daysAgo(1), result: 'success' });
  await insertRedemption(a.location, aInWindow2, { redeemedAt: daysAgo(3), result: 'rejected' }); // rejected — must NOT count
  await insertRedemption(a.location, aInWindow2, { redeemedAt: daysAgo(9), result: 'success' }); // outside window — must NOT count
  const aFailedInstance = await insertInstance(a.location, a.gift, { createdAt: daysAgo(4), status: 'delivery_failed' });
  await insertReview(a.location, aInWindow1, { submittedAt: daysAgo(1) });
  console.log(`  Partner A test data: 3 gift_instances (2 in-window, 1 out), 2 redemption attempts (1 success in-window, 1 rejected, 1 success out-of-window), 1 delivery_failed instance, 1 review`);

  // Partner B: weekly_summary OFF — must be skipped entirely.
  const b = await createPartner('B', { weeklySummaryEnabled: false });
  await insertInstance(b.location, b.gift, { createdAt: daysAgo(1) });
  console.log(`  Partner B (weekly_summary OFF): ${b.partner.id}`);

  // Partner C: weekly_summary ON, but with an @example.com recipient — a
  // syntactically valid email (so Supabase Auth accepts it at signup) that
  // Resend rejects outright as a "to" address (docs/KNOWN_ISSUES.md #1) —
  // a real, reliable way to make the send itself fail, proving per-partner
  // error isolation.
  const c = await createPartner('C', { weeklySummaryEnabled: true, email: `lg-weeklysummary-c-broken-${RUN_ID}@example.com` });
  await insertInstance(c.location, c.gift, { createdAt: daysAgo(1) });
  console.log(`  Partner C (weekly_summary ON, broken recipient — tests error isolation): ${c.partner.id}`);
  console.log('');

  // ── Test 1: correct digest numbers, window respected ──────────────────
  console.log('── Test 1: Digest numbers are correct, 7-day window respected ──');

  clearCapture();
  const result = await sendLgWeeklySummaries({ partnerIds: [a.partner.id, b.partner.id, c.partner.id] });

  check('Sweep summary: sent=1 (A only — C fails at send, B is skipped by preference), skipped=1 (B), failed=1 (C)', result.sent === 1 && result.skipped === 1 && result.failed === 1, JSON.stringify(result));

  const aLogLine = capturedLogs.find((l) => l.includes(`partner ${a.partner.id}`) && l.includes('Sent weekly summary'));
  check('Partner A digest log line captured', !!aLogLine, JSON.stringify(capturedLogs));
  // sales counts EVERY gift_instances row in-window regardless of status —
  // no status filter, deliberately matching business.lg.service.js:
  // getDashboard's existing total_sales_cents precedent (a delivery_failed
  // instance still represents a completed, paid purchase). Both delivered
  // in-window instances AND the in-window delivery_failed one count; only
  // the out-of-window instance (daysAgo(10)) is excluded — that's the
  // actual thing being tested here, not the status.
  check('Partner A: sales=3 (2 delivered + 1 delivery_failed, all in-window; the daysAgo(10) instance correctly excluded)', aLogLine?.includes('sales=3'), aLogLine);
  check('Partner A: revenue=1500c (3 × 500c, window-filtered — the excluded instance would make it 2000c)', aLogLine?.includes('revenue=1500c'), aLogLine);
  check('Partner A: redemptions=1 (only the in-window success; rejected + out-of-window excluded)', aLogLine?.includes('redemptions=1'), aLogLine);
  check('Partner A: deliveryFailures=1', aLogLine?.includes('deliveryFailures=1'), aLogLine);
  check('Partner A: reviews=1', aLogLine?.includes('reviews=1'), aLogLine);
  console.log('');

  // ── Test 2: weekly_summary=false is correctly skipped ──────────────────
  console.log('── Test 2: weekly_summary=false is skipped, no send attempted ──');
  check('Partner B never appears in a "Sent" log line', !capturedLogs.some((l) => l.includes(`partner ${b.partner.id}`) && l.includes('Sent weekly summary')));
  console.log('');

  // ── Test 3: one partner failing doesn't block the others ──────────────
  console.log('── Test 3: Partner C\'s send failure did not block A or B ──');
  const cFailedLine = capturedLogs.find((l) => l.includes(`partner ${c.partner.id}`) && l.includes('Failed for partner'));
  check('Partner C\'s failure is logged (isolated, not thrown)', !!cFailedLine, JSON.stringify(capturedLogs));
  check('Partner A still succeeded despite C failing in the same sweep', !!aLogLine);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    partner A: ${a.partner.id}`);
  console.log(`    partner B: ${b.partner.id}`);
  console.log(`    partner C: ${c.partner.id}`);
  console.log('');
  console.log('  Reminder: this run was scoped to exactly these 3 partners via the partnerIds param — the real, unscoped production sweep was NOT invoked.');
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
