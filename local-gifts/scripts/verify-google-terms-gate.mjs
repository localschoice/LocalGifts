// A Google account that has not accepted the Terms is held on "Almost there"; other accounts are not affected.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 140) : ''}`); };
const ids = [];
const b = await chromium.launch();
async function signIn(email) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3000/sign-in', { waitUntil: 'load', timeout: 150000 });
  await p.getByLabel(/email/i).fill(email);
  await p.locator('#password').fill('Gate!234567');
  await p.getByRole('button', { name: /^sign in$/i }).click();
  await p.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 60000 });
  return p;
}
try {
  const mk = async (tag, google) => {
    const email = `smoke.gate.${tag}.${Date.now()}@example.com`;
    const u = await db.auth.admin.createUser({ email, password: 'Gate!234567', email_confirm: true, ...(google ? { app_metadata: { provider: 'google', providers: ['google'] } } : {}) });
    ids.push(u.data.user.id);
    await db.from('profiles').upsert({ id: u.data.user.id, name: 'Gate Test', email, locale: 'en' }); // no terms_accepted_at
    await db.from('lg_customer_preferences').insert({ customer_id: u.data.user.id, category_slugs: ['shops'] });
    return { id: u.data.user.id, email };
  };

  const g = await mk('google', true);
  const p = await signIn(g.email);
  await p.goto('http://localhost:3000/discover', { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/almost-there/, { timeout: 60000 }).catch(() => {});
  check('Google account without Terms is sent to "Almost there" from any page', /almost-there/.test(p.url()), p.url());
  await p.goto('http://localhost:3000/my-gifts', { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/almost-there/, { timeout: 60000 }).catch(() => {});
  check('...also from My Gifts (a new tab / reload cannot skip it)', /almost-there/.test(p.url()), p.url());
  await p.goto('http://localhost:3000/profile/terms', { waitUntil: 'load', timeout: 150000 });
  await p.waitForTimeout(3000);
  check('The Terms page itself stays readable', /profile\/terms/.test(p.url()), p.url());

  await p.goto('http://localhost:3000/auth/almost-there', { waitUntil: 'load', timeout: 150000 });
  await p.getByText(/I agree to the/).click();
  await p.getByTestId('almost-continue').click();
  await p.waitForURL((u) => !/almost-there/.test(u.pathname), { timeout: 60000 }).catch(() => {});
  check('After accepting, the account can continue', !/almost-there/.test(p.url()), p.url());
  await p.goto('http://localhost:3000/discover', { waitUntil: 'load', timeout: 150000 });
  await p.waitForTimeout(4000);
  check('...and is no longer held back', /discover/.test(p.url()), p.url());
  const { data: prof } = await db.from('profiles').select('terms_accepted_at, terms_version').eq('id', g.id).maybeSingle();
  check('The acceptance is recorded', !!prof?.terms_accepted_at && !!prof?.terms_version);
  await p.goto('http://localhost:3000/auth/almost-there', { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/discover/, { timeout: 30000 }).catch(() => {});
  check('Opening "Almost there" again after accepting just goes on', /discover/.test(p.url()), p.url());

  const e = await mk('email', false);
  const q = await signIn(e.email);
  await q.goto('http://localhost:3000/discover', { waitUntil: 'load', timeout: 150000 });
  await q.waitForTimeout(5000);
  check('An email-and-password account without recorded Terms is NOT held back', /discover/.test(q.url()), q.url());
} catch (err) { fail++; console.log('ERROR', err.message); } finally {
  for (const id of ids) { await db.from('lg_customer_preferences').delete().eq('customer_id', id); await db.from('activities').delete().eq('customer_id', id); await db.from('profiles').delete().eq('id', id); await db.auth.admin.deleteUser(id); }
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
