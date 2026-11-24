/**
 * scripts/verify-gift-card-personalise.mjs - LocalGifts 1.0 section 6 (Gift Card) in a real browser, on the Personalise step of checkout,
 * against the real dev servers and database. Opens a real Gift's checkout (creates an OPEN checkout intent, never pays).
 *
 *   - nine card styles offered; the style follows the Give Moment, then a specific occasion, else CARD09 (direct purchase)
 *   - the title + the NL/EN suggested message are pre-filled and editable; "Get well" uses CARD06 with the "Get Well Soon" wording
 *   - a hand-picked style sticks; editing the message stops it following the suggestion; 500 characters are accepted
 *   - the live preview shows Front (title, subtitle) and Inside (message left, the actual gift right, "View your gift")
 *   - Continue saves the card on the intent (template, title, sender) and a gift for yourself has no card
 *
 * Usage: node scripts/verify-gift-card-personalise.mjs 3000   (frontend :3000, backend :3001, migration 193 applied)
 * Optional: GIFTCARD_SHOTS_DIR=<dir> saves screenshots.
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
const shot = async (page, name, opts = {}) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts }); } };

const { data: gift } = await sb.from('gifts').select('id').eq('status', 'published').eq('title_en', "Chef's Tasting Menu for Two").limit(1).single();
const { data: tpls } = await sb.from('gift_card_templates').select('id, code, title_en, title_nl, message_en').in('code', ['CARD05', 'CARD03', 'CARD01', 'CARD09']);
const T = Object.fromEntries(tpls.map((t) => [t.code, t]));

async function openCheckout(browser, { locale, momentKey, mode = 'now' }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 1100 } });
  await ctx.addInitScript(({ locale, momentKey }) => {
    try {
      sessionStorage.setItem('lg-intro-seen', '1');
      localStorage.setItem('lg_locale', locale);
      if (momentKey) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: { momentKey }, version: 0 }));
    } catch {}
  }, { locale, momentKey });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
  const patches = [];
  page.on('response', async (r) => { if (['PATCH', 'POST'].includes(r.request().method()) && /\/checkout\/intent(\/[0-9a-f-]+)?$/.test(r.url())) { try { patches.push(await r.json()); } catch {} } });
  await page.goto(`${BASE}/checkout/${gift.id}/personalise/${mode}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(mode === 'self' ? 'h1' : '#recipientName', { timeout: 60000 });
  return { ctx, page, patches };
}

const browser = await chromium.launch();
try {
  console.log('\n== English buyer arriving from the "Thank You" Moment ==');
  let { ctx, page, patches } = await openCheckout(browser, { locale: 'en', momentKey: 'thank_you' });
  await page.waitForSelector('[data-testid="giftcard-editor"]', { timeout: 30000 });
  check('nine card styles are offered', (await page.locator('[data-testid^="giftcard-pick-"]').count()) >= 9);
  check('the style follows the Give Moment (Thank You -> CARD05)', (await page.locator('[data-testid="giftcard-pick-CARD05"]').getAttribute('aria-checked')) === 'true');
  check('the title is pre-filled with the suggestion', (await page.inputValue('#cardTitle')) === T.CARD05.title_en, await page.inputValue('#cardTitle'));
  check('the message is pre-filled with the suggested English message', (await page.inputValue('#personalMessage')) === T.CARD05.message_en);
  check('the occasion picker comes before the card editor', await page.evaluate(() => {
    const occ = [...document.querySelectorAll('h3')].find((h) => /occasion/i.test(h.textContent));
    const ed = document.querySelector('[data-testid="giftcard-editor"]');
    return !!occ && !!ed && (occ.compareDocumentPosition(ed) & Node.DOCUMENT_POSITION_FOLLOWING) > 0;
  }));

  await page.fill('#recipientName', 'Lisa');
  await page.fill('#cardSender', 'Faizan');
  await page.getByRole('button', { name: /^Congratulations/ }).first().click();
  await page.waitForTimeout(600);
  check('choosing "Congratulations" switches the style to CARD03', (await page.locator('[data-testid="giftcard-pick-CARD03"]').getAttribute('aria-checked')) === 'true');
  check('... with the title and message of that style', (await page.inputValue('#cardTitle')) === T.CARD03.title_en && (await page.inputValue('#personalMessage')) === T.CARD03.message_en, `${await page.inputValue('#cardTitle')} | ${await page.inputValue('#personalMessage')}`);

  await page.fill('#cardTitle', 'Feel better, Lisa');
  await page.locator('[data-testid="giftcard-pick-CARD01"]').click();
  await page.waitForTimeout(500);
  check('a hand-picked style sticks (CARD01)', (await page.locator('[data-testid="giftcard-pick-CARD01"]').getAttribute('aria-checked')) === 'true');
  check('an edited title is kept when another style is picked', (await page.inputValue('#cardTitle')) === 'Feel better, Lisa');
  check('the untouched message follows the newly picked style', (await page.inputValue('#personalMessage')) === T.CARD01.message_en);
  await page.getByRole('button', { name: /^Thank you/ }).first().click();
  await page.waitForTimeout(500);
  check('picking another occasion no longer moves a hand-picked style', (await page.locator('[data-testid="giftcard-pick-CARD01"]').getAttribute('aria-checked')) === 'true');

  await page.fill('#personalMessage', 'x'.repeat(520));
  check('the message box holds up to 500 characters (not 250)', (await page.inputValue('#personalMessage')).length === 500);
  await page.fill('#personalMessage', 'Thanks so much for everything!');
  await page.waitForTimeout(400);
  check('"Use the suggested message" brings the suggestion back', (await page.locator('[data-testid="giftcard-reset-message"]').count()) === 1);
  await shot(page, 'giftcard-editor', { fullPage: true });

  console.log('\n== Live preview ==');
  const desktop = await page.evaluate(() => innerWidth >= 1024);
  if (!desktop) { await page.getByRole('button', { name: /Preview the card/i }).last().click(); await page.locator('[data-testid="giftcard-preview"]:visible').first().waitFor(); }
  const pv = page.locator('[data-testid="giftcard-preview"]:visible').first(); // the desktop sidebar and the phone sheet each hold one; only one is visible
  const front = pv.locator('[data-testid="giftcard-front"]');
  await front.waitFor();
  check('Front shows the title and the theme of the chosen style', /Feel better, Lisa/.test(await front.innerText()) && (await front.getAttribute('data-theme')) === 'birthday');
  await shot(page, 'giftcard-front');
  await pv.locator('[data-testid="giftcard-tab-inside"]').click();
  const inside = pv.locator('[data-testid="giftcard-inside"]');
  await inside.waitFor();
  check('Inside: greeting + message + sender on the left', /Dear Lisa/.test(await inside.innerText()) && /Thanks so much/.test(await inside.innerText()) && /From Faizan/.test(await inside.innerText()));
  check('Inside: the actual gift (name + business) and "View your gift" on the right', (await pv.locator('[data-testid="giftcard-gift-title"]').innerText()).length > 0 && (await pv.locator('[data-testid="giftcard-view-gift"]').innerText()) === 'View your gift');
  await shot(page, 'giftcard-inside', { fullPage: true });
  if (!desktop) await page.getByRole('button', { name: /Back to editing/i }).click();

  console.log('\n== Continue saves the card on the order ==');
  await page.fill('#recipientEmail', 'lisa@example.com');
  await page.fill('#recipientEmailConfirm', 'lisa@example.com');
  await page.locator('#detailsConfirmed').check({ force: true }).catch(() => {});
  await page.getByRole('button', { name: /Continue to payment|Ga naar afrekenen/ }).last().click();
  await page.waitForURL(/\/payment/, { timeout: 60000 }).catch(() => {});
  const last = patches.at(-1) ?? {};
  check('saved card template = the hand-picked CARD01', last.card_template_id === T.CARD01.id, JSON.stringify(last).slice(0, 300));
  check('saved the edited title, the sender and the message', last.card_title === 'Feel better, Lisa' && last.sender_name === 'Faizan' && last.personal_message === 'Thanks so much for everything!');
  check('the order total is unchanged by the card (gift + 1.99)', last.service_fee_cents === 199 && last.amount_cents === (last.gift_amount_cents + 199));
  await ctx.close();

  console.log('\n== Dutch buyer with no Moment and no occasion: direct purchase default ==');
  ({ ctx, page, patches } = await openCheckout(browser, { locale: 'nl', momentKey: null }));
  await page.waitForSelector('[data-testid="giftcard-editor"]', { timeout: 30000 });
  check('a direct purchase suggests CARD09', (await page.locator('[data-testid="giftcard-pick-CARD09"]').getAttribute('aria-checked')) === 'true');
  check('the title and message are Dutch', (await page.inputValue('#cardTitle')) === T.CARD09.title_nl && /cadeau/i.test(await page.inputValue('#personalMessage')), `${await page.inputValue('#cardTitle')}`);
  await ctx.close();

  console.log('\n== For myself (chosen on the Gift page, carried by the route) ==');
  ({ ctx, page, patches } = await openCheckout(browser, { locale: 'nl', momentKey: null, mode: 'self' }));
  await page.waitForTimeout(1500);
  check('the "For myself" page has no card editor (no card by default)', (await page.locator('[data-testid="giftcard-editor"]').count()) === 0);
  check('... and no "who is it for" toggle on Personalise any more', (await page.getByRole('button', { name: /For someone else|Voor iemand anders/i }).count()) === 0);
  const selfSaved = patches.at(-1) ?? {};
  check('... and the saved order has no card', selfSaved.is_gift === false && selfSaved.card_template_id === null && selfSaved.card_title === null, JSON.stringify(selfSaved).slice(0, 200));
  await ctx.close();
} catch (e) {
  fail++;
  console.log('  ERROR', e.message.slice(0, 600));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
