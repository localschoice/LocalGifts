import supabaseAdmin from './config/supabaseAdmin.js';

async function testUpdate() {
  const intentId = 'b8272e86-02ca-43a4-a381-4568691235ce';
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ occasion: 'birthday', recipient_name: 'test' })
    .eq('id', intentId);

  if (error) {
    console.error('ERROR:', error);
  } else {
    console.log('SUCCESS:', data);
  }
}
testUpdate();
