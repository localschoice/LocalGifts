import 'dotenv/config';
import { writeFileSync } from 'node:fs';
const { buildPurchaseConfirmedHtml } = await import('/d/paper-to-pixel/locals-choice-latest-1/locals-choice-mvp-main/BACKEND/lib/email.purchaseConfirmed.js').catch(async () => await import('D:/paper-to-pixel/locals-choice-latest-1/locals-choice-mvp-main/BACKEND/lib/email.purchaseConfirmed.js'));
const base = { buyerName: 'Talha', giftTitle: '€50 Gift Voucher', isValueGift: true, valueCents: 5000, businessName: 'Café de Boom', isGift: false, recipientName: null, deliveryLine: null, giftAmountCents: 5000, serviceFeeCents: 229, videoFeeCents: 0, totalCents: 5229, reference: 'tr_demo123', viewOrderUrl: 'http://localhost:3000/my-gifts/bought', helpUrl: 'http://localhost:3000/support' };
writeFileSync('D:/paper-to-pixel/locals-choice-latest-1/locals-choice-mvp-main/local-gifts/scripts/_email-en.html', buildPurchaseConfirmedHtml({ ...base, locale: 'en' }));
writeFileSync('D:/paper-to-pixel/locals-choice-latest-1/locals-choice-mvp-main/local-gifts/scripts/_email-nl.html', buildPurchaseConfirmedHtml({ ...base, locale: 'nl', isGift: true, recipientName: 'Noa', deliveryLine: 'Het is verstuurd naar <strong>Noa</strong>.' }));
