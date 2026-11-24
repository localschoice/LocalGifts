import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const { error: e1 } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').select('id').limit(1);
console.log('lg_payout_batch_card_redemptions:', e1?.message ?? 'OK');

const { data, error: e2 } = await supabaseAdmin.from('lg_cards').select('recipient_profile_id').limit(1);
console.log('lg_cards.recipient_profile_id:', e2?.message ?? 'OK', JSON.stringify(data));
