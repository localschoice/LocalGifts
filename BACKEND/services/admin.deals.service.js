import supabaseAdmin from '../config/supabaseAdmin.js';

export const getDealsForLocation = async (locationId) => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*')
    .eq('location_id', locationId)
    .order('position', { ascending: true });

  if (error) throw error;
  return data;
};

export const getDealByIdAndLocation = async (dealId, locationId) => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*')
    .eq('id', dealId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
};

export const createDeal = async (dealData) => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .insert(dealData)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateDeal = async (dealId, locationId, updateData) => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updateData)
    .eq('id', dealId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const toggleDealActive = async (dealId, locationId) => {
  const deal = await getDealByIdAndLocation(dealId, locationId);
  if (!deal) return null;

  const active = !deal.active;
  // Keep management_status in lockstep with `active` — Business OS's
  // Benefits page reads/writes the same rows and trusts management_status
  // as its source of truth, so an admin toggle can't leave it stale.
  const { data, error } = await supabaseAdmin
    .from('deals')
    .update({ active, management_status: active ? 'active' : 'paused' })
    .eq('id', dealId)
    .eq('location_id', locationId)
    .select('id, active, management_status')
    .single();

  if (error) throw error;
  return data;
};

export const checkPositionTaken = async (locationId, position) => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('id')
    .eq('location_id', locationId)
    .eq('position', position)
    .maybeSingle();
    
  if (error) throw error;
  return !!data;
};
