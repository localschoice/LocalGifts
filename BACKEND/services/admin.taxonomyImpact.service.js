/**
 * services/admin.taxonomyImpact.service.js
 *
 * Admin cleanup (client review 2023-10-26, Admin 1.0 T1 "preview and impact"): before an admin
 * edits or deactivates a category, preference or occasion, show how many Gifts / businesses use it.
 * Read-only counts, from the same references the customer app and the Gift pages use.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export const TAXONOMY_KIND = { CATEGORY: 'category', PREFERENCE: 'preference', OCCASION: 'occasion' };

const check = (res) => {
  if (res.error) throw res.error;
  return res.data ?? [];
};

function countGifts(rows) {
  return {
    gifts_total: rows.length,
    gifts_live: rows.filter((g) => g.status === 'published').length,
  };
}

export async function getTaxonomyImpact(kind, id) {
  if (kind === TAXONOMY_KIND.CATEGORY) {
    const labels = check(await supabaseAdmin.from('category_labels').select('id, is_active').eq('main_category_id', id));
    const labelIds = labels.map((l) => l.id);
    const [gifts, locations] = await Promise.all([
      labelIds.length ? supabaseAdmin.from('gifts').select('id, status').in('category_label_id', labelIds).then(check) : [],
      supabaseAdmin.from('locations').select('id').eq('main_category_id', id).then(check),
    ]);
    return {
      kind, id,
      subcategories_total: labels.length,
      subcategories_active: labels.filter((l) => l.is_active).length,
      ...countGifts(gifts),
      businesses: locations.length,
    };
  }

  if (kind === TAXONOMY_KIND.PREFERENCE) {
    const [gifts, primary, secondary] = await Promise.all([
      supabaseAdmin.from('gifts').select('id, status').eq('category_label_id', id).then(check),
      supabaseAdmin.from('locations').select('id').eq('primary_label_id', id).then(check),
      supabaseAdmin.from('location_secondary_labels').select('location_id').eq('label_id', id).then(check),
    ]);
    const businesses = new Set([...primary.map((l) => l.id), ...secondary.map((l) => l.location_id)]).size;
    return { kind, id, ...countGifts(gifts), businesses };
  }

  if (kind === TAXONOMY_KIND.OCCASION) {
    const links = check(await supabaseAdmin.from('gift_give_occasions').select('gift_id').eq('occasion_id', id));
    const giftIds = links.map((l) => l.gift_id);
    const gifts = giftIds.length ? check(await supabaseAdmin.from('gifts').select('id, status').in('id', giftIds)) : [];
    return { kind, id, ...countGifts(gifts), businesses: null };
  }

  return null;
}
