/**
 * Renders the "Your purchase is confirmed" email to HTML + PNG screenshots (no email is sent).
 *   node scripts/preview-purchase-confirmed-email.mjs
 * Output: scripts/_email-purchase-confirmed-{en,nl}.{html,png}
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import { buildPurchaseConfirmedHtml } from '../lib/email.purchaseConfirmed.js';

const base = {
  buyerName: 'Talha', giftTitle: '€50 Gift Voucher', isValueGift: true, valueCents: 5000, businessName: 'Café de Boom',
  isGift: false, recipientName: null, deliveryLine: null, giftAmountCents: 5000, serviceFeeCents: 199, videoFeeCents: 0, totalCents: 5199,
  reference: 'tr_demo123', viewOrderUrl: 'http://localhost:3000/my-gifts/bought', helpUrl: 'http://localhost:3000/support',
};
const variants = {
  en: { ...base, locale: 'en' },
  nl: { ...base, locale: 'nl', isGift: true, recipientName: 'Noa', deliveryLine: 'Het is verstuurd naar <strong>Noa</strong>.' },
};
const browser = await chromium.launch();
for (const [name, data] of Object.entries(variants)) {
  const html = buildPurchaseConfirmedHtml(data);
  writeFileSync(new URL(`./_email-purchase-confirmed-${name}.html`, import.meta.url), html);
  const page = await (await browser.newContext({ viewport: { width: name === 'en' ? 620 : 390, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.screenshot({ path: new URL(`./_email-purchase-confirmed-${name}.png`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
}
await browser.close();
console.log('done');
