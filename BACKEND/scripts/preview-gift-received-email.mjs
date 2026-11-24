/**
 * Renders the recipient email (G01/G04 and G02) to /tmp/*.html for a look. No database, no sending: A2 keeps the Gift out of this email,
 * so there is nothing to fetch. Usage: node scripts/preview-gift-received-email.mjs
 */
import { writeFileSync } from 'node:fs';
import { buildGiftInviteEmail } from '../lib/email.giftReceived.js';

for (const [name, phase, locale, occasion] of [['birthday-nl', 'first', 'nl', 'Birthday'], ['getwell-en', 'first', 'en', 'Get well'], ['reminder-nl', 'reminder', 'nl', 'Thank you']]) {
  const { subject, html } = buildGiftInviteEmail({ phase, occasion, locale, senderName: 'Jan', recipientName: 'Sophie', revealUrl: 'https://localgifts.nl/gifts/reveal/preview', helpUrl: 'https://localgifts.nl/support' });
  writeFileSync(`/tmp/gift-received-${name}.html`, html);
  console.log(`${name}: ${subject}`);
}
