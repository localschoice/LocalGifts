/** Sends ONE test "Your purchase is confirmed" email through the real sender. Usage: node scripts/send-test-purchase-confirmed-email.mjs you@example.com [en|nl] */
import 'dotenv/config';
const { sendLgGiftBuyerReceiptEmail } = await import('../lib/email.js');
const to = process.argv[2];
const locale = process.argv[3] || 'en';
if (!to) { console.error('Pass a recipient address'); process.exit(1); }
const r = await sendLgGiftBuyerReceiptEmail({
  to, buyerName: 'Talha', giftTitle: '€50 Gift Voucher', isGift: true, recipientName: 'Noa', deliveryMode: 'now', scheduledAt: null,
  locationName: 'Café de Boom', amountCents: 5229, valueCents: 5000, giftAmountCents: 5000, videoFeeCents: 0, isValueGift: true,
  reference: 'tr_test_demo', locale,
});
console.log('sent', r);
process.exit(0);
