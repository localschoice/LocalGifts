import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

// Find the real card by its public code from the user's screenshot.
const { data: card, error } = await supabaseAdmin
  .from('lg_cards')
  .select('gift_id_public, balance_cents, status')
  .eq('gift_id_public', 'tcRsew92lUfX')
  .maybeSingle();
if (error) throw error;
console.log('card:', JSON.stringify(card));

// Find any real test location with a scan_token to check against.
const { data: location } = await supabaseAdmin.from('locations').select('scan_token').eq('active', true).not('scan_token', 'is', null).limit(1).single();

const checkRes = await fetch(`http://localhost:3001/api/lg/scan/location/${location.scan_token}/gift/${card.gift_id_public}`);
const checkBody = await checkRes.json();
console.log('\ncheck response:', JSON.stringify(checkBody, null, 2));
console.log('\nHas type field:', 'type' in checkBody, '| type value:', checkBody.type, '| is_lg_card:', checkBody.is_lg_card);
