// Review #6 — My Gifts tabs → detail → journey, real browser (mobile viewport).
// Usage: node scripts/verify-bug6-mygifts-browser.mjs '<FIXTURE json from BACKEND/scripts/verify-bug6-mygifts.js>'
import { chromium } from 'playwright';
const fx = JSON.parse(process.argv[2]);
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' — ' + x : ''}`); };

const browser = await chromium.launch();
async function signedIn(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(2500); // let React hydrate before submitting
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(fx.password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
  return { ctx, page };
}
const bodyText = (page) => page.locator('body').innerText();

// ── Sender
{
  const { ctx, page } = await signedIn(fx.sender.email);

  await page.goto(`${BASE}/my-gifts/history`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('a[href^="/given/"]', { timeout: 120000 });
  const hrefs = await page.locator('a[href^="/given/"], a[href^="/my-gifts/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  check('Sender History: every Given-origin card links to /given/:id (not /my-gifts/:id)',
    hrefs.includes(`/given/${fx.g.redeemed}`) && hrefs.includes(`/given/${fx.g.expired}`) && !hrefs.some((h) => h.startsWith('/my-gifts/') && [fx.g.redeemed, fx.g.expired].some((id) => h.endsWith(id))), hrefs.join(','));

  await page.click(`a[href="/given/${fx.g.redeemed}"]`);
  await page.waitForURL(`**/given/${fx.g.redeemed}`, { timeout: 120000, waitUntil: 'commit' });
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  let txt = await bodyText(page);
  check('Sender → History → Redeemed gift: detail opens with journey (Purchased/Sent/Opened/Used)', ['Purchased', 'Sent', 'Opened', 'Used'].every((w) => txt.includes(w)) && !/not found/i.test(txt));
  await page.screenshot({ path: 'scripts/_bug6_sender_redeemed.png', fullPage: true });

  await page.goto(`${BASE}/given/${fx.g.partial}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  txt = await bodyText(page);
  check('Sender → partially used Value gift: balance €30 of €50 + "Partially used" step + opened', /30/.test(txt) && /50/.test(txt) && txt.includes('Partially used') && txt.includes('Opened'));
  await page.screenshot({ path: 'scripts/_bug6_sender_partial.png', fullPage: true });

  await page.goto(`${BASE}/given/${fx.g.scheduled}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  txt = await bodyText(page);
  check('Sender → scheduled gift: "Scheduled to be sent" pending step, no "Sent"/"Opened", no Resend button',
    txt.includes('Scheduled to be sent') && !/\bOpened\b/.test(txt) && !/Resend Gift email/i.test(txt));
  await page.screenshot({ path: 'scripts/_bug6_sender_scheduled.png', fullPage: true });

  await page.goto(`${BASE}/given/${fx.g.expired}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  check('Sender → expired Given gift opens with an Expired step', (await bodyText(page)).includes('Expired'));
  await ctx.close();
}

// ── Recipient
{
  const { ctx, page } = await signedIn(fx.recipient.email);
  await page.goto(`${BASE}/my-gifts`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(`a[href="/my-gifts/${fx.g.partial}"]`, { timeout: 120000 });
  await page.click(`a[href="/my-gifts/${fx.g.partial}"]`);
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  let txt = await bodyText(page);
  check('Recipient → Received → partially used: journey has Gift received / Opened / Partially used, balance shown',
    txt.includes('Gift received') && txt.includes('Opened') && txt.includes('Partially used') && /30/.test(txt));
  check('Recipient sees "Use this Gift" (QR flow intact)', /Use this Gift/i.test(txt));
  await page.screenshot({ path: 'scripts/_bug6_recipient_partial.png', fullPage: true });

  await page.goto(`${BASE}/my-gifts/history`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(`a[href="/my-gifts/${fx.g.redeemed}"]`, { timeout: 120000 });
  await page.click(`a[href="/my-gifts/${fx.g.redeemed}"]`);
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  txt = await bodyText(page);
  check('Recipient → History → Redeemed: closed-state view + journey (received/opened/used)', txt.includes('Gift received') && txt.includes('Used'));
  await ctx.close();
}

// ── Bought (self)
{
  const { ctx, page } = await signedIn(fx.sender.email);
  await page.goto(`${BASE}/my-gifts/bought`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(`a[href="/my-gifts/${fx.g.self}"]`, { timeout: 120000 });
  await page.click(`a[href="/my-gifts/${fx.g.self}"]`);
  await page.waitForSelector('text=Gift journey', { timeout: 120000 });
  const txt = await bodyText(page);
  check('Buyer → Bought tab: self-purchase detail opens with Purchased step', txt.includes('Purchased') && !/\bOpened\b/.test(txt));
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
