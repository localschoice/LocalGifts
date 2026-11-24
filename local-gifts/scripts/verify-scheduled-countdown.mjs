// Scheduled Given card shows a live ticking clock (to the second).
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 120) : ''}`); };
const email = `smoke.cd.${Date.now()}@example.com`;
let userId, instanceId;
const browser = await chromium.launch();
try {
  const u = await db.auth.admin.createUser({ email, password: 'Count!2345', email_confirm: true });
  userId = u.data.user.id;
  await db.from('profiles').upsert({ id: userId, name: 'Count Tester', email, locale: 'en' });
  await db.from('lg_customer_preferences').insert({ customer_id: userId, category_slugs: ['shops'] });
  const { data: gift } = await db.from('gifts').select('id, type, location_id, price_cents, locations!inner(active)').eq('status', 'published').eq('type', 'offer').eq('locations.active', true).eq('availability_state', 'live').limit(1).maybeSingle();
  const mk = (ms) => ({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: gift.location_id, type: gift.type, buyer_profile_id: userId, buyer_email: email, buyer_name: 'Count Tester',
    recipient_email: 'delivered+cd@resend.dev', recipient_name: 'Noa', is_gift: true, status: 'scheduled', delivery_mode: 'scheduled',
    scheduled_at: new Date(Date.now() + ms).toISOString(), price_paid_cents: gift.price_cents,
  });
  const ins = await db.from('gift_instances').insert([mk(3 * 3600 * 1000 + 125 * 1000), mk(30 * 3600 * 1000), mk(5 * 86400 * 1000)]).select('id');
  if (ins.error) throw ins.error;
  instanceId = ins.data.map((r) => r.id);

  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto('http://localhost:3000/sign-in', { waitUntil: 'load', timeout: 150000 });
  await p.getByLabel(/email/i).fill(email);
  await p.locator('#password').fill('Count!2345');
  await p.getByRole('button', { name: /sign in/i }).click();
  await p.waitForURL((x) => !x.pathname.includes('/sign-in'), { timeout: 60000 });
  await p.goto('http://localhost:3000/my-gifts/given/scheduled', { waitUntil: 'load', timeout: 150000 });
  await p.getByTestId('send-countdown').first().waitFor({ timeout: 90000 });
  const labels = await p.getByTestId('send-countdown').evaluateAll((els) => els.map((e) => ({ text: e.textContent.trim(), ticking: e.dataset.ticking })));
  console.log(' ', JSON.stringify(labels));
  const tick = labels.find((l) => l.ticking === 'true');
  check('Within 24h: ticking clock hh:mm:ss', !!tick && /Sends in 0[23]:\d\d:\d\d/.test(tick.text), tick?.text);
  check('Tomorrow, with time, no clock', labels.some((l) => /^Tomorrow, \d\d:\d\d$/.test(l.text) && l.ticking === 'false'));
  check('Further away: date and time, no clock', labels.some((l) => /^\d{1,2} \w{3} 2026, \d\d:\d\d$/.test(l.text) && l.ticking === 'false'));
  const info = p.getByTestId('send-countdown-info').first();
  const hasInfo = (await info.count()) > 0;
  check('An info icon explains the extra minutes (when the batch time is later than chosen)', hasInfo);
  if (hasInfo) {
    await info.click();
    const note = await p.getByTestId('send-countdown-note').first().innerText();
    check('The note says what was chosen and when it really goes out', /You chose \d\d:\d\d\..*batches every 5 minutes.*goes out at \d\d:\d\d\./.test(note), note);
    check('Tapping the info does not open the gift', /my-gifts\/given\/scheduled/.test(p.url()));
    await p.screenshot({ path: 'scripts/_countdown-info.png' });
    await info.click();
  }
  const before = tick.text;
  await p.waitForTimeout(3100);
  const after = (await p.locator('[data-ticking="true"]').first().innerText()).trim();
  check('The clock ticks every second', before !== after, before + ' -> ' + after);
  await p.screenshot({ path: 'scripts/_countdown.png' });
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  if (instanceId) await db.from('gift_instances').delete().in('id', instanceId);
  if (userId) { await db.from('lg_customer_preferences').delete().eq('customer_id', userId); await db.from('profiles').delete().eq('id', userId); await db.auth.admin.deleteUser(userId); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
