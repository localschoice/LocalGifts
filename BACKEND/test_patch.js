import supabaseAdmin from './config/supabaseAdmin.js';

async function testFullUpdate() {
  const intentId = 'b8272e86-02ca-43a4-a381-4568691235ce';
  const INTENT_FIELDS = 'id, gift_template_id, buyer_email, buyer_name, buyer_profile_id, is_gift, recipient_name, recipient_email, personal_message, occasion, delivery_mode, scheduled_at, locale, amount_cents, currency, status, payment_id, created_at, updated_at';

  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ occasion: 'birthday' })
    .eq('id', intentId)
    .select(INTENT_FIELDS);

  if (error) {
    console.error('ERROR:', error);
  } else {
    console.log('SUCCESS:', data);
  }
}
testFullUpdate();
