import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const BASE = 'https://local-gifts.vercel.app';
const ids = [];
const b = await chromium.launch();
try {
  for (const withProfile of [false, true]) {
    const email = `smoke.prod.${withProfile ? 'back' : 'new'}.${Date.now()}@example.com`;
    const u = await db.auth.admin.createUser({ email, password: 'Prod!234567', email_confirm: true, user_metadata: { full_name: 'Prod Test' } });
    ids.push(u.data.user.id);
    if (withProfile) await db.from('profiles').upsert({ id: u.data.user.id, name: 'Prod Test', email, locale: 'en', terms_accepted_at: new Date().toISOString(), terms_version: 'test' });
    const { data } = await anon.auth.signInWithPassword({ email, password: 'Prod!234567' });
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    const log = [];
    p.on('framenavigated', (f) => { if (f === p.mainFrame()) log.push(f.url().replace(/#.*/, '#…')); });
    p.on('response', (r) => { if (r.url().includes('/api/auth/google')) log.push(`API ${r.request().method()} ${r.url().replace(/https:\/\//, '')} -> ${r.status()}`); });
    p.on('requestfailed', (r) => log.push(`FAILED ${r.url().slice(0, 90)} ${r.failure()?.errorText}`));
    p.on('console', (m) => { if (m.type() === 'error') log.push('console error: ' + m.text().slice(0, 140)); });
    await p.goto(`${BASE}/auth/callback#access_token=${data.session.access_token}&refresh_token=${data.session.refresh_token}&token_type=bearer`, { waitUntil: 'load', timeout: 90000 });
    await p.waitForTimeout(9000);
    console.log(`\n== ${withProfile ? 'returning' : 'new'} Google user on PRODUCTION ==\nfinal: ${p.url().replace(/#.*/, '#…')}\n` + log.join('\n'));
    console.log('page says:', (await p.locator('body').innerText()).split('\n').filter(Boolean).slice(0, 4).join(' | '));
  }
} finally {
  for (const id of ids) { await db.from('lg_customer_preferences').delete().eq('customer_id', id); await db.from('activities').delete().eq('customer_id', id); await db.from('profiles').delete().eq('id', id); await db.auth.admin.deleteUser(id); }
  await b.close();
}
