import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { setAvailability } from '../services/adminAvailability.service.js';
import { getGiftInstanceForScan } from '../services/lg.scan.service.js';

let fail = 0;
const check = (n, ok, x = '') => { console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${n} ${ok ? '' : x}`); if (!ok) fail++; };

const { data: inst } = await supabaseAdmin
  .from('gift_instances')
  .select('id, gift_id_public, gift_template_id, status, expires_at')
  .in('status', ['delivered', 'opened', 'partially_redeemed', 'active'])
  .not('gift_template_id', 'is', null)
  .limit(30);
const row = (inst ?? []).find((r) => !r.expires_at || new Date(r.expires_at) > new Date());
if (!row) { console.log('No redeemable instance in dev data - skipped'); process.exit(0); }
const { data: admin } = await supabaseAdmin.from('admin_users').select('id').limit(1).maybeSingle();
const actorId = admin.id;
const giftId = row.gift_template_id;
try {
  const base = await getGiftInstanceForScan(row.gift_id_public);
  check('baseline redeemable', base.live_eligibility === 'redeemable', base.live_eligibility);
  await setAvailability({ targetType: 'gift', id: giftId, state: 'stopped_for_sale', reason: '[TEST] stop', actorId });
  const a = await getGiftInstanceForScan(row.gift_id_public);
  check('stopped_for_sale: purchased voucher stays redeemable', a.live_eligibility === 'redeemable', a.live_eligibility);
  await setAvailability({ targetType: 'gift', id: giftId, state: 'not_redeemable', reason: '[TEST] nr', impossibleConfirmed: true, actorId });
  const b = await getGiftInstanceForScan(row.gift_id_public);
  check('not_redeemable: redemption blocked', b.live_eligibility === 'not_redeemable', b.live_eligibility);
  const { data: still } = await supabaseAdmin.from('gift_instances').select('id, status').eq('id', row.id).single();
  check('purchased gift record still exists unchanged', still.status === row.status);
} finally {
  await setAvailability({ targetType: 'gift', id: giftId, state: 'live', reason: '[TEST] cleanup', actorId }).catch(() => {});
}
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
