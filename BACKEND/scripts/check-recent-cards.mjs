import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const { data, error } = await supabaseAdmin
  .from('lg_cards')
  .select('id, gift_id_public, buyer_email, is_gift, value_cents, status, created_at')
  .order('created_at', { ascending: false })
  .limit(10);
if (error) throw error;
console.log(JSON.stringify(data, null, 2));
