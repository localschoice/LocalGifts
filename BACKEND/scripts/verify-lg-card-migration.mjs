import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const checks = [];

const { data: denoms, error: denomErr } = await supabaseAdmin.from('lg_card_denominations').select('*').order('value_cents');
checks.push(['lg_card_denominations', denomErr?.message ?? JSON.stringify(denoms)]);

const { error: cardsErr } = await supabaseAdmin.from('lg_cards').select('id').limit(1);
checks.push(['lg_cards', cardsErr?.message ?? 'OK (table exists)']);

const { error: redErr } = await supabaseAdmin.from('lg_card_redemptions').select('id').limit(1);
checks.push(['lg_card_redemptions', redErr?.message ?? 'OK (table exists)']);

const { data: loc, error: locErr } = await supabaseAdmin.from('locations').select('accepts_lg_card').limit(1);
checks.push(['locations.accepts_lg_card', locErr?.message ?? JSON.stringify(loc)]);

const { data: intentCols, error: intentErr } = await supabaseAdmin.from('lg_checkout_intents').select('lg_card_value_cents').limit(1);
checks.push(['lg_checkout_intents.lg_card_value_cents', intentErr?.message ?? JSON.stringify(intentCols)]);

for (const [name, result] of checks) {
  console.log(`\n=== ${name} ===`);
  console.log(result);
}
