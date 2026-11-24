/** Sends test "{Name} sent you a Gift" emails through the real sender, using real gifts for the details.
 *  Usage: node scripts/send-test-gift-received-email.mjs you@example.com */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
const { sendLgGiftReceivedEmail } = await import('../lib/email.js');
const to = process.argv[2];
if (!to) { console.error('Pass a recipient address'); process.exit(1); }
for (const [type, locale, occasion] of [['offer', 'en', 'Birthday'], ['value', 'nl', null]]) {
  const { data } = await supabaseAdmin.from('gift_instances').select('secure_token').eq('type', type).eq('is_gift', true).not('location_id', 'is', null).limit(1).maybeSingle();
  const r = await sendLgGiftReceivedEmail({ to, recipientName: 'Talha', senderName: 'Alex', giftTitle: 'Gift', secureToken: data.secure_token, occasion, locale });
  console.log(type, locale, 'sent', r.messageId);
}
process.exit(0);
