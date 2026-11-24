import 'dotenv/config';
import { insertLgCardInstance } from '../services/lg.card.service.js';

const card = await insertLgCardInstance({
  intent: {
    id: null, buyer_email: 'delivered+revealtest@resend.dev', buyer_name: '[SMOKE TEST] Reveal Buyer',
    buyer_profile_id: null, is_gift: true, recipient_name: '[SMOKE TEST] Reveal Recipient',
    recipient_email: 'delivered+revealtest-recipient@resend.dev', personal_message: 'Enjoy your card, have a wonderful time!',
    delivery_mode: 'now', scheduled_at: null, amount_cents: 2500,
  },
  denomination: { value_cents: 2500 },
  paymentRowId: null,
});
console.log(JSON.stringify(card, null, 2));
console.log('\nReveal URL:', `http://localhost:3000/cards/reveal/${card.secure_token}`);
