import 'dotenv/config';
import supabaseAdmin from './config/supabaseAdmin.js';
const { data: instances } = await supabaseAdmin
  .from('gift_instances')
  .select('id, recipient_email, location_id, created_at')
  .order('created_at', { ascending: false })
  .limit(3);
for (const inst of instances) {
  const { data: loc } = await supabaseAdmin.from('locations').select('id, name, partner_id').eq('id', inst.location_id).single();
  const { data: partner } = await supabaseAdmin.from('partners').select('email, name').eq('id', loc.partner_id).single();
  console.log({ instance: inst.id, recipient_email: inst.recipient_email, location: loc.name, partner_email: partner.email, partner_name: partner.name });
}
