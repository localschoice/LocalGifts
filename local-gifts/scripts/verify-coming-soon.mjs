/**
 * Review #30 - real browser check of the LocalGifts Coming Soon page: sections present in NL and EN, Early Access
 * validation/success/duplicate handling, the recommend-a-favorite form, CTAs, and no horizontal scroll on mobile.
 * Uses throw-away rows tagged cs-verify-*; removes them via the backend DB at the end is left to the caller script.
 */
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
const RUN = Date.now();
let pass = 0, fail = 0;
const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
// The API is mocked by default (the backend on :3001 talks to the real database; this check must not write sign-ups there).
// CS_LIVE=1 runs it against a real local backend as before.
if (!process.env.CS_LIVE) {
  const seen = new Set();
  await ctx.route('**/*', (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (url.hostname !== 'localhost') return route.abort();
    if (url.port !== '3001') return route.continue();
    const headers = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return json({});
    const path = url.pathname;
    if (path === '/api/lg/early-access' && req.method() === 'POST') {
      const email = String(req.postDataJSON()?.email ?? '').toLowerCase();
      const already = seen.has(email); seen.add(email);
      return json({ status: already ? 'already_subscribed' : 'subscribed' }, already ? 200 : 201);
    }
    if (path === '/api/lg/early-access/unsubscribe') return json({ error: 'invalid_token' }, 400);
    if (path === '/api/lg/local-tips' && req.method() === 'POST') return json({ ok: true }, 201);
    if (path === '/api/business/me') return json({}, 401);
    if (path.startsWith('/api/lg/cms')) return json({});
    if (path === '/api/lg/website-phase') return json({ phase: 'COMING_SOON' });
    return json([]);
  });
}
const p = await ctx.newPage();
await p.goto(BASE + '/coming-soon', { waitUntil: 'networkidle' });
let t = await p.locator('body').innerText();
check('NL by default: hero copy', t.includes('BINNENKORT IN') && t.includes('De mooiste cadeaus vind je dichterbij dan je denkt'));
check('NL: all six sections', ['DE EERSTE COLLECTIE', 'LOKALE ONTDEKKINGEN', 'Zorgvuldig geselecteerd', 'Word één van de eerste 25', 'Er komt iets bijzonders aan. Dichterbij dan je denkt.'].every((s) => t.includes(s)));
check('no horizontal scroll on mobile', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
check('no purchase/price UI (no € prices except the founding offer)', (t.match(/€/g) || []).length === 1);

// validation
await p.click('[data-testid="early-access-form"] button[type=submit]');
check('empty email -> NL error', (await p.locator('[data-testid="early-access-error"]').innerText()).includes('Vul je e-mailadres in'));
await p.fill('[data-testid="early-access-form"] input[type=email]', 'not-an-email');
await p.click('[data-testid="early-access-form"] button[type=submit]');
check('bad email -> error', (await p.locator('[data-testid="early-access-error"]').innerText()).includes('lijkt niet te kloppen'));
await p.fill('[data-testid="early-access-form"] input[type=email]', `cs-verify-${RUN}@example.com`);
await p.click('[data-testid="early-access-form"] button[type=submit]');
check('consent required', (await p.locator('[data-testid="early-access-error"]').innerText()).includes('Vink het vakje aan'));
await p.check('[data-testid="early-access-form"] input[type=checkbox]');
await p.click('[data-testid="early-access-form"] button[type=submit]');
await p.waitForSelector('[data-testid="early-access-success"]');
check('NL success message', (await p.locator('[data-testid="early-access-success"]').innerText()).includes('Je staat op de lijst'));

// the same address again -> told it is already on the list
await p.reload({ waitUntil: 'networkidle' });
await p.fill('[data-testid="early-access-form"] input[type=email]', `cs-verify-${RUN}@example.com`);
await p.check('[data-testid="early-access-form"] input[type=checkbox]');
await p.click('[data-testid="early-access-form"] button[type=submit]');
await p.waitForSelector('[data-testid="early-access-already"]');
check('repeat sign-up: "already on the list" message', (await p.locator('[data-testid="early-access-already"]').innerText()).includes('Je staat al op de lijst'));

// recommend a favorite
await p.click('[data-testid="tip-open"]');
await p.click('[data-testid="sg-mode-manual"]'); // 30 Nov 2026 redesign: Google search first, manual entry one tap away
await p.click('[data-testid="tip-dialog"] button[type=submit]');
t = await p.locator('[data-testid="tip-dialog"]').innerText();
check('tip: name + city required', t.includes('Vul de naam van de zaak in') && t.includes('Vul de plaats in'));
const inputs = p.locator('[data-testid="tip-dialog"] input:not([tabindex="-1"])');
await inputs.nth(0).fill(`CS Verify Cafe ${RUN}`);
await inputs.nth(1).fill('Haarlem');
await p.click('[data-testid="tip-dialog"] button[type=submit]');
await p.waitForSelector('[data-testid="tip-success"]');
check('tip success', (await p.locator('[data-testid="tip-success"]').innerText()).includes('Bedankt'));
await p.click('[data-testid="tip-success"] button');

// EN
await p.locator('[data-testid="lang-toggle-en"]').first().click();
await p.waitForTimeout(900);
t = await p.locator('body').innerText();
check('EN: hero + sections', t.includes('COMING SOON TO') && t.includes('The best gifts are closer than you think') && t.includes('Be One of the First 25') && t.includes('Apply as a Business'));
await p.reload({ waitUntil: 'networkidle' });
check('EN persists + placeholder', (await p.locator('[data-testid="early-access-form"] input[type=email]').first().getAttribute('placeholder')) === 'Your email address');
check('business CTA goes to business onboarding', (await p.locator('[data-testid="business-cta"]').getAttribute('href')) === '/sign-up?type=business');
await p.locator('[data-testid="final-cta"]').click();
await p.waitForTimeout(900);
check('final CTA scrolls to the same form', await p.evaluate(() => { const r = document.getElementById('early-access').getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; }));

// unsubscribe page
await p.goto(BASE + '/early-access/unsubscribe?token=bad-token', { waitUntil: 'networkidle' });
check('unsubscribe: invalid link handled', (await p.locator('body').innerText()).includes('niet geldig') || (await p.locator('body').innerText()).includes('not valid'));
console.log(`\n${pass} passed, ${fail} failed`);
console.log('RUN', RUN);
await b.close();
