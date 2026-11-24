// When the countdown reaches zero the card must move on by itself once the delivery job has run.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 120) : ''}`); };
const email = `smoke.snd.${Date.now()}@example.com`;
let userId, instanceId;
const browser = await chromium.launch();
try {
  const u = await db.auth.admin.createUser({ email, password: 'Send!23456', email_confirm: true });
  userId = u.data.user.id;
  await db.from('profiles').upsert({ id: userId, name: 'Send Tester', email, locale: 'en' });
  await db.from('lg_customer_preferences').insert({ customer_id: userId, category_slugs: ['shops'] });
  const { data: gift } = await db.from('gifts').select('id, type, location_id, price_cents, locations!inner(active)').eq('status', 'published').eq('type', 'offer').eq('locations.active', true).eq('availability_state', 'live').limit(1).maybeSingle();
  const ins = await db.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: gift.type, buyer_profile_id: userId, buyer_email: email, buyer_name: 'Send Tester',
    recipient_email: 'delivered+snd@resend.dev', recipient_name: 'Noa', is_gift: true, status: 'scheduled', delivery_mode: 'scheduled',
    scheduled_at: new Date(Date.now() + 25 * 1000).toISOString(), price_paid_cents: gift.price_cents,
  }).select('id').single();
  if (ins.error) throw ins.error;
  instanceId = ins.data.id;

  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto('http://localhost:3000/sign-in', { waitUntil: 'load', timeout: 150000 });
  await p.getByLabel(/email/i).fill(email);
  await p.locator('#password').fill('Send!23456');
  await p.getByRole('button', { name: /sign in/i }).click();
  await p.waitForURL((x) => !x.pathname.includes('/sign-in'), { timeout: 60000 });
  await p.goto('http://localhost:3000/my-gifts/given/scheduled', { waitUntil: 'load', timeout: 150000 });
  const cd = p.getByTestId('send-countdown').first();
  await cd.waitFor({ timeout: 90000 });
  await p.getByText('Sending…').waitFor({ timeout: 60000 });
  check('At zero the card says Sending…', true);

  // the delivery job (runs every 5 minutes in the backend) - run it once now
  const out = execSync('node -e "import(\'dotenv/config\').then(()=>import(\'./jobs/lgScheduledDelivery.js\')).then(async m=>{await m.deliverScheduledGifts();process.exit(0)})"', { cwd: new URL('../../BACKEND', import.meta.url), encoding: 'utf8' });
  const { data: row } = await db.from('gift_instances').select('status, delivered_at').eq('id', instanceId).single();
  check('The job sent it (status delivered)', row.status === 'delivered', JSON.stringify(row));

  await p.getByText('No scheduled', { exact: false }).or(p.getByText("That's it for now")).waitFor({ timeout: 30000 }).catch(() => {});
  const gone = (await p.getByTestId('send-countdown').count()) === 0;
  check('The card leaves the Scheduled tab by itself (no manual refresh)', gone);
  await p.screenshot({ path: 'scripts/_sending.png' });
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  if (instanceId) await db.from('gift_instances').delete().eq('id', instanceId);
  if (userId) { await db.from('lg_customer_preferences').delete().eq('customer_id', userId); await db.from('profiles').delete().eq('id', userId); await db.auth.admin.deleteUser(userId); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
