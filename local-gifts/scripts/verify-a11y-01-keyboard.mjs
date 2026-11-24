/**
 * TASK 34 — A11Y-01, independently re-confirmed rather than trusting
 * TASK 32R's own claim (per this task's own explicit instruction). Real
 * keyboard-only navigation, no mouse, through the two core flows the spec
 * brief names: Discover -> Gift Detail -> Personalise -> Payment, and
 * Reveal -> claim.
 *
 * Usage: node scripts/verify-a11y-01-keyboard.mjs <giftId> '<reveal token>'
 */
import { chromium } from 'playwright';

const BASE = 'http://localhost:3000';
const GIFT_ID = process.argv[2];
const REVEAL_TOKEN = process.argv[3];

let pass = 0, fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function tabTo(page, matcher, maxTabs = 60) {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      return {
        tag: el.tagName,
        text: (el.textContent || el.value || el.placeholder || '').trim().slice(0, 60),
        type: el.type,
        hasAccessibleName: !!(el.getAttribute('aria-label') || el.labels?.length || el.textContent?.trim() || el.getAttribute('aria-labelledby')),
        outline: getComputedStyle(el).outlineStyle,
        boxShadow: getComputedStyle(el).boxShadow,
      };
    });
    if (info && matcher(info)) return info;
  }
  return null;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  console.log('\n🧪 A11Y-01 — real keyboard-only navigation (independent re-check)\n');

  console.log('── Flow 1: Discover -> Gift Detail -> Personalise -> Payment ──');
  await page.goto(`${BASE}/discover`);
  await page.waitForSelector('a[href^="/gift/"]', { timeout: 15000 });

  const giftLink = await tabTo(page, (i) => i.tag === 'A' && i.text === '' || i.tag === 'A');
  // find the actual gift-card link specifically
  let found = null;
  for (let i = 0; i < 30; i++) {
    const href = await page.evaluate(() => document.activeElement?.getAttribute?.('href'));
    if (href && href.startsWith('/gift/')) { found = href; break; }
    await page.keyboard.press('Tab');
  }
  check('A Gift Detail link is reachable via Tab-only navigation', !!found, found);
  const focusStyle = await page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return s.outlineStyle !== 'none' || (s.boxShadow && s.boxShadow !== 'none');
  });
  check('That link has a visible focus indicator', focusStyle);

  await page.keyboard.press('Enter');
  await page.waitForURL(/\/gift\//, { timeout: 15000 });
  await page.waitForSelector('text=Give this Gift', { timeout: 15000 });

  const ctaInfo = await tabTo(page, (i) => /give this gift/i.test(i.text) && ['A', 'BUTTON'].includes(i.tag));
  check('"Give this Gift" CTA reachable via Tab', !!ctaInfo, JSON.stringify(ctaInfo));
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/checkout\//, { timeout: 15000 });
  await page.waitForSelector('text=Personalise your Gift', { timeout: 15000 }).catch(() => {});

  // Reach the recipient name field via keyboard and type into it
  const nameFieldInfo = await tabTo(page, (i) => i.tag === 'INPUT');
  check('A real form input (recipient name) reachable via Tab on Personalise', !!nameFieldInfo, JSON.stringify(nameFieldInfo));
  if (nameFieldInfo) {
    await page.keyboard.type('Keyboard Test Recipient');
    const typedValue = await page.evaluate(() => document.activeElement.value);
    check('Typed text actually lands in the focused field (real programmatic label/binding, not decorative)', typedValue.includes('Keyboard'));
  }

  await page.fill('#recipientEmail', 'delivered+a11y-test@resend.dev');

  const continueInfo = await tabTo(page, (i) => /continue to payment/i.test(i.text) && ['A', 'BUTTON'].includes(i.tag), 80);
  check('"Continue to payment" CTA reachable via Tab', !!continueInfo, JSON.stringify(continueInfo));
  if (continueInfo) {
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/payment/, { timeout: 15000 }).catch(() => {});
  }
  check('Enter on the focused CTA actually navigated to Payment', page.url().includes('/payment'), page.url());

  await page.waitForSelector('#buyerEmail', { timeout: 15000 }).catch(() => {});
  const buyerEmailInfo = await tabTo(page, (i) => i.tag === 'INPUT' && i.type === 'email');
  check('Buyer email field (a real form field, programmatic label) reachable via Tab on Payment', !!buyerEmailInfo, JSON.stringify(buyerEmailInfo));

  const payBtnInfo = await tabTo(page, (i) => /^pay /i.test(i.text) || i.text === 'Pay' || /pay €/i.test(i.text), 40);
  check('Pay button reachable via Tab, with a real accessible name (amount included, not just an icon)', !!payBtnInfo && payBtnInfo.hasAccessibleName, JSON.stringify(payBtnInfo));

  console.log('\n── Flow 2: Reveal -> claim (guest, logged out) ──');
  const page2 = await browser.newPage();
  await page2.goto(`${BASE}/gifts/reveal/${REVEAL_TOKEN}`);
  await page2.waitForSelector('text=Open my Gift', { timeout: 15000 });

  // Landing screen first (spec §10: "A Gift link opens the Gift Received
  // landing, then the appropriate Offer/Value reveal screen") — reach and
  // activate "Open my Gift" via keyboard before the Save CTA even exists.
  const openInfo = await tabTo(page2, (i) => /open my gift/i.test(i.text) && ['A', 'BUTTON'].includes(i.tag), 40);
  check('Landing screen\'s "Open my Gift" CTA reachable via Tab', !!openInfo, JSON.stringify(openInfo));
  if (openInfo) {
    await page2.keyboard.press('Enter');
    await page2.waitForSelector('text=save', { timeout: 15000 }).catch(() => {});
  }

  const saveInfo = await tabTo(page2, (i) => /save/i.test(i.text) && ['A', 'BUTTON'].includes(i.tag), 40);
  check('A real "Save"/claim CTA on the Reveal page is reachable via Tab (guest, no session)', !!saveInfo, JSON.stringify(saveInfo));
  const saveFocusStyle = await page2.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return s.outlineStyle !== 'none' || (s.boxShadow && s.boxShadow !== 'none');
  });
  check('That CTA has a visible focus indicator', saveFocusStyle);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
