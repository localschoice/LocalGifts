// Review #1 - Gift Journey for sender AND recipient, incl. the recipient's reaction (needs migration 180).
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 170) : ''}`); };
const stamp = Date.now();
const users = [];
let instanceId = null;
let giftIdForCleanup = null;
const browser = await chromium.launch();

async function makeUser(tag) {
  const email = `smoke.j.${tag}.${stamp}@example.com`;
  const { data, error } = await db.auth.admin.createUser({ email, password: 'Journey!234', email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  await db.from('profiles').upsert({ id: data.user.id, name: tag === 'sender' ? 'Sam Sender' : 'Noa', email, locale: 'en' });
  await db.from('lg_customer_preferences').insert({ customer_id: data.user.id, category_slugs: ['shops'] });
  return { id: data.user.id, email };
}
async function signedInPage(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'en'); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 });
  await p.getByLabel(/email/i).fill(user.email);
  await p.locator('#password').fill('Journey!234');
  await p.getByRole('button', { name: /sign in/i }).click();
  await p.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 60000 });
  return p;
}

try {
  const probe = await db.from('gift_instances').select('reaction_emoji').limit(1);
  if (probe.error) { console.log('Migration 180 is not applied yet - run BACKEND/db/migrations/180_gift_recipient_reaction.sql first.'); process.exit(2); }

  const sender = await makeUser('sender');
  const recipient = await makeUser('recipient');
  const { data: gift } = await db.from('gifts').select('id, type, location_id, price_cents, locations!inner(active)').eq('status', 'published').eq('type', 'offer').eq('locations.active', true).limit(1).maybeSingle();

  giftIdForCleanup = gift.id;
  const t0 = Date.now() - 3 * 86400000;
  const iso = (ms) => new Date(ms).toISOString();
  const ins = await db.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: gift.type,
    buyer_profile_id: sender.id, buyer_email: sender.email, buyer_name: 'Sam Sender',
    recipient_profile_id: recipient.id, recipient_email: recipient.email, recipient_name: 'Noa',
    is_gift: true, status: 'delivered', delivery_mode: 'now',
    delivered_at: iso(t0 + 60000), revealed_at: iso(t0 + 86400000), created_at: iso(t0),
    price_paid_cents: gift.price_cents, personal_message: 'Enjoy!',
  }).select('id').single();
  if (ins.error) throw ins.error;
  instanceId = ins.data.id;

  console.log('\n=== Recipient ===');
  const r = await signedInPage(recipient);
  await r.goto(`${BASE}/my-gifts/${instanceId}`, { waitUntil: 'load', timeout: 150000 });
  await r.getByTestId('reaction-form').waitFor({ timeout: 90000 });
  let body = await r.locator('body').innerText();
  check('Recipient journey: received, opened, ready to use', /Gift received/.test(body) && /Opened/.test(body) && /Ready to use/.test(body));
  check('Recipient does not see purchase / sender events', !/Purchased/.test(body));
  check('Reaction form is offered', (await r.getByRole('radio').count()) === 5);
  check('Send is disabled until an emoji is chosen', await r.getByTestId('reaction-send').isDisabled());
  await r.getByRole('radio').nth(1).click();
  await r.locator('textarea').fill('Thank you so much!');
  await r.getByTestId('reaction-send').click();
  await r.getByTestId('reaction-sent').waitFor({ timeout: 20000 });
  check('Reaction is saved and shown to the recipient', /Thank you so much/.test(await r.getByTestId('reaction-sent').innerText()));
  const { data: row } = await db.from('gift_instances').select('reaction_emoji, reaction_message, reacted_at').eq('id', instanceId).single();
  check('Stored in the database', row.reaction_emoji === '😍' && row.reaction_message === 'Thank you so much!' && !!row.reacted_at);
  await r.screenshot({ path: 'scripts/_bug1-recipient.png', fullPage: true });

  console.log('\n=== Sender ===');
  const s = await signedInPage(sender);
  await s.goto(`${BASE}/given/${instanceId}`, { waitUntil: 'load', timeout: 150000 });
  await s.getByText('Gift details').waitFor({ timeout: 90000 });
  await s.waitForTimeout(1500);
  body = await s.locator('body').innerText();
  check('Page says Given / follow the status and reaction', /Follow the status and reaction/.test(body));
  check('Sender journey: purchased, sent, opened', /Purchased/.test(body) && /Sent/.test(body) && /Opened/.test(body));
  check('Sender sees the recipient reaction with message', /Noa reacted/.test(body) && /Thank you so much/.test(body) && body.includes('😍'));
  check('Sender sees who it was for', /To: Noa/.test(body));
  check('Sender never sees a QR/code', (await s.locator('img[src^="data:image/png"]').count()) === 0);
  await s.screenshot({ path: 'scripts/_bug1-sender.png', fullPage: true });

  console.log('\n=== Availability states on a purchased Gift (mock C / D) ===');
  await db.from('gifts').update({ availability_state: 'stopped_for_sale', availability_reason: '[TEST]' }).eq('id', gift.id);
  await r.goto(`${BASE}/my-gifts/${instanceId}`, { waitUntil: 'load', timeout: 150000 });
  await r.getByTestId('availability-stopped').waitFor({ timeout: 60000 });
  check('Stopped for sale: badge and stays-valid note', /No longer for sale/.test(await r.getByTestId('availability-stopped').innerText()));
  await db.from('gifts').update({ availability_state: 'not_redeemable', availability_reason: '[TEST]' }).eq('id', gift.id);
  await r.goto(`${BASE}/my-gifts/${instanceId}`, { waitUntil: 'load', timeout: 150000 });
  await r.getByTestId('availability-view-solution').waitFor({ timeout: 60000 });
  check('Not redeemable: red badge and View solution button', /No longer redeemable/.test(await r.getByTestId('availability-not-redeemable').innerText()));
  await r.screenshot({ path: 'scripts/_bug1-notredeemable.png', fullPage: true });
  await r.getByTestId('availability-view-solution').click();
  await r.getByTestId('resolution-credit').waitFor({ timeout: 60000 });
  check('Solution page offers replacement / credit / refund by email to support', (await r.getByTestId('resolution-replacement').count()) === 1 && (await r.getByTestId('resolution-refund').count()) === 1 && /support@localgifts.nl/.test(await r.getByTestId('resolution-credit').getAttribute('href')));
  await r.screenshot({ path: 'scripts/_bug1-resolution.png' });
  await db.from('gifts').update({ availability_state: 'live', availability_reason: null }).eq('id', gift.id);

  console.log('\n=== Roles are enforced ===');
  const other = await db.from('gift_instances').select('id').eq('id', instanceId).single();
  const res = await s.evaluate(async ({ id }) => {
    const raw = Object.keys(localStorage).find((k) => k.includes('auth-token'));
    const token = raw ? JSON.parse(localStorage.getItem(raw)).access_token : '';
    const r = await fetch(`http://localhost:3001/api/lg/me/gifts/${id}/reaction`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ emoji: '❤️' }) });
    return r.status;
  }, { id: other.data.id });
  check('The sender cannot post a reaction on their own gift', res === 404, res);
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
} finally {
  if (giftIdForCleanup) await db.from('gifts').update({ availability_state: 'live', availability_reason: null }).eq('id', giftIdForCleanup);
  if (instanceId) await db.from('gift_instances').delete().eq('id', instanceId);
  for (const id of users) {
    await db.from('lg_customer_preferences').delete().eq('customer_id', id);
    await db.from('profiles').delete().eq('id', id);
    await db.auth.admin.deleteUser(id);
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
