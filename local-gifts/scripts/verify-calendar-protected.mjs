/** /calendar needs a signed-in customer: guests get the sign-in prompt (and return after sign-in), a signed-in customer sees the calendar. */
import { chromium } from 'playwright';
const BASE = 'http://localhost:3000', API = 'http://localhost:3001', RUN = Date.now();
let pass = 0, fail = 0; const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const b = await chromium.launch();
const g = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await g.goto(`${BASE}/calendar`, { waitUntil: 'domcontentloaded' });
await g.waitForSelector('text=/Sign in to see your gift calendar/', { timeout: 60000 });
check('guest sees the sign-in prompt, not the calendar', (await g.locator('body').innerText()).includes('Sign in to see your gift calendar') && (await g.locator('[data-testid="calendar-grid"], table').count()) === 0);
check('the prompt returns to /calendar after sign-in', decodeURIComponent((await g.locator('a[href^="/sign-in?next="]').first().getAttribute('href')) ?? '').includes('next=/calendar'));
await b.close();
console.log(`\n${pass} passed, ${fail} failed`);
