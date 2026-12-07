/**
 * A3: the private Business Store Page preview. Reads the saved business and first Gift for one partner and returns only what the public
 * Store Page would show (an explicit allowlist, so payout details, review notes, KVK and Admin fields can never ride along).
 *
 * Read-only by construction: no writes, and nothing here touches gift_instances, checkout, redemption or reviews.
 *
 * Reached only through two authenticated routes: the owner's own session (partner id comes from the token, never from the request)
 * and `requireAdmin`. The public /api/lg routes do not use it.
 *
 * Gift rule: once submitted, `partners.onboarding_gift_id` is the Gift under review. Before that it is unset, so the saved candidate
 * Gifts on the business's own location are shown (normally one; legacy duplicates are real saved rows, so they are not hidden).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_STATUS } from '../constants/localgifts.js';
import { getStoreFacts, getFindHereLabels } from './lg.public.service.js';
import { resolveStoreLinks } from '../lib/storeLinks.js';

const LOCATION_FIELDS = 'id, name, category, description_nl, description_en, address, images, website, social_links, coordinates, contact, opening_hours, features, suitable_for, city:cities(name), main_category:main_categories(name, name_nl, slug, is_active)';
const GIFT_FIELDS = 'id, location_id, type, status, title_nl, title_en, price_cents, value_cents, is_flexible_value, flexible_markup_cents, image_url';

function previewLocation(row) {
  return {
    id: row.id,
    name: row.name ?? null,
    category: row.category ?? null,
    description_nl: row.description_nl ?? null,
    description_en: row.description_en ?? null,
    address: row.address ?? null,
    images: Array.isArray(row.images) ? row.images.filter((src) => typeof src === 'string' && src) : [],
    website: row.website ?? null,
    coordinates: row.coordinates ?? null,
    contact: { phone: row.contact?.phone ?? null, email: row.contact?.email ?? null },
    opening_hours: row.opening_hours ?? null,
    features: row.features ?? [],
    suitable_for: row.suitable_for ?? [],
    city: row.city?.name ? { name: row.city.name } : null,
    // Store Page Social & Website Links V1.1: the same resolved links as the public page (no Google listing is linked before go-live)
    store_links: resolveStoreLinks({ website: row.website, social_links: row.social_links }),
  };
}

function previewGift(row) {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    title_nl: row.title_nl ?? null,
    title_en: row.title_en ?? null,
    price_cents: row.price_cents ?? null,
    value_cents: row.value_cents ?? null,
    is_flexible_value: !!row.is_flexible_value,
    flexible_markup_cents: row.flexible_markup_cents ?? null,
    image_url: row.image_url ?? null,
  };
}

/**
 * @param {string} partnerId
 * @returns {Promise<null | {state: 'live', public_path: string|null} | {state: 'no_saved_gift'} | {state: 'preview', onboarding_status: string, business: object, gifts: object[]}>}
 *   null when the partner does not exist.
 */
export async function getStorePreview(partnerId) {
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status, onboarding_gift_id')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partner) return null;

  const { data: locations, error: locErr } = await supabaseAdmin
    .from('locations')
    .select(LOCATION_FIELDS)
    .eq('partner_id', partnerId);
  if (locErr) throw locErr;

  // A live business has a real public page: no preview data leaves here, the caller is sent there instead.
  if (partner.onboarding_status === 'live') {
    return { state: 'live', public_path: locations?.[0] ? `/place/${locations[0].id}` : null };
  }
  if (!locations?.length) return { state: 'no_saved_gift' };

  const { data: gifts, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .select(GIFT_FIELDS)
    .in('location_id', locations.map((l) => l.id))
    .in('status', [GIFT_STATUS.DRAFT, GIFT_STATUS.PUBLISHED, GIFT_STATUS.PAUSED]);
  if (giftErr) throw giftErr;

  const saved = partner.onboarding_gift_id
    ? (gifts ?? []).filter((g) => g.id === partner.onboarding_gift_id)
    : (gifts ?? []);
  if (saved.length === 0) return { state: 'no_saved_gift' };

  const location = locations.find((l) => l.id === saved[0].location_id) ?? locations[0];
  // Store Page refinement V2: the preview shows the same three "Wat je hier kunt vinden" rows as the public page
  let findHere = [];
  try {
    const { data: fh } = await supabaseAdmin.from('locations').select('find_here_option_ids').eq('id', location.id).maybeSingle();
    findHere = await getFindHereLabels(fh?.find_here_option_ids ?? []);
  } catch { findHere = []; }
  const storeFacts = await getStoreFacts(location.id, { findHere, mainCategory: location.main_category ?? null });
  return {
    state: 'preview',
    onboarding_status: partner.onboarding_status,
    business: { ...previewLocation(location), store_facts: storeFacts },
    gifts: saved.filter((g) => g.location_id === location.id).map(previewGift),
  };
}

/** Shared by the owner and Admin routes, so both answer identically. Draft content: never cached, never indexed. */
export function sendStorePreview(res, result) {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  if (!result) return res.status(404).json({ status: 'error', error: 'not_found' });
  if (result.state === 'no_saved_gift') return res.status(409).json({ status: 'error', error: 'no_saved_gift' });
  if (result.state === 'live') return res.status(200).json({ onboarding_status: 'live', public_path: result.public_path });
  const { onboarding_status, business, gifts } = result;
  return res.status(200).json({ onboarding_status, business, gifts });
}
