/**
 * Review #21 (Prevent sender redemption) — live verification of every API
 * surface through which a SENDER could obtain a recipient's QR / secret code.
 * Throwaway sender / recipient accounts + gifts; cleans up after itself.
 *
 * Success bar: nothing a sender can call ever contains the instance's
 * gift_id_public (the code the QR encodes) or secure_token (the reveal link),
 * while the recipient, a "bought for myself" buyer and a guest-with-link all
 * keep working.
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = process.env.VERIFY_API_URL || 'http://localhost:3001';
const PW = 'Verify21!Pass123';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  — ' + x : ''}`); };
const stamp = Date.now();

const mkUser = async (label) => {
  const email = `smoke.bug21.${label}.${stamp}@example.com`;
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw error;
  await supabaseAdmin.from('profiles').upsert({ id: data.user.id, name: `Bug21 ${label}`, email, locale: 'en' });
  return { id: data.user.id, email };
};
const login = async (email) => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('login failed');
  return { Authorization: `Bearer ${j.access_token}` };
};
const call = async (path, { headers = {}, method = 'GET', body } = {}) => {
  const r = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
};

const { data: gift } = await supabaseAdmin.from('gifts').select('id, location_id').eq('status', 'published').limit(1).single();
const instIds = [], payIds = [], users = [];
let sender, recipient;
const mkInst = async (over) => {
  const { data, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: 'v21' + crypto.randomBytes(5).toString('hex'),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: 'value', value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000,
    buyer_email: sender.email, buyer_name: 'Bug21 sender', buyer_profile_id: sender.id,
    is_gift: true, recipient_name: 'Bug21 recipient', recipient_email: recipient.email,
    delivery_mode: 'now', status: 'delivered', delivered_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86400_000 * 60).toISOString(), ...over,
  }).select('*').single();
  if (error) throw error;
  instIds.push(data.id);
  const { data: pay, error: pe } = await supabaseAdmin.from('payments').insert({
    mollie_payment_id: 'tr_v21' + crypto.randomBytes(6).toString('hex'), amount_cents: 5000, currency: 'EUR', status: 'paid',
    customer_email: sender.email, pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(), customer_name: 'Bug21 sender',
    locale: 'en', original_amount: 50, discount_amount: 0, final_amount: 50, referrer_type: 'none', sequence_type: 'oneoff',
    product: 'lg_gift', gift_instance_id: data.id, paid_at: new Date().toISOString(),
  }).select('id').single();
  if (pe) throw pe;
  payIds.push(pay.id);
  return { ...data, paymentId: pay.id };
};

try {
  sender = await mkUser('sender'); recipient = await mkUser('recipient'); const stranger = await mkUser('stranger');
  users.push(sender.id, recipient.id, stranger.id);
  const S = await login(sender.email), R = await login(recipient.email), X = await login(stranger.email);

  const g = await mkInst({});                                                   // sender -> recipient (unclaimed)
  const mine = await mkInst({ is_gift: false, recipient_name: null, recipient_email: null }); // bought for myself
  const selfAddr = await mkInst({ recipient_email: sender.email });             // gift addressed to sender's own email
  const gClaimed = await mkInst({ recipient_profile_id: recipient.id });         // already claimed by recipient

  // 1. buyer's checkout confirmation
  const st = await call(`/api/lg/checkout/${g.paymentId}/status`);
  check('Checkout confirmation of a GIFT never returns the recipient link/code', st.status === 200 && st.json.secure_token === null && st.json.gift_id_public === null && !st.text.includes(g.secure_token) && !st.text.includes(g.gift_id_public));
  const stMine = await call(`/api/lg/checkout/${mine.paymentId}/status`);
  check('Checkout confirmation of a "bought for myself" purchase still returns link/code', stMine.json.secure_token === mine.secure_token && stMine.json.gift_id_public === mine.gift_id_public);

  // 2. every sender-facing customer endpoint: grep the raw bytes for the credentials
  const senderBlobs = {
    given: await call('/api/lg/me/given', { headers: S }),
    history: await call('/api/lg/me/gifts?tab=history', { headers: S }),
    bought: await call('/api/lg/me/gifts?tab=bought', { headers: S }),
    detail: await call(`/api/lg/me/given/${g.id}`, { headers: S }),
    detailClaimed: await call(`/api/lg/me/given/${gClaimed.id}`, { headers: S }),
  };
  const leaked = (blob, inst) => blob.text.includes(inst.gift_id_public) || blob.text.includes(inst.secure_token);
  check('Sender Given list: no code / token for any gift they SENT', !leaked(senderBlobs.given, g) && !leaked(senderBlobs.given, gClaimed));
  check('Sender History list: no code / token for sent gifts', !leaked(senderBlobs.history, g) && !leaked(senderBlobs.history, gClaimed));
  check('Sender Given detail: 200 but no code / token / QR', senderBlobs.detail.status === 200 && !leaked(senderBlobs.detail, g) && !senderBlobs.detail.text.includes('qr_code'));
  check('Sender Given detail (already claimed by recipient): no code / token', senderBlobs.detailClaimed.status === 200 && !leaked(senderBlobs.detailClaimed, gClaimed));
  check('Sender still sees the "bought for myself" gift code in their own Bought tab (they ARE the recipient)', senderBlobs.bought.text.includes(mine.gift_id_public));

  // 3. recipient-only endpoints refuse the sender
  check('Sender cannot open /me/gifts/:id (recipient view) of a gift they sent', (await call(`/api/lg/me/gifts/${gClaimed.id}`, { headers: S })).status === 404);

  // 4. claiming
  const sClaim = await call(`/api/lg/reveal/${g.secure_token}/claim`, { method: 'POST', headers: S });
  check('Sender claiming their own gift is refused (403 sender_cannot_claim)', sClaim.status === 403 && sClaim.json?.error === 'sender_cannot_claim', JSON.stringify(sClaim.json));
  const { data: afterClaim } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', g.id).single();
  check('...and the gift was NOT reassigned to the sender', afterClaim.recipient_profile_id === null);
  check('Sender still cannot reach the code after the refused claim', (await call(`/api/lg/me/gifts/${g.id}`, { headers: S })).status === 404);
  const selfClaim = await call(`/api/lg/reveal/${selfAddr.secure_token}/claim`, { method: 'POST', headers: S });
  check('Gift addressed to the sender\'s OWN email can be claimed by them (self-addressed is legitimate)', selfClaim.status === 200);
  const rClaim = await call(`/api/lg/reveal/${g.secure_token}/claim`, { method: 'POST', headers: R });
  check('Recipient claims the gift normally (200)', rClaim.status === 200);
  const rDetail = await call(`/api/lg/me/gifts/${g.id}`, { headers: R });
  check('Recipient then sees QR + code in My Gifts', rDetail.status === 200 && rDetail.json.gift_id_public === g.gift_id_public && !!rDetail.json.qr_code_base64);

  // 5. the reveal link (a recipient credential) by viewer
  const g2 = await mkInst({});
  const anon = await call(`/api/lg/reveal/${g2.secure_token}`);
  check('Reveal link, anonymous guest with the link: QR + code returned (guest access works)', anon.status === 200 && !!anon.json.qr_code_base64 && anon.json.gift_id_public === g2.gift_id_public && anon.json.sender_view === false);
  const asRecipient = await call(`/api/lg/reveal/${g2.secure_token}`, { headers: R });
  check('Reveal link as the recipient (signed in): QR + code returned', !!asRecipient.json.qr_code_base64 && asRecipient.json.sender_view === false);
  const asStranger = await call(`/api/lg/reveal/${g2.secure_token}`, { headers: X });
  check('Reveal link as an unrelated signed-in account holding the link: still works (link = credential)', !!asStranger.json.qr_code_base64);
  const asSender = await call(`/api/lg/reveal/${g2.secure_token}`, { headers: S });
  check('Reveal link opened in the SENDER\'s session: no QR, no code, sender_view=true', asSender.status === 200 && asSender.json.qr_code_base64 === null && asSender.json.gift_id_public === null && asSender.json.sender_view === true && !asSender.text.includes(g2.gift_id_public));
  const g3 = await mkInst({});
  await call(`/api/lg/reveal/${g3.secure_token}`, { headers: S });
  await new Promise((r) => setTimeout(r, 800));
  const { data: rv } = await supabaseAdmin.from('gift_instances').select('revealed_at').eq('id', g3.id).single();
  check('Sender previewing their own link does not mark the gift "opened"', rv.revealed_at === null);
  const sMine = await call(`/api/lg/reveal/${mine.secure_token}`, { headers: S });
  check('"Bought for myself": the buyer opening their own link still gets QR + code (buyer = recipient)', !!sMine.json.qr_code_base64 && sMine.json.sender_view === false);
  const sSelfAddr = await call(`/api/lg/reveal/${selfAddr.secure_token}`, { headers: S });
  check('Self-addressed gift: sender (who is the addressee) still gets QR + code', !!sSelfAddr.json.qr_code_base64);
} catch (e) {
  fail++; console.log('ERROR', e);
} finally {
  if (instIds.length) {
    await supabaseAdmin.from('payments').delete().in('id', payIds);
    await supabaseAdmin.from('gift_redemptions').delete().in('gift_instance_id', instIds);
    await supabaseAdmin.from('gift_instances').delete().in('id', instIds);
  }
  for (const id of users) { await supabaseAdmin.from('profiles').delete().eq('id', id); await supabaseAdmin.auth.admin.deleteUser(id); }
  console.log('cleanup done');
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
