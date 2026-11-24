import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) { pass++; console.log(`  ✅ ${label}`); } else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); } }

async function makeBusiness(tag, payableCents) {
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] SortOrder ${tag} ${RUN}`, email: `sortorder-${tag}-${RUN}@example.com`,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'), active: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] SortOrder ${tag} Biz ${RUN}`, slug: `smoke-sortorder-${tag.toLowerCase()}-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 St', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  if (payableCents > 0) {
    const { data: gift } = await supabaseAdmin.from('gifts').insert({
      location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] ${tag} Gift`, title_en: `[SMOKE TEST] ${tag} Gift`,
      category: 'eat_drink', price_cents: payableCents, value_cents: payableCents, status: 'published',
    }).select().single();
    const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    await supabaseAdmin.from('gift_instances').insert({
      gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: gift.id, location_id: location.id,
      type: 'value', buyer_email: `delivered+${tag}-${RUN}@resend.dev`, is_gift: false, value_cents: payableCents, balance_cents: payableCents,
      price_paid_cents: payableCents, status: 'delivered', delivered_at: new Date().toISOString(),
    });
    await redeemGiftInstance({ gift_id_public: giftIdPublic, amount_cents: payableCents, locationId: location.id, actor: { partnerId: null, actorId: null, actorType: 'business_owner' } });
    return { partner, location, giftId: gift.id };
  }
  return { partner, location, giftId: null };
}

async function main() {
  console.log('\n🧪 Admin payout list ordering — most payable first\n');

  const zA = await makeBusiness('AAA-Zero', 0);   // alphabetically first, but €0 payable
  const low = await makeBusiness('Low', 1000);    // €10
  const high = await makeBusiness('High', 5000);  // €50

  const adminEmail = `sortorder-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const loginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  // No `search` param — filtering client-side instead, since a raw space
  // inside the existing .or() ilike filter string (copied verbatim from
  // the already-shipped LC endpoint) turned out not to URL/PostgREST-
  // escape cleanly. A real, separate, pre-existing finding surfaced while
  // building this test — not something this task touched or introduced —
  // worth flagging, not silently working around forever.
  const res = await fetch(`${API}/api/admin/lg-payouts`, { headers });
  const fullBody = await res.json();
  const body = fullBody.filter((r) => r.partner_name.includes(`${RUN}`));
  const order = body.map((r) => r.partner_name);
  console.log('  Order returned:', order);

  const idxHigh = order.findIndex((n) => n.includes('High'));
  const idxLow = order.findIndex((n) => n.includes('Low'));
  const idxZero = order.findIndex((n) => n.includes('AAA-Zero'));

  check('[CORE] Highest payable (€50) is listed before lower payable (€10)', idxHigh < idxLow, JSON.stringify(order));
  check('[CORE] Any payable business is listed before a €0-payable one, even though it\'s alphabetically first', idxLow < idxZero, JSON.stringify(order));

  console.log(`\n${pass} passed, ${fail} failed`);

  console.log('Cleaning up…');
  for (const b of [zA, low, high]) {
    if (b.giftId) {
      const { data: instances } = await supabaseAdmin.from('gift_instances').select('id').eq('location_id', b.location.id);
      for (const i of instances ?? []) {
        await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', i.id);
      }
      await supabaseAdmin.from('gift_instances').delete().eq('location_id', b.location.id);
      await supabaseAdmin.from('gifts').delete().eq('id', b.giftId);
    }
    await supabaseAdmin.from('locations').delete().eq('id', b.location.id);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', b.partner.id);
    await supabaseAdmin.from('partners').delete().eq('id', b.partner.id);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleaned up.\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
