import supabaseAdmin from '../config/supabaseAdmin.js';
import { getLocationBySlug } from './locations.service.js';
import { isLocationOpenNow } from './fulfilment.service.js';
import { expandExceptionsByDate } from '../lib/openingHours.js';

export const getFeaturedLocationId = async () => {
  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'featured_location_id')
    .single();

  if (error) throw error;
  const v = data?.value;
  return (v && v !== 'null') ? v : null;
};

export const getFeaturedLocation = async () => {
  const locationId = await getFeaturedLocationId();
  if (!locationId) return null;

  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('*, deals(*), location_special_dates(id, date, end_date, closed, open_time, close_time, periods, note)')
    .eq('id', locationId)
    .eq('active', true)
    .eq('deals.active', true)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  // Same "only today/future" shaping as locations.service.js's attachLabels
  // — mapLocation (shared with the main /api/locations endpoints) expects
  // `special_dates`, not the raw joined column name.
  const today = new Date().toISOString().slice(0, 10);
  const special_dates = expandExceptionsByDate(data.location_special_dates, today);
  return {
    ...data,
    special_dates,
    location_special_dates: undefined,
    // Same computed "open right now" field as locations.service.js's attachLabels —
    // honors a same-day special_dates closure/adjusted-hours override, not just the
    // recurring opening_hours schedule.
    is_open_now: isLocationOpenNow({ ...data, special_dates }),
  };
};
