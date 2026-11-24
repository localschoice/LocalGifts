// Review #4 - Live card preview. Guest buyer, real browser + real API.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
const API = process.env.API || 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 200) : ''}`); };

const gifts = await (await fetch(`${API}/api/lg/gifts?limit=5`)).json();
const gift = gifts.gifts.find((g) => !g.is_flexible_value) ?? gifts.gifts[0];
const browser = await chromium.launch();

async function open(page, locale) {
  await page.goto(`${BASE}/checkout/${gift.id}/personalise/now`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('#recipientName', { timeout: 120000 });
  await page.waitForTimeout(2000);
}

for (const [label, vp, locale] of [['DESKTOP EN', { width: 1280, height: 1000 }, 'en'], ['PHONE NL', { width: 390, height: 844 }, 'nl']]) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
  const page = await ctx.newPage();
  await open(page, locale);
  const phone = vp.width < 1024;

  // the preview surface: sidebar on desktop, sheet on phone
  if (phone) {
    const btn = page.getByRole('button', { name: locale === 'nl' ? /Bekijk de kaart/ : /Preview the card/ }).locator('visible=true').first();
    await page.fill('#recipientName', 'Lisa');
    await page.fill('#personalMessage', 'Gefeliciteerd met je nieuwe baan!');
    await btn.click();
    await page.waitForTimeout(1500);
  } else {
    await page.fill('#recipientName', 'Lisa');
    await page.fill('#personalMessage', 'Congratulations on the new job!');
    await page.waitForTimeout(1500);
  }
  const scope = phone ? page.locator('[role=dialog]:visible').first() : page.locator('section[aria-label]').first();
  const text = async () => (await scope.innerText()).replace(/\s+/g, ' ');

  let t = await text();
  check('Preview shows the recipient name', /Lisa/.test(t), t.slice(0, 120));
  check('Preview shows the message', /nieuwe baan|new job/.test(t));
  check('Preview carries the "Preview only" note', /Preview only|Alleen een voorbeeld/.test(t));
  check('Preview names the Gift and business ("Inside the card")', /Inside the card|In de kaart/.test(t));
  check('The preview card is inert (cannot unwrap)', (await scope.locator('[inert]').count()) >= 1);

  // live updates (desktop: keep typing; phone: close, edit, reopen)
  if (phone) {
    await page.getByRole('button', { name: /Back to editing|Verder bewerken/ }).click();
    await page.waitForTimeout(800);
    check('Sheet closes', (await page.locator('[role=dialog]:visible').count()) === 0);
    check('Entries are kept after closing (name + message)', (await page.inputValue('#recipientName')) === 'Lisa' && /baan/.test(await page.inputValue('#personalMessage')));
    await page.fill('#recipientName', 'Marit');
    await page.fill('#personalMessage', 'Veel liefs');
    await page.getByRole('button', { name: /Bekijk de kaart/ }).locator('visible=true').first().click();
    await page.waitForTimeout(1500);
    t = await text();
  } else {
    await page.fill('#recipientName', 'Marit');
    await page.fill('#personalMessage', 'Lots of love');
    await page.waitForTimeout(1200);
    t = await text();
  }
  check('Preview updates live to the new name', /Marit/.test(t) && !/Lisa/.test(t), t.slice(0, 100));
  check('Preview updates live to the new message', /Veel liefs|Lots of love/.test(t));

  // occasion changes the card style (art image source changes)
  const artSrc = async () => scope.locator('img[src*="revel"], img[src*="card"], img[src*="gift"]').evaluateAll((els) => els.map((e) => e.getAttribute('src') ?? e.currentSrc).filter(Boolean).join('|'));
  const before = await artSrc();
  if (phone) await page.getByRole('button', { name: /Back to editing|Verder bewerken/ }).click(); // close sheet to reach occasion tiles
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: locale === 'nl' ? /Verjaardag/ : /Birthday/ }).first().click();
  await page.waitForTimeout(800);
  if (phone) { await page.getByRole('button', { name: /Bekijk de kaart/ }).locator('visible=true').first().click(); await page.waitForTimeout(1200); }
  const afterBirthday = await artSrc();
  if (phone) await page.getByRole('button', { name: /Back to editing|Verder bewerken/ }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: locale === 'nl' ? /Beterschap/ : /Get well/ }).first().click();
  await page.waitForTimeout(800);
  if (phone) { await page.getByRole('button', { name: /Bekijk de kaart/ }).locator('visible=true').first().click(); await page.waitForTimeout(1200); }
  const afterGetWell = await artSrc();
  check('Card style follows the chosen occasion', afterBirthday !== afterGetWell || before !== afterBirthday, `${before.slice(-40)} | ${afterBirthday.slice(-40)} | ${afterGetWell.slice(-40)}`);

  // "For myself" hides the preview
  if (phone) await page.getByRole('button', { name: /Back to editing|Verder bewerken/ }).click();
  await page.waitForTimeout(500);
  // "For myself" is chosen on the Gift page and carried by the route (there is no toggle on Personalise any more).
  await page.goto(page.url().replace('/personalise/now', '/personalise/self'), { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  check('"For myself" has no card preview', (await page.locator('section[aria-label*="review"], section[aria-label*="oorbeeld"]').count()) === 0 && (await page.getByRole('button', { name: /Preview the card|Bekijk de kaart/ }).count()) === 0);

  await page.screenshot({ path: `${process.env.TEMP}/bug4-${locale}.png` });
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
