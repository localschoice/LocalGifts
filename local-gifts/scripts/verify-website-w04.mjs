// W04 public website + PRE_LAUNCH/LIVE launch switch.
//
// Runs against a production build on :3100 (`npx next start -p 3100`). The backend is replaced by a stub on :3001 started here, which
// is what NEXT_PUBLIC_API_URL points at locally, and every request to any other host is aborted: nothing reaches the live system.
// The phase is read on the server with a 30s cache, so the script waits for that cache after flipping the stub.
//
// Run: SHOTS=/some/dir node scripts/verify-website-w04.mjs
// The Coming Soon checks expect the full page: start the build with COMING_SOON_FULL=1 (the one-screen page is the default since 12 Dec).
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/w04-shots';
mkdirSync(SHOTS, { recursive: true });

let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

// ---- stub backend ---------------------------------------------------------------------------------------------------
const stub = { phase: 'PRE_LAUNCH', failForms: false, phaseRequests: 0, posts: [], account: 'business' };
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
    const path = req.url.split('?')[0];
    if (path === '/api/lg/website-phase') { stub.phaseRequests += 1; return send(200, { phase: stub.phase }); }
    if (path === '/api/business/me') {
      return stub.account === 'business' ? send(200, { role: 'owner', permissions: [], partnerId: 'p1', onboarding_status: 'live' }) : send(403, { error: 'forbidden' });
    }
    if (req.method === 'POST') {
      stub.posts.push({ path, body: raw ? JSON.parse(raw) : null });
      if (stub.failForms) return send(500, { status: 'error' });
      if (path === '/api/lg/early-access') return send(201, { status: 'success', email_sent: true });
      return send(200, { status: 'success' });
    }
    if (path.startsWith('/api/lg/cms')) return send(200, {});
    return send(200, []);
  });
});
await new Promise((r) => api.listen(3001, r));

const setPhase = async (phase) => {
  stub.phase = phase;
  await new Promise((r) => setTimeout(r, 31000)); // the server's cache window
  await fetch(`${APP}/about`); // a request past the window starts the background refresh
  await fetch(`${APP}/coming-soon`, { redirect: 'manual' }); // (20 Nov 2026) also through the page checked next, so its cached phase refreshes too
  await new Promise((r) => setTimeout(r, 1500));
};

// ---- browser --------------------------------------------------------------------------------------------------------
const browser = await chromium.launch();
const offsite = new Set();
async function open(locale, width, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
  await ctx.route('**/*', (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname === 'localhost') return route.continue();
    offsite.add(hostname);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.locale = locale;
  page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const go = async (page, url) => {
  await page.goto(`${APP}${url}`, { waitUntil: 'load' });
  // The stored language is applied after hydration (SiteHeader then sets <html lang>). Checking right after `load` sometimes read the
  // Dutch first render on an English run, so wait for the language first; pages without the header just fall through after 5s.
  if (page.locale) await page.waitForFunction((l) => document.documentElement.lang === l, page.locale, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
};
async function shoot(page, name) {
  // the scroll-in reveals only play in view, so walk the page before the full-page shot
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 400) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(60); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const bodyText = (page) => page.locator('body').innerText();

const VIEWS = [['nl', 390], ['en', 390], ['nl', 1280], ['en', 1280]];
const PAGES = [
  ['/', 'home', 'business-landing', { nl: 'Jouw zaak', en: 'Your business' }],
  ['/about', 'about', 'about-page', { nl: 'Over LocalGifts', en: 'About LocalGifts' }],
  ['/how-it-works', 'how', 'how-page', { nl: 'Van eerste Gift tot uitbetaling', en: 'From first Gift to payout' }],
  ['/contact', 'contact', 'contact-page', { nl: 'We helpen je graag', en: 'We’re happy to help' }],
  ['/coming-soon', 'coming-soon', 'coming-soon-page', { nl: 'Haarlem', en: 'The best gifts are closer than you think' }],
];

// ---- PRE_LAUNCH: every page in NL/EN, mobile/desktop -----------------------------------------------------------------
console.log('\n# PRE_LAUNCH pages');
for (const [locale, width] of VIEWS) {
  const page = await open(locale, width);
  for (const [url, name, testId, expected] of PAGES) {
    const tag = `${url} ${locale} ${width}`;
    await go(page, url);
    ok(await page.locator(`[data-testid=${testId}]`).count() === 1, `${tag}: renders`);
    const text = await bodyText(page);
    ok(text.toLowerCase().includes(expected[locale].toLowerCase()), `${tag}: shows "${expected[locale]}"`);
    ok(!/\[(Phone number|Telefoonnummer|Street address|Straat|Postcode)/i.test(text), `${tag}: no unresolved contact token`);
    ok(!/website\.(home|about|how_it_works|contact|coming_soon|navigation|demo)\.\d+|shared\.provider_fees/.test(text), `${tag}: no raw copy key`);
    ok(await noOverflow(page), `${tag}: no horizontal scroll`);
    await shoot(page, `pre-${name}-${locale}-${width}`);
  }
  ok(page.errors.length === 0, `${locale} ${width}: no page errors ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Website corrections 01-03 (client, 06 Nov 2026): the provider-fee sentence is gone from the Business Page (benefits, EUR 99 panel,
// FAQ) and from the Coming Soon entrepreneur section; the Coming Soon Gift Collection shows four cards again. About and How It Works
// were not part of the correction and still carry the note.
console.log('\n# Website corrections 01-03 (NL + EN)');
for (const locale of ['nl', 'en']) {
  const note = locale === 'nl' ? 'Betaalproviderkosten staan los van dit abonnement.' : 'Payment provider fees are separate from this subscription.';
  const page = await open(locale, 390);
  for (const url of ['/', '/coming-soon']) {
    await go(page, url);
    const text = await page.locator('body').innerText();
    ok(!text.includes(note), `${locale} ${url}: no provider-fee sentence`);
  }
  await go(page, '/');
  await page.locator('[data-testid=biz-faq-item]').nth(1).locator('summary').click();
  ok(!(await page.locator('[data-testid=biz-faq-item]').nth(1).innerText()).includes(note), `${locale}: commission FAQ answer has no provider-fee sentence`);
  const home = await page.locator('body').innerText();
  // Client 29 Dec 2026: no platform pricing on the public business pages; campaigns and collaborations lead instead.
  ok(!/0%/.test(home) && !/99/.test(home), `${locale}: no 0% commission claim and no EUR 99 price on the Business Page`);
  ok(await page.locator('[data-testid=biz-price-card], [data-testid=biz-subscription], #pricing').count() === 0, `${locale}: price card and subscription section are gone`);
  ok(await page.locator('[data-testid=biz-campaign-card]').count() === 1 && await page.locator('#campaigns [data-testid=biz-campaigns]').count() === 1, `${locale}: campaign card and campaigns section shown`);
  ok(/campagnes|campaigns/i.test(home) && /samenwerking|collaboration/i.test(home), `${locale}: campaigns and collaborations named on the Business Page`);
  // Q-53 (11 Nov): the sentence is gone from About and How it works too (businesses pay no provider fees).
  for (const url of ['/about', '/how-it-works']) {
    await go(page, url);
    ok(!(await page.locator('body').innerText()).includes(note), `${locale} ${url}: no provider-fee sentence`);
  }
  const PRICE = /€ ?(99|198)|\b99\b|jaartarief|annual (rate|fee)|abonnement|subscription|excl\. (btw|VAT)|0% ?(verkoop)?commissi|0% (sales )?commission|betaalt pas|pay after approval|only pay after|Gratis aanmelden|Free registration|transactiekosten|transaction fees/i;
  for (const url of ['/', '/business', '/about', '/how-it-works', '/coming-soon']) {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await go(page, url);
      const all = await page.evaluate(() => document.body.textContent);
      const hit = all.match(PRICE);
      ok(!hit, `${locale} ${url} ${width}: no platform pricing (${hit?.[0] ?? 'none'})`);
      ok(await noOverflow(page), `${locale} ${url} ${width}: no horizontal scroll`);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/');
  await page.locator('[data-testid=site-menu-open]').click();
  await page.locator('[data-testid=site-menu]').waitFor();
  ok(!PRICE.test(await page.locator('[data-testid=site-menu]').evaluate((el) => el.textContent)), `${locale}: site menu has no platform pricing`);
  await page.keyboard.press('Escape');
  await go(page, '/coming-soon');
  const places = await page.locator('[data-testid=cs-cards] [data-testid=cs-card-location]').allInnerTexts();
  ok(places.length === 4, `${locale}: Coming Soon shows four Gift Collection cards (${places.length})`);
  ok(['HEEMSTEDE', 'ZANDVOORT', 'HAARLEM', 'BLOEMENDAAL AAN ZEE'].every((p, i) => (places[i] ?? '').toUpperCase() === p), `${locale}: card places in the original order (${places.join(', ')})`);
  const imgs = await page.locator('[data-testid=cs-cards] img').evaluateAll((els) => els.map((e) => e.getAttribute('src') || ''));
  ok(['card-dinner', 'card-moment', 'card-local', 'card-together'].every((n, i) => (imgs[i] ?? '').includes(n)), `${locale}: card images are the original sources`);
  await page.context().close();
}

console.log('\n# PRE_LAUNCH navigation');
{
  const page = await open('en', 390);
  await go(page, '/');
  await page.locator('[data-testid=site-menu-open]').click();
  const menu = page.locator('[data-testid=site-menu]');
  await menu.waitFor();
  ok(await page.locator('[data-testid=nav-coming-soon-badge]').count() === 1, 'menu shows the Coming soon badge');
  ok(await menu.locator('a[href="/coming-soon"]').count() === 1, 'menu links Coming Soon');
  ok(await menu.locator('a[href="/suggest-a-local-favourite"]').count() === 1, 'menu links Suggest a local favourite');
  await page.screenshot({ path: `${SHOTS}/pre-menu-en-390.png` });
  await menu.locator('[data-testid=lang-toggle-nl]').click();
  await page.waitForTimeout(300);
  ok((await menu.innerText()).includes('Hoe werkt het'), 'language switch inside the menu changes it to Dutch');
  await page.screenshot({ path: `${SHOTS}/pre-menu-nl-390.png` });
  await page.keyboard.press('Escape');
  ok(await menu.count() === 0, 'Escape closes the menu');
  ok(await page.locator('[data-testid=site-menu-open]').evaluate((el) => el === document.activeElement), 'focus returns to the menu button');
  await page.locator('[data-testid=site-menu-open]').click();
  await page.locator('[data-testid=site-menu] a[href="/about"]').click();
  await page.waitForURL('**/about');
  ok(await page.locator('[data-testid=about-page]').count() === 1, 'menu link navigates to About');
  ok((await bodyText(page)).toLowerCase().includes('over localgifts'), 'the chosen language carries to the next page');
  ok(await page.locator('[data-testid=site-sticky-signup]').isVisible(), 'sign-up button stays available on a subpage');
  await page.context().close();

  const home = await open('en', 390);
  await go(home, '/');
  ok(await home.locator('[data-testid=biz-cta-hero]').getAttribute('href') === '/sign-up?type=business', 'hero CTA goes to business sign-up');
  ok(await home.locator('[data-testid=biz-gifts-link]').getAttribute('href') === '/coming-soon', '"/" links Coming Soon');
  await home.locator('[data-testid=biz-kind-offer]').click();
  ok((await home.locator('[data-testid=biz-phone]').innerText()).includes('Lunch for 2'), 'Offer tab switches the example phone'); // 30 Nov 2026: Lunchplek demo
  await home.locator('[data-testid=biz-kind-value]').click();
  ok((await home.locator('[data-testid=biz-phone]').innerText()).includes('€50'), 'Value tab switches the example phone');
  ok(await home.locator('[data-testid=biz-faq-item]').count() === 5, 'five FAQ items (price and cancellation questions removed, 29 Dec 2026)');
  await home.context().close();

  const business = await open('nl', 390);
  await go(business, '/business');
  ok(await business.locator('[data-testid=business-landing]').count() === 1, '/business shows the Sales Page in PRE_LAUNCH');
  ok(await noOverflow(business), '/business: no horizontal scroll');
  await business.context().close();
}

console.log('\n# Contact form');
{
  const page = await open('en', 390);
  await go(page, '/contact');
  // 17 Nov 2026: the client confirmed the contact details, so they now show (phone, address, email).
  const details = await page.locator('[data-testid=contact-details]').innerText().catch(() => '');
  ok(details.includes('085 333 21 15') && details.includes('Herengracht 449A') && details.includes('info@localgifts.nl'), 'confirmed contact details are shown');
  await page.locator('[data-testid=contact-submit]').click();
  ok((await page.locator('[data-testid=contact-form] [role=alert]').allInnerTexts()).filter((s) => s === 'Please complete this field.').length === 3, 'required-field messages');
  await page.locator('[data-testid=contact-name]').fill('Test Person');
  await page.locator('[data-testid=contact-email]').fill('not-an-email');
  await page.locator('[data-testid=contact-business]').fill('De Hoek');
  await page.locator('[data-testid=contact-question]').fill('Hoe werkt het?');
  await page.locator('[data-testid=contact-submit]').click();
  ok((await bodyText(page)).includes('Please enter a valid email address.'), 'invalid email message');
  ok(stub.posts.length === 0, 'invalid input is not sent');

  await page.locator('[data-testid=contact-email]').fill('test@test.local');
  stub.failForms = true;
  await page.locator('[data-testid=contact-submit]').click();
  await page.locator('[data-testid=contact-error]').waitFor();
  ok((await page.locator('[data-testid=contact-error]').innerText()).includes('Your message could not be sent. Please try again.'), 'failure message');
  ok(await page.locator('[data-testid=contact-question]').inputValue() === 'Hoe werkt het?' && await page.locator('[data-testid=contact-name]').inputValue() === 'Test Person', 'typed input survives a failure');
  await shoot(page, 'contact-failure-en-390');

  stub.failForms = false;
  await page.locator('[data-testid=contact-submit]').click();
  await page.locator('[data-testid=contact-success]').waitFor();
  const sent = stub.posts.at(-1);
  ok(sent.path === '/api/contact' && sent.body.business_name === 'De Hoek' && sent.body.website === '', 'retry posts name/email/business/question with an empty honeypot');
  ok((await page.locator('[data-testid=contact-success]').innerText()).includes('Thanks for your message.'), 'success message');
  await page.context().close();
}

console.log('\n# Coming Soon form');
{
  const page = await open('en', 390);
  await go(page, '/coming-soon');
  const form = page.locator('[data-testid=early-access-form]');
  await form.locator('input[type=email]').fill('nope');
  await form.locator('button[type=submit]').click();
  ok((await page.locator('[data-testid=early-access-error]').innerText()).includes('Please enter a valid email address.'), 'invalid email message');
  await form.locator('input[type=email]').fill('test@test.local');
  await form.locator('button[type=submit]').click();
  ok((await page.locator('[data-testid=early-access-error]').innerText()).includes('Please confirm'), 'consent message');
  await page.locator('[data-testid=early-access-consent]').check();
  stub.failForms = true;
  await form.locator('button[type=submit]').click();
  await page.getByText('Your message could not be sent. Please try again.').waitFor();
  ok(await form.locator('input[type=email]').inputValue() === 'test@test.local' && await page.locator('[data-testid=early-access-consent]').isChecked(), 'typed input survives a failure');
  stub.failForms = false;
  await form.locator('button[type=submit]').click();
  await page.locator('[data-testid=early-access-success]').waitFor();
  ok((await page.locator('[data-testid=early-access-success]').innerText()).includes('You’re on the list.'), 'success message');
  ok(stub.posts.at(-1).path === '/api/lg/early-access' && stub.posts.at(-1).body.consent === true, 'posts to the existing early-access endpoint');

  await page.locator('[data-testid=tip-open]').click();
  ok(await page.locator('[data-testid=tip-dialog]').isVisible(), 'Suggest a local favourite opens the existing form');
  await page.context().close();
}

console.log('\n# Suggest a local favourite (own address)');
for (const [locale, width] of VIEWS) {
  const page = await open(locale, width);
  await go(page, '/suggest-a-local-favourite');
  const dialog = page.locator('[data-testid=tip-dialog]');
  await dialog.waitFor();
  const tag = `${locale} ${width}`;
  ok((await dialog.innerText()).includes(locale === 'nl' ? 'Tip een lokale favoriet' : 'Suggest a Local Favourite'), `${tag}: title from the copy`);
  await page.screenshot({ path: `${SHOTS}/suggest-${locale}-${width}.png` });
  if (locale === 'en' && width === 390) {
    await dialog.getByTestId('sg-mode-manual').click(); // 30 Nov 2026 redesign: Google search first, manual entry one tap away
    await dialog.locator('button[type=submit]').click();
    ok((await dialog.getByRole('alert').count()) === 2, `${tag}: required-field messages`);
    await dialog.locator('input').nth(0).fill('Bakkerij De Hoek');
    await dialog.locator('input').nth(1).fill('Haarlem');
    stub.failForms = true;
    await dialog.locator('button[type=submit]').click();
    await dialog.getByRole('alert').waitFor();
    ok(await dialog.locator('input').nth(0).inputValue() === 'Bakkerij De Hoek', `${tag}: typed input survives a failure`);
    stub.failForms = false;
    await dialog.locator('button[type=submit]').click();
    await page.locator('[data-testid=tip-success]').waitFor();
    ok(stub.posts.at(-1).path === '/api/lg/local-tips' && stub.posts.at(-1).body.website === '', `${tag}: posts to the existing tip endpoint`);
  }
  await page.context().close();
}

console.log('\n# Signed-in visitors at "/" in PRE_LAUNCH (a fake local session; the token endpoint is never reached)');
{
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'owner@test.local', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.sig`, refresh_token: 'stub', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  for (const [account, expected] of [['business', /^\/business/], ['customer', /^\/discover/]]) {
    stub.account = account;
    const page = await open('en', 390);
    await page.context().addInitScript((value) => localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', value), JSON.stringify(session));
    await page.goto(`${APP}/`, { waitUntil: 'load' });
    await page.waitForURL((url) => expected.test(url.pathname), { timeout: 15000 });
    ok(expected.test(new URL(page.url()).pathname), `signed-in ${account} at "/" goes to ${new URL(page.url()).pathname}`);
    await page.context().close();
  }
  stub.account = 'business';
}

console.log('\n# Default and fallback');
{
  const res = await fetch(`${APP}/coming-soon`, { redirect: 'manual' });
  ok(res.status === 200, `PRE_LAUNCH: /coming-soon answers ${res.status}`);
  const sales = await (await fetch(`${APP}/business`)).text();
  ok(sales.length > 0, '/business answers');
  const head = await fetch(`${APP}/business`);
  ok(!head.headers.get('x-robots-tag'), '/business is indexable (no X-Robots-Tag)');
  const inner = await fetch(`${APP}/business/onboarding/review`, { redirect: 'manual' });
  ok(inner.status === 200, `/business/onboarding/review still resolves (${inner.status})`);
  ok(inner.headers.get('x-robots-tag') === 'noindex, nofollow', '/business/* keeps its noindex header');
}

// ---- LIVE ------------------------------------------------------------------------------------------------------------
console.log('\n# Switching to LIVE');
await setPhase('LIVE');
{
  const res = await fetch(`${APP}/coming-soon`, { redirect: 'manual' });
  ok([307, 308].includes(res.status) && new URL(res.headers.get('location'), APP).pathname === '/', `LIVE: /coming-soon redirects to / (${res.status} ${res.headers.get('location')})`);

  for (const [locale, width] of VIEWS) {
    const tag = `LIVE ${locale} ${width}`;
    const page = await open(locale, width);
    await page.goto(`${APP}/`, { waitUntil: 'load' });
    await page.waitForURL('**/home', { timeout: 15000 });
    ok(new URL(page.url()).pathname === '/home', `${tag}: "/" lands on the consumer Home`);
    ok(await page.locator('[data-testid=business-landing]').count() === 0, `${tag}: Sales Page is not on the consumer home`);
    await page.waitForTimeout(800);
    await shoot(page, `live-home-${locale}-${width}`);

    await page.goto(`${APP}/coming-soon`, { waitUntil: 'load' });
    await page.waitForURL('**/home', { timeout: 15000 });
    ok(new URL(page.url()).pathname === '/home', `${tag}: /coming-soon ends on the consumer Home`);

    await go(page, '/business');
    ok(await page.locator('[data-testid=business-landing]').count() === 1, `${tag}: Sales Page retained at /business`);
    ok(await page.locator('[data-testid=biz-gifts-link]').getAttribute('href') === '/discover', `${tag}: gift link goes to Discover`);
    const giftsLink = await page.locator('[data-testid=biz-gifts-link]').innerText();
    ok(giftsLink.includes(locale === 'nl' ? 'Cadeaus ontdekken' : 'Discover gifts'), `${tag}: gift link no longer says "what's coming"`);
    await shoot(page, `live-business-${locale}-${width}`);

    await page.locator('[data-testid=site-menu-open]').click();
    const menu = page.locator('[data-testid=site-menu]');
    await menu.waitFor();
    ok(await page.locator('[data-testid=nav-coming-soon-badge]').count() === 0, `${tag}: no Coming soon badge in the menu`);
    ok(await menu.locator('a[href="/coming-soon"]').count() === 0, `${tag}: Coming Soon is not linked in the menu`);
    ok(await menu.locator('a[href="/discover"]').count() === 1, `${tag}: menu goes to Discover`);
    await page.screenshot({ path: `${SHOTS}/live-menu-${locale}-${width}.png` });
    await page.keyboard.press('Escape');

    for (const [url, testId] of [['/about', 'about-page'], ['/how-it-works', 'how-page'], ['/contact', 'contact-page']]) {
      await go(page, url);
      ok(await page.locator(`[data-testid=${testId}]`).count() === 1, `${tag}: ${url} still works`);
      ok(await page.locator('a[href="/coming-soon"]').count() === 0, `${tag}: ${url} does not link Coming Soon`);
    }
    await go(page, '/suggest-a-local-favourite');
    ok(await page.locator('[data-testid=tip-dialog]').count() === 1, `${tag}: Suggest a local favourite still works`);
    await page.context().close();
  }
}

console.log('\n# Home review items (28 Oct), rendered on the consumer Home');
for (const [locale, width] of VIEWS) {
  const page = await open(locale, width);
  await page.goto(`${APP}/home`, { waitUntil: 'load' });
  await page.locator('[data-testid=home-how]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  const tag = `${locale} ${width}`;
  const steps = await page.locator('[data-testid=home-how-step]').allInnerTexts();
  const why = await page.locator('[data-testid=home-why-card]').allInnerTexts();
  // 30 Nov 2026 (Homepage 6 blocks V3): the How steps carry the client's "01 / Ontdek" labels again (checked in verify-home-30nov);
  // the 28 Oct "no numbers" rule still holds for the Why cards.
  ok(steps.length === 3 && why.length === 3 && !why.some((s) => /(^|\n)\s*0?[123]\b/.test(s)), `${tag}: no 01/02/03 numbers on the Why cards`);
  for (const id of ['home-assistant', 'home-business']) {
    const card = page.locator(`[data-testid=${id}]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await card.screenshot({ path: `${SHOTS}/banner-${id}-${locale}-${width}.png` });
  }
  await page.context().close();
}

console.log('\n# Switching back to PRE_LAUNCH');
await setPhase('PRE_LAUNCH');
{
  const page = await open('en', 390);
  await go(page, '/');
  ok(await page.locator('[data-testid=business-landing]').count() === 1, '"/" is the Sales Page again');
  await go(page, '/coming-soon');
  ok(await page.locator('[data-testid=coming-soon-page]').count() === 1, '/coming-soon is public again');
  await page.context().close();
}

console.log(`\nOff-site requests blocked during this run: ${[...offsite].join(', ') || 'none'}`);
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
api.close();
process.exit(fail ? 1 : 0);
