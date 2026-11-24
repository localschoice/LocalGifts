import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { updateLgCardSettings } from '../services/business.lg.service.js';

// Use the same real location + card from the earlier test.
const { data: card } = await supabaseAdmin.from('lg_cards').select('gift_id_public').eq('gift_id_public', 'tcRsew92lUfX').maybeSingle();
const { data: location } = await supabaseAdmin.from('locations').select('id, scan_token, accepts_lg_card').eq('active', true).not('scan_token', 'is', null).limit(1).single();

console.log('location before:', location.accepts_lg_card);
await updateLgCardSettings(location.id, false);

const checkRes = await fetch(`http://localhost:3001/api/lg/scan/location/${location.scan_token}/gift/${card.gift_id_public}`);
const checkBody = await checkRes.json();
console.log('\ncheck response with Accept LG Card OFF:', JSON.stringify(checkBody, null, 2));

// Restore it back to true so I don't leave the test location broken.
await updateLgCardSettings(location.id, true);
console.log('\nrestored accepts_lg_card to true');
