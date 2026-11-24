/**
 * scripts/verify-gift-card-reveal.mjs - LocalGifts 1.0 section 11 (Reveal) for a gift bought with a Gift Card, in a real browser against
 * the real dev servers and database. Uses the most recent real purchase that carries a card (written by BACKEND/scripts/smoke-test-gift-card.js).
 *
 *   landing  the CLOSED card (front cover with the buyer's title), "A gift from <sender>", "Open your card"; no gift details yet
 *   opened   the card OPEN: greeting + message + sender on the left, the ACTUAL gift on the right, "View your gift"
 *   then     "View your gift" continues into the existing gift screen; a reload resumes there (no card again)
 *   older    a gift bought WITHOUT a card still opens through the previous unwrap experience
 *
 * Usage: node scripts/verify-gift-card-reveal.mjs 3000      Optional: GIFTCARD_SHOTS_DIR=<dir> saves screenshots.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const PORT = process.argv[2] || '3000';
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.GIFTCARD_SHOTS_DIR;
const env = Object.fromEntries(readFileSync(new URL('../../BACKEND/.env', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const shot = async (page, name, opts = {}) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts }); } };

const { data: withCard } = await sb.from('gift_instances').select('secure_token, card_title, personal_message, sender_name, recipient_name').not('card_template_id', 'is', null).eq('status', 'delivered').order('created_at', { ascending: false }).limit(1).single();
const { data: noCard } = await sb.from('gift_instances').select('secure_token').is('card_template_id', null).eq('is_gift', true).eq('status', 'delivered').order('created_at', { ascending: false }).limit(1).maybeSingle();

async function fresh(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('lg-intro-seen', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
  return { ctx, page };
}

const browser = await chromium.launch();
try {
  console.log('\n== A gift bought with a card ==');
  let { ctx, page } = await fresh(browser);
  const apiCalls = [];
  page.on('request', (r) => { if (r.url().includes('/api/lg/reveal/') && !r.url().includes('/teaser')) apiCalls.push(r.url()); });
  await page.goto(`${BASE}/gifts/reveal/${withCard.secure_token}`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="card-landing"]').waitFor({ timeout: 30000 });
  const front = page.locator('[data-testid="card-landing-front"]');
  check('the closed card shows the buyer\'s title', (await front.innerText()).includes(withCard.card_title), await front.innerText());
  check('"A gift from <sender>" is shown', (await page.locator('[data-testid="card-landing-from"]').innerText()).toLowerCase().includes(withCard.sender_name.toLowerCase()), await page.locator('[data-testid="card-landing-from"]').innerText());
  check('the gift is still hidden: the full reveal was not requested yet', apiCalls.length === 0, apiCalls.join(','));
  check('"Open your card" is offered (and nothing about the gift is on screen)', (await page.locator('[data-testid="card-open"]').count()) === 1 && !/Chef|Dinner|Diner/.test(await page.locator('body').innerText()));
  await shot(page, 'reveal-landing');

  await page.locator('[data-testid="card-open"]').click();
  await page.locator('[data-testid="card-opened"]').waitFor({ timeout: 30000 });
  const inside = page.locator('[data-testid="giftcard-inside"]');
  const txt = await inside.innerText();
  check('opened: greeting with the recipient\'s name', txt.includes(`Dear ${withCard.recipient_name}`) || txt.includes(`Lieve ${withCard.recipient_name}`), txt.slice(0, 80));
  check('opened: the personal message and the sender', txt.includes(withCard.personal_message) && txt.includes(withCard.sender_name));
  check('opened: the ACTUAL gift on the right (title + business)', (await page.locator('[data-testid="giftcard-gift-title"]').innerText()).length > 0 && (await page.locator('[data-testid="giftcard-gift-business"]').innerText()).length > 0);
  check('opened: "View your gift" button', /View your gift|Bekijk je cadeau/.test(await page.locator('[data-testid="giftcard-view-gift"]').innerText()));
  await shot(page, 'reveal-opened', { fullPage: true });

  await page.locator('[data-testid="giftcard-view-gift"]').click();
  await page.waitForTimeout(1500);
  check('"View your gift" continues into the existing gift screen', (await page.locator('[data-testid="card-opened"]').count()) === 0 && (await page.locator('[data-testid="card-landing"]').count()) === 0);
  await shot(page, 'reveal-gift-screen');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  check('a reload resumes on the gift screen (the card is not shown again)', (await page.locator('[data-testid="card-landing"]').count()) === 0 && (await page.locator('[data-testid="card-opened"]').count()) === 0);
  await ctx.close();

  if (noCard) {
    console.log('\n== A gift bought without a card keeps the previous experience ==');
    ({ ctx, page } = await fresh(browser));
    await page.goto(`${BASE}/gifts/reveal/${noCard.secure_token}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    check('no card landing for an older gift', (await page.locator('[data-testid="card-landing"]').count()) === 0);
    check('the previous unwrap screen is shown', (await page.locator('body').innerText()).length > 50);
    await ctx.close();
  }
} catch (e) {
  fail++;
  console.log('  ERROR', e.message.slice(0, 600));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
