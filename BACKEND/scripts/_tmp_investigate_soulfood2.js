import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const giftId = '0e6f9daa-9f23-481a-acc0-818c3b9bde74';
const { data, error } = await supabaseAdmin
  .from('gift_instances')
  .select('*')
  .eq('gift_template_id', giftId)
  .order('created_at', { ascending: true });
console.log('error:', error);
console.log('data:', JSON.stringify(data, null, 2));
