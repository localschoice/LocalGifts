import supabaseAdmin from './config/supabaseAdmin.js';

async function test() {
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('occasion')
    .limit(1);

  if (error) {
    console.error('ERROR:', error);
  } else {
    console.log('SUCCESS, occasion exists!', data);
  }
}
test();
