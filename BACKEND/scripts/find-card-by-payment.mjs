import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const paymentRowId = process.argv[2];
const { data: payment, error: payErr } = await supabaseAdmin
  .from('payments')
  .select('id, status, product, lg_card_id, customer_email, mollie_payment_id')
  .eq('id', paymentRowId)
  .maybeSingle();
if (payErr) throw payErr;
console.log('payment row:', JSON.stringify(payment, null, 2));

if (payment?.lg_card_id) {
  const { data: card, error: cardErr } = await supabaseAdmin
    .from('lg_cards')
    .select('id, secure_token, gift_id_public, is_gift, recipient_email, value_cents, balance_cents, status')
    .eq('id', payment.lg_card_id)
    .maybeSingle();
  if (cardErr) throw cardErr;
  console.log('card row:', JSON.stringify(card, null, 2));
  console.log('\nCorrected reveal URL:', `http://localhost:3000/cards/reveal/${card.secure_token}`);
}
