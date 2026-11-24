import supabaseAdmin from '../config/supabaseAdmin.js';

export const getAllFeaturedDeals = async () => {
  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return data;
};

export const getActiveFeaturedDeals = async () => {
  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .select('*')
    .eq('active', true)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return data;
};

export const getFeaturedDealById = async (id) => {
  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data;
};

export const createFeaturedDeal = async (dealData) => {
  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .insert(dealData)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateFeaturedDeal = async (id, updateData) => {
  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteFeaturedDeal = async (id) => {
  const { error } = await supabaseAdmin
    .from('featured_deals')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

export const toggleFeaturedDeal = async (id) => {
  const deal = await getFeaturedDealById(id);
  if (!deal) return null;

  const { data, error } = await supabaseAdmin
    .from('featured_deals')
    .update({ active: !deal.active })
    .eq('id', id)
    .select('id, active')
    .single();

  if (error) throw error;
  return data;
};
