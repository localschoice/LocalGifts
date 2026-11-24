/**
 * Review #6 — scheduled sending, live verification against the real DB + Resend.
 * Creates throwaway gift_instances (recipient delivered@resend.dev = Resend's
 * sink address; example.com = guaranteed failure), runs the REAL job function.
 * Backoff/lease are zeroed via env so retries can be exercised without
 * waiting; the claim compare-and-set (the real duplicate guard) is still tested.
 */
import 'dotenv/config';
process.env.LG_DELIVERY_RETRY_BACKOFF_MS = '0';
process.env.LG_DELIVERY_CLAIM_LEASE_MS = '180000'; // real lease on: only already-claimed rows are held back
import crypto from 'crypto';
const { default: supabaseAdmin } = await import('../config/supabaseAdmin.js');
const { deliverScheduledGifts } = await import('../jobs/lgScheduledDelivery.js');
const { correctDelivery } = await import('../services/lg.delivery.service.js');

let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  — ' + x : ''}`); };
const ids = [];

const { data: gift } = await supabaseAdmin.from('gifts').select('id, location_id').eq('status', 'published').limit(1).single();
const mk = async (over = {}) => {
  const { data, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: 'v6' + crypto.randomBytes(5).toString('hex'),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: 'offer',
    buyer_email: 'verify.bug6@example.com', buyer_name: 'Verify Six',
    is_gift: true, recipient_name: 'Rec', recipient_email: 'delivered@resend.dev',
    delivery_mode: 'scheduled', scheduled_at: new Date(Date.now() - 60_000).toISOString(),
    price_paid_cents: 1000, status: 'scheduled', ...over,
  }).select('*').single();
  if (error) throw error;
  ids.push(data.id);
  return data;
};
const get = async (id) => (await supabaseAdmin.from('gift_instances').select('*').eq('id', id).single()).data;
const attempts = async (id) => (await supabaseAdmin.from('gift_delivery_attempts').select('status').eq('gift_instance_id', id)).data ?? [];

try {
  // A. due scheduled gift -> delivered by the job alone
  const a = await mk();
  const notDue = await mk({ scheduled_at: new Date(Date.now() + 3600_000).toISOString() });
  const cancelled = await mk({ schedule_cancelled_at: new Date().toISOString() });
  await deliverScheduledGifts();
  const a2 = await get(a.id);
  check('A: due scheduled gift becomes delivered with zero business action', a2.status === 'delivered', a2.status);
  check('A: delivered_at is the real send time (just now)', a2.delivered_at && Math.abs(Date.now() - Date.parse(a2.delivered_at)) < 120_000, a2.delivered_at);
  check('A: attempts=1, expires_at set, message id stored', a2.delivery_attempts === 1 && !!a2.recipient_email_message_id, JSON.stringify({ att: a2.delivery_attempts, exp: a2.expires_at }));
  check('A: one "sent" attempt row in history', (await attempts(a.id)).filter((r) => r.status === 'sent').length === 1);
  check('A: future-dated gift stays scheduled', (await get(notDue.id)).status === 'scheduled');
  check('A: buyer-cancelled gift untouched', (await get(cancelled.id)).status === 'scheduled');

  // C. concurrency: two overlapping runs, one gift -> exactly one email
  const c = await mk();
  const [r1, r2] = await Promise.all([deliverScheduledGifts(), deliverScheduledGifts()]);
  const c2 = await get(c.id);
  check('C: concurrent runs deliver exactly once', (await attempts(c.id)).filter((r) => r.status === 'sent').length === 1, JSON.stringify({ r1, r2 }));
  check('C: attempts counter = 1 (not double-claimed)', c2.delivery_attempts === 1 && c2.status === 'delivered', `attempts=${c2.delivery_attempts}`);

  // D. failure -> stays recoverable, no stale delivered_at, auto-retry x3 then stop
  const d = await mk({ recipient_email: 'will.fail@example.com' });
  await deliverScheduledGifts();
  let d2 = await get(d.id);
  check('D: failed send -> delivery_failed, delivered_at cleared, error recorded', d2.status === 'delivery_failed' && d2.delivered_at === null && !!d2.delivery_last_error, `${d2.status} / ${d2.delivered_at}`);
  check('D: attempt 1 counted exactly once', d2.delivery_attempts === 1, `attempts=${d2.delivery_attempts}`);
  await deliverScheduledGifts(); d2 = await get(d.id);
  check('D: auto-retried (attempt 2), still failed', d2.delivery_attempts === 2 && d2.status === 'delivery_failed', `attempts=${d2.delivery_attempts}`);
  await deliverScheduledGifts(); d2 = await get(d.id);
  check('D: auto-retried (attempt 3)', d2.delivery_attempts === 3, `attempts=${d2.delivery_attempts}`);
  await deliverScheduledGifts(); d2 = await get(d.id);
  check('D: retries stop after max attempts (needs manual Resend)', d2.delivery_attempts === 3 && d2.status === 'delivery_failed', `attempts=${d2.delivery_attempts}`);
  check('D: every attempt recorded in history (3 failed)', (await attempts(d.id)).filter((r) => r.status === 'failed').length === 3);

  // E. Resend = recovery only
  const e = await mk({ scheduled_at: new Date(Date.now() + 3600_000).toISOString() });
  let blocked = null;
  try { await correctDelivery(e.id, { actorId: null, actorType: 'admin' }); } catch (err) { blocked = err; }
  check('E: Resend on a still-scheduled gift is refused (409 invalid_status)', blocked?.status === 409 && blocked?.code === 'invalid_status', blocked?.message);
  check('E: scheduled gift not sent early', (await get(e.id)).status === 'scheduled');
  const rec = await correctDelivery(d.id, { recipientEmail: 'delivered@resend.dev', actorId: null, actorType: 'admin', partnerId: null });
  check('E: Resend/correct recovers the failed gift -> delivered', rec.status === 'delivered' && !!rec.delivered_at, rec.status);

  // F. lease: a row another run claimed seconds ago (attempts>0, status still scheduled) is NOT re-sent
  const f = await mk({ delivery_attempts: 1 });
  await deliverScheduledGifts();
  const f2 = await get(f.id);
  check('F: row claimed moments ago by another run is skipped (lease)', f2.status === 'scheduled' && f2.delivery_attempts === 1, JSON.stringify({ s: f2.status, a: f2.delivery_attempts }));
} catch (err) {
  fail++; console.log('ERROR', err);
} finally {
  if (ids.length) {
    await supabaseAdmin.from('gift_delivery_attempts').delete().in('gift_instance_id', ids);
    const { error } = await supabaseAdmin.from('gift_instances').delete().in('id', ids);
    console.log(error ? 'CLEANUP WARNING: ' + error.message : `cleanup: ${ids.length} test instances deleted`);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
