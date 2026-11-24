import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) { pass++; console.log(`  ✅ ${label}`); } else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); } }

async function makePartner(tag, verificationStatus) {
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] PendingOrder ${tag} ${RUN}`, email: `pendingorder-${tag}-${RUN}@example.com`,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'), active: true,
  }).select().single();
  if (verificationStatus) {
    await supabaseAdmin.from('partner_payout_details').insert({
      partner_id: partner.id, account_holder_name: `[SMOKE TEST] ${tag}`, iban: 'NL91ABNA0417164300', bank_name: 'Test Bank',
      verification_status: verificationStatus,
    });
  }
  return partner;
}

async function main() {
  console.log('\n🧪 Payout list ordering — pending_review at the top (both LC and LG tabs)\n');

  // AAA sorts first alphabetically, verified (should rank BELOW pending) —
  // "ZZZ" pending should still outrank it despite alphabetical order too.
  const verified = await makePartner('AAA-Verified', 'verified');
  const pending = await makePartner('ZZZ-Pending', 'pending_review');
  const missing = await makePartner('MMM-Missing', null);

  const adminEmail = `pendingorder-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const loginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  for (const [label, path] of [['LocalsChoice', '/api/admin/payouts'], ['LocalGifts', '/api/admin/lg-payouts']]) {
    const res = await fetch(`${API}${path}`, { headers });
    const full = await res.json();
    const mine = full.filter((r) => r.partner_name.includes(`${RUN}`));
    const order = mine.map((r) => r.partner_name);
    console.log(`  [${label}] Order:`, order);
    const idxPending = order.findIndex((n) => n.includes('ZZZ-Pending'));
    const idxVerified = order.findIndex((n) => n.includes('AAA-Verified'));
    const idxMissing = order.findIndex((n) => n.includes('MMM-Missing'));
    check(`[${label}] pending_review ranks FIRST, ahead of an alphabetically-earlier verified vendor`, idxPending < idxVerified && idxPending < idxMissing, JSON.stringify(order));
  }

  console.log(`\n${pass} passed, ${fail} failed`);

  console.log('Cleaning up…');
  for (const p of [verified, pending, missing]) {
    await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', p.id);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', p.id);
    await supabaseAdmin.from('partners').delete().eq('id', p.id);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleaned up.\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
