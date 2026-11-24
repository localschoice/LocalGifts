// Google sign-in for LocalGifts. Google itself cannot be driven by a script, so this checks every step around it:
// the button, the redirect hop (LG vs LC), and the return page with a real Supabase session in the URL hash.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 150) : ''}`); };
const stamp = Date.now();
const ids = [];
const browser = await chromium.launch();

async function tokensFor(email) {
  const { data, error } = await anon.auth.signInWithPassword({ email, password: 'Google!23456' });
  if (error) throw error;
  return data.session;
}
async function makeUser(tag, { withProfile }) {
  const email = `smoke.g.${tag}.${stamp}@example.com`;
  const u = await db.auth.admin.createUser({ email, password: 'Google!23456', email_confirm: true, user_metadata: { full_name: 'Gina Google' } });
  ids.push(u.data.user.id);
  if (withProfile) {
    await db.from('profiles').upsert({ id: u.data.user.id, name: 'Gina Google', email, locale: 'en', terms_accepted_at: new Date().toISOString(), terms_version: 'test' });
    await db.from('lg_customer_preferences').insert({ customer_id: u.data.user.id, category_slugs: ['shops'] });
  }
  return { id: u.data.user.id, email };
}

try {
  console.log('\n=== Buttons ===');
  const p = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage();
  await p.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 });
  check('Sign in page has "Continue with Google"', (await p.getByTestId('google-button').count()) === 1);
  await p.goto(`${BASE}/sign-up`, { waitUntil: 'load', timeout: 150000 });
  await p.getByText(/I want to|customer|Gift/i).first().waitFor({ timeout: 60000 }).catch(() => {});
  const customerChoice = p.getByRole('button', { name: /customer|give|receive|gift/i }).first();
  if (await customerChoice.count()) await customerChoice.click().catch(() => {});
  await p.getByTestId('google-button').first().waitFor({ timeout: 30000 }).catch(() => {});
  check('Sign up (customer) has "Sign up with Google"', (await p.getByTestId('google-button').count()) === 1);
  await p.screenshot({ path: 'scripts/_google-signup.png' });

  console.log('\n=== The button starts the right Google hop ===');
  const hop = await fetch(`${API}/api/auth/google?app=lg`, { redirect: 'manual' });
  check('Backend sends the browser to Supabase / Google', hop.status === 302 && /\/auth\/v1\/authorize\?provider=google/.test(hop.headers.get('location') ?? ''), hop.headers.get('location')?.slice(0, 80));
  check('...and remembers that LocalGifts started it (cookie)', /oauth_app=lg/.test(hop.headers.get('set-cookie') ?? ''));
  const hopLc = await fetch(`${API}/api/auth/google`, { redirect: 'manual' });
  check('The LC flow does not set it', !/oauth_app=lg/.test(hopLc.headers.get('set-cookie') ?? ''));

  console.log('\n=== Coming back from Google ===');
  // a brand-new Google account (no profile yet)
  const fresh = await makeUser('new', { withProfile: false });
  let s = await tokensFor(fresh.email);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('lg-google-signin', JSON.stringify({ next: null, locale: 'nl' })); } catch {} });
  const c = await ctx.newPage();
  await c.goto(`${BASE}/auth/callback#access_token=${s.access_token}&refresh_token=${s.refresh_token}&token_type=bearer`, { waitUntil: 'load', timeout: 150000 });
  await c.waitForURL(/auth\/almost-there/, { timeout: 60000 }).catch(() => {});
  check('A NEW Google account is sent to "Almost there"', /almost-there/.test(c.url()), c.url());
  const { data: prof } = await db.from('profiles').select('name, email, locale, terms_accepted_at').eq('id', fresh.id).maybeSingle();
  check('The account was created from the Google details, in the language the person was using', prof?.name === 'Gina Google' && prof?.email === fresh.email && prof?.locale === 'nl', JSON.stringify(prof));
  check('Terms are NOT recorded yet', prof?.terms_accepted_at == null);
  check('The URL no longer shows the tokens', !/access_token/.test(c.url()));

  await c.getByTestId('almost-continue').waitFor({ timeout: 30000 });
  check('Continue is disabled until the Terms are ticked', await c.getByTestId('almost-continue').isDisabled());
  await c.getByTestId('lang-en').click();
  await c.getByText(/I agree to the/).click();
  await c.screenshot({ path: 'scripts/_google-almost.png' });
  await c.getByTestId('almost-continue').click();
  await c.waitForURL(/onboarding/, { timeout: 60000 }).catch(() => {});
  check('After that it continues into the normal onboarding', /onboarding/.test(c.url()), c.url());
  const { data: prof2 } = await db.from('profiles').select('locale, terms_accepted_at, terms_version').eq('id', fresh.id).maybeSingle();
  check('Terms acceptance (with version) and the chosen language are saved', !!prof2?.terms_accepted_at && !!prof2?.terms_version && prof2.locale === 'en', JSON.stringify(prof2));

  // a returning Google user (profile + terms already there)
  const back = await makeUser('back', { withProfile: true });
  s = await tokensFor(back.email);
  const r = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage();
  await r.goto(`${BASE}/auth/callback#access_token=${s.access_token}&refresh_token=${s.refresh_token}&token_type=bearer`, { waitUntil: 'load', timeout: 150000 });
  await r.waitForURL(/discover/, { timeout: 60000 }).catch(() => {});
  check('A returning Google user goes straight in (no extra screen)', /discover/.test(r.url()), r.url());

  // Google said no / nothing came back
  const bad = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage();
  await bad.goto(`${BASE}/auth/callback`, { waitUntil: 'load', timeout: 150000 });
  await bad.getByTestId('google-failed').waitFor({ timeout: 30000 }).catch(() => {});
  check('A failed return shows a clear message with a way back', (await bad.getByTestId('google-failed').count()) === 1 && (await bad.getByRole('link', { name: /back to sign in/i }).count()) === 1);
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  for (const id of ids) {
    await db.from('lg_customer_preferences').delete().eq('customer_id', id);
    await db.from('lg_customer_favorite_signals').delete().eq('customer_id', id);
    await db.from('activities').delete().eq('customer_id', id);
    await db.from('profiles').delete().eq('id', id);
    await db.auth.admin.deleteUser(id);
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
