// #37 - an unavailable (stopped for sale) Gift is clearly marked, cannot be bought, and purchased copies stay accessible.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 150) : ''}`); };
const API = 'http://localhost:3001';
const { data: g } = await db.from('gifts').select('id, title_en, availability_state').eq('status', 'published').eq('availability_state', 'live').neq('type', 'value').limit(1).maybeSingle();
const GIFT = g.id;
const browser = await chromium.launch();
try {
  const sellable = await fetch(`${API}/api/lg/checkout/intent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gift_id: GIFT, locale: 'en' }) });
  check('Baseline: a live gift can start checkout', sellable.status === 201, sellable.status);

  await db.from('gifts').update({ availability_state: 'stopped_for_sale', availability_reason: '[TEST] 37' }).eq('id', GIFT);

  const blocked = await fetch(`${API}/api/lg/checkout/intent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gift_id: GIFT, locale: 'en' }) });
  check('Stopped gift: the server refuses to start a purchase', blocked.status === 404, blocked.status);

  const list = await (await fetch(`${API}/api/lg/gifts?limit=200`)).json();
  check('Stopped gift is not listed in Discover', !(list.gifts ?? []).some((x) => x.id === GIFT));

  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(`http://localhost:3000/gift/${GIFT}`, { waitUntil: 'load', timeout: 150000 });
  await p.getByText(/currently unavailable/i).first().waitFor({ timeout: 60000 });
  const body = await p.locator('body').innerText();
  check('Gift page clearly says it is unavailable', /currently unavailable/i.test(body));
  check('...and explains that already bought gifts still work', /already bought can still be used/i.test(body));
  const buyBtns = p.getByRole('button', { name: /for myself|give as a gift|give this gift/i });
  const n = await buyBtns.count();
  let allDisabled = true;
  for (let i = 0; i < n; i++) if (!(await buyBtns.nth(i).isDisabled())) allDisabled = false;
  check('Purchase buttons are disabled', allDisabled && n >= 0, `buttons=${n}`);
  await p.screenshot({ path: 'scripts/_unavailable-gift.png' });

  await p.goto(`http://localhost:3000/checkout/${GIFT}/personalise/now`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForTimeout(6000);
  check('Opening the checkout link directly does not let you buy', /Could not start checkout|no longer available|Back to Gift/i.test(await p.locator('body').innerText()));
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  await db.from('gifts').update({ availability_state: 'live', availability_reason: null }).eq('id', GIFT);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
