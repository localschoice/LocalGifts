import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const { data: locations, error } = await supabaseAdmin
  .from('locations')
  .select('id, name, partner_id')
  .ilike('name', '%soulfood%');
if (error) throw error;
console.log('locations:', locations);

for (const loc of locations) {
  const { data: partner } = await supabaseAdmin.from('partners').select('id, name, onboarding_status').eq('id', loc.partner_id).maybeSingle();
  console.log('partner:', partner);

  const { data: gifts } = await supabaseAdmin.from('gifts').select('id, title_nl, price_cents, value_cents, status, quantity_sold').eq('location_id', loc.id);
  console.log('gifts:', gifts);

  const giftIds = (gifts ?? []).map(g => g.id);
  const { data: instances } = await supabaseAdmin
    .from('gift_instances')
    .select('id, gift_template_id, status, price_paid_cents, created_at, redeemed_at, redeemed_amount_cents')
    .in('gift_template_id', giftIds.length ? giftIds : ['00000000-0000-0000-0000-000000000000'])
    .order('created_at', { ascending: true });
  console.log('gift_instances:', instances);
}
