/**
 * Review #6 (part 2) — My Gifts details/journey, live API verification.
 * Creates a throwaway SENDER + RECIPIENT account and gifts in every state,
 * then checks both roles' tabs + detail endpoints (role routing, journey
 * data, balances, no recipient code leaking into the sender journey fields
 * this task added). Prints the fixture so the browser script can reuse it
 * (VERIFY6_KEEP=1 keeps data; otherwise it cleans up).
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = process.env.VERIFY_API_URL || 'http://localhost:3001';
const PW = 'Verify6!Pass123';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  — ' + x : ''}`); };

const stamp = Date.now();
const mkUser = async (label) => {
  const email = `smoke.bug6.${label}.${stamp}@example.com`;
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw error;
  await supabaseAdmin.from('profiles').upsert({ id: data.user.id, name: `Bug6 ${label}`, email, locale: 'en' });
  return { id: data.user.id, email };
};
const login = async (email) => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('login failed ' + JSON.stringify(j));
  return { Authorization: `Bearer ${j.access_token}` };
};
const get = async (headers, path) => {
  const r = await fetch(`${API}${path}`, { headers });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, body };
};

const { data: gift } = await supabaseAdmin.from('gifts').select('id, location_id').eq('status', 'published').limit(1).single();
const instIds = []; const users = [];
const mk = async (over) => {
  const { data, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: 'v6' + crypto.randomBytes(5).toString('hex'),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: 'value',
    value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000,
    buyer_email: sender.email, buyer_name: 'Bug6 sender', buyer_profile_id: sender.id,
    is_gift: true, recipient_name: 'Bug6 recipient', recipient_email: recipient.email,
    delivery_mode: 'now', status: 'delivered', delivered_at: new Date(Date.now() - 86400_000 * 3).toISOString(),
    expires_at: new Date(Date.now() + 86400_000 * 60).toISOString(), ...over,
  }).select('*').single();
  if (error) throw error;
  instIds.push(data.id);
  return data;
};

let sender, recipient;
try {
  sender = await mkUser('sender'); recipient = await mkUser('recipient'); users.push(sender.id, recipient.id);

  const g1 = await mk({ recipient_profile_id: recipient.id, status: 'partially_redeemed', balance_cents: 3000, revealed_at: new Date(Date.now() - 86400_000 * 2).toISOString() });
  await supabaseAdmin.from('gift_redemptions').insert({ gift_instance_id: g1.id, location_id: gift.location_id, amount_cents: 2000, balance_before_cents: 5000, balance_after_cents: 3000, result: 'success', redeemed_at: new Date(Date.now() - 86400_000).toISOString() });
  const g2 = await mk({ recipient_profile_id: recipient.id, status: 'redeemed', balance_cents: 0, revealed_at: new Date(Date.now() - 86400_000 * 2).toISOString() });
  await supabaseAdmin.from('gift_redemptions').insert({ gift_instance_id: g2.id, location_id: gift.location_id, amount_cents: 5000, balance_before_cents: 5000, balance_after_cents: 0, result: 'success' });
  const g3 = await mk({ status: 'scheduled', delivery_mode: 'scheduled', scheduled_at: new Date(Date.now() + 86400_000 * 5).toISOString(), delivered_at: null });
  const g4 = await mk({ is_gift: false, recipient_name: null, recipient_email: null, status: 'delivered', buyer_profile_id: sender.id });
  const g5 = await mk({ status: 'expired', expires_at: new Date(Date.now() - 86400_000).toISOString() });
  console.log('FIXTURE', JSON.stringify({ sender, recipient, password: PW, g: { partial: g1.id, redeemed: g2.id, scheduled: g3.id, self: g4.id, expired: g5.id } }));

  const S = await login(sender.email), R = await login(recipient.email);

  // ---- sender side
  const sGiven = await get(S, '/api/lg/me/given');
  const givenIds = sGiven.body.items.map((i) => i.id);
  check('Given tab: shows delivered/partial + scheduled gifts, all role=given', [g1.id, g3.id].every((id) => givenIds.includes(id)) && sGiven.body.items.every((i) => i.role === 'given'));
  const sHist = await get(S, '/api/lg/me/gifts?tab=history');
  const hById = Object.fromEntries(sHist.body.items.map((i) => [i.id, i]));
  check('Sender History contains redeemed + expired Given gifts with role=given', hById[g2.id]?.role === 'given' && hById[g5.id]?.role === 'given', JSON.stringify(Object.values(hById).map((i) => i.role)));
  check('History payload does not leak buyer/recipient profile ids', sHist.body.items.every((i) => !('buyer_profile_id' in i) && !('recipient_profile_id' in i)));
  const sBought = await get(S, '/api/lg/me/gifts?tab=bought');
  check('Bought tab: self-purchase present with role=self', sBought.body.items.some((i) => i.id === g4.id && i.role === 'self'));

  const gd = await get(S, `/api/lg/me/given/${g1.id}`);
  check('Sender detail (partially used): 200, role=given, Value balance 3000/5000', gd.status === 200 && gd.body.role === 'given' && gd.body.balance_cents === 3000 && gd.body.value_cents === 5000, JSON.stringify({ s: gd.status, b: gd.body?.balance_cents }));
  check('Sender journey data: opened (revealed_at) + 1 redemption (2000 → 3000 left)', !!gd.body.revealed_at && gd.body.redemptions?.length === 1 && gd.body.redemptions[0].balance_after_cents === 3000);
  const gdHist = await get(S, `/api/lg/me/given/${g2.id}`);
  check('Sender can open a REDEEMED (History) Given gift detail', gdHist.status === 200 && gdHist.body.status === 'redeemed' && gdHist.body.redemptions.length === 1);
  const gdExp = await get(S, `/api/lg/me/given/${g5.id}`);
  check('Sender can open an EXPIRED (History) Given gift detail', gdExp.status === 200 && gdExp.body.status === 'expired');
  const gdSched = await get(S, `/api/lg/me/given/${g3.id}`);
  check('Sender detail (scheduled): scheduled_at present, no delivered_at, no redemptions', gdSched.status === 200 && !!gdSched.body.scheduled_at && gdSched.body.delivered_at === null && gdSched.body.redemptions.length === 0);
  const wrong = await get(S, `/api/lg/me/gifts/${g2.id}`);
  check('(why role routing matters) sender hitting recipient-only /me/gifts/:id → 404', wrong.status === 404);

  // ---- recipient side
  const rRecv = await get(R, '/api/lg/me/gifts?tab=received');
  check('Recipient Received tab: partially used gift, role=received', rRecv.body.items.some((i) => i.id === g1.id && i.role === 'received'));
  const rHist = await get(R, '/api/lg/me/gifts?tab=history');
  check('Recipient History: redeemed gift with role=received', rHist.body.items.some((i) => i.id === g2.id && i.role === 'received'));
  const rd = await get(R, `/api/lg/me/gifts/${g1.id}`);
  check('Recipient detail: 200, role=received, opened + redemption journey + balance', rd.status === 200 && rd.body.role === 'received' && !!rd.body.revealed_at && rd.body.redemptions?.length === 1 && rd.body.balance_cents === 3000);
  const rdHist = await get(R, `/api/lg/me/gifts/${g2.id}`);
  check('Recipient can open the REDEEMED detail with its redemption journey', rdHist.status === 200 && rdHist.body.status === 'redeemed' && rdHist.body.redemptions.length === 1);
  const sd = await get(S, `/api/lg/me/gifts/${g4.id}`);
  check('Self-purchase detail: role=self', sd.status === 200 && sd.body.role === 'self');
  const rBlocked = await get(R, `/api/lg/me/given/${g1.id}`);
  check('Recipient cannot open the sender-side detail (404)', rBlocked.status === 404);
  check('Sender Given detail has no QR / base64 code', gd.body.qr_code_base64 === undefined);
} catch (e) {
  fail++; console.log('ERROR', e);
} finally {
  if (process.env.VERIFY6_KEEP !== '1') {
    if (instIds.length) {
      await supabaseAdmin.from('gift_redemptions').delete().in('gift_instance_id', instIds);
      await supabaseAdmin.from('gift_delivery_attempts').delete().in('gift_instance_id', instIds);
      await supabaseAdmin.from('gift_instances').delete().in('id', instIds);
    }
    for (const id of users) {
      await supabaseAdmin.from('profiles').delete().eq('id', id);
      await supabaseAdmin.auth.admin.deleteUser(id);
    }
    console.log('cleanup done');
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
