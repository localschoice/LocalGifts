// A blocked (banned) account must get a clear reason on the sign-in page and on the reset-password page.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 160) : ''}`); };
const stamp = Date.now();
const email = `smoke.ban.${stamp}@example.com`;
const goodEmail = `smoke.ok.${stamp}@example.com`;
const ids = [];
const browser = await chromium.launch();
try {
  for (const e of [email, goodEmail]) {
    const u = await db.auth.admin.createUser({ email: e, password: 'Banned!2345', email_confirm: true });
    ids.push(u.data.user.id);
    await db.from('profiles').upsert({ id: u.data.user.id, name: 'Ban Test', email: e, locale: 'en' });
    await db.from('lg_customer_preferences').insert({ customer_id: u.data.user.id, category_slugs: ['shops'] });
  }
  await db.auth.admin.updateUserById(ids[0], { ban_duration: '876000h' });

  const signIn = async (e, pw) => {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.goto('http://localhost:3000/sign-in', { waitUntil: 'load', timeout: 150000 });
    await p.getByLabel(/email/i).fill(e);
    await p.locator('#password').fill(pw);
    await p.getByRole('button', { name: /sign in/i }).click();
    await p.waitForTimeout(4000);
    return p;
  };

  console.log('\n=== Sign-in page ===');
  let p = await signIn(email, 'Banned!2345');
  let msg = await p.locator('[role="alert"]').first().innerText().catch(() => '');
  check('Blocked account: clear "disabled" message with the support address', /disabled/i.test(msg) && /support@localgifts\.nl/.test(msg), msg);
  check('...and it is NOT the misleading "incorrect password"', !/incorrect email or password/i.test(msg));
  await p.screenshot({ path: 'scripts/_banned-signin.png' });
  p = await signIn(goodEmail, 'WrongPass!999');
  msg = await p.locator('[role="alert"]').first().innerText().catch(() => '');
  check('A normal wrong password still says "incorrect email or password"', /incorrect email or password/i.test(msg), msg);

  console.log('\n=== Reset-password page ===');
  const gen = await db.auth.admin.generateLink({ type: 'recovery', email });
  const hash = gen.data.properties.hashed_token;
  const r = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await r.goto(`http://localhost:3000/reset-password?token_hash=${hash}&type=recovery`, { waitUntil: 'load', timeout: 150000 });
  await r.locator('#password').fill('NewPassword!234');
  await r.locator('#confirmPassword').fill('NewPassword!234');
  await r.getByRole('button', { name: /reset password/i }).click();
  await r.getByTestId('reset-disabled').waitFor({ timeout: 20000 }).catch(() => {});
  const txt = await r.getByTestId('reset-disabled').innerText().catch(() => '');
  check('Reset form says the account is disabled (not a generic error)', /disabled/i.test(txt) && /support@localgifts\.nl/.test(txt), txt);
  await r.screenshot({ path: 'scripts/_banned-reset.png' });

  console.log('\n=== A working account still resets fine ===');
  const gen2 = await db.auth.admin.generateLink({ type: 'recovery', email: goodEmail });
  const r2 = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await r2.goto(`http://localhost:3000/reset-password?token_hash=${gen2.data.properties.hashed_token}&type=recovery`, { waitUntil: 'load', timeout: 150000 });
  await r2.locator('#password').fill('NewPassword!234');
  await r2.locator('#confirmPassword').fill('NewPassword!234');
  await r2.getByRole('button', { name: /reset password/i }).click();
  await r2.waitForTimeout(4000);
  const body = await r2.locator('body').innerText();
  check('Normal account: reset succeeds', !/disabled/i.test(body) && /(password.*(updated|reset|changed)|sign in)/i.test(body), body.slice(0, 120).replace(/\n/g, ' '));
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  for (const id of ids) {
    await db.from('lg_customer_preferences').delete().eq('customer_id', id);
    await db.from('profiles').delete().eq('id', id);
    await db.auth.admin.deleteUser(id);
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
