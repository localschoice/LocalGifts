/**
 * services/business.gallery.service.js
 *
 * A4 gallery management. `locations.images` remains the ordered list every reader already uses (images[0] = main photo), so deleting or
 * reordering needs no second write and the hero always falls back to the next photo. `locations.image_meta` adds category and description
 * per URL. Callers have already confirmed the location belongs to the partner; every URL is checked against this location here.
 *
 * Once the business is LIVE the gallery is reviewed (REVIEWED_LOCATION_FIELDS). A merchant then works on a copy: the proposed list when one is
 * waiting, else the live one. Every edit stages the whole result, so the public Store Page keeps the approved photos and order until Admin
 * accepts, and the screen still saves as you go. Undoing every edit withdraws the request.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getActiveChangeRequest, stageOrMergeProfileChange } from './locationProfileChange.service.js';

const MAX_CATEGORY_LENGTH = 60;
const MAX_ALT_LENGTH = 200;

function fail(code, message, status) {
  const e = new Error(message);
  e.code = code;
  e.status = status;
  return e;
}

export const toGalleryPhotos = (images, meta) => (Array.isArray(images) ? images : []).map((url) => ({
  url,
  category: meta?.[url]?.category ?? '',
  alt: meta?.[url]?.alt ?? '',
}));

async function read(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('images, image_meta, partner_id, partner:partners(onboarding_status)')
    .eq('id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw fail('not_found', 'Location not found', 404);

  const live = { images: Array.isArray(data.images) ? data.images : [], image_meta: data.image_meta ?? {} };
  const reviewed = !!data.partner_id && data.partner?.onboarding_status === 'live';
  const proposed = reviewed ? (await getActiveChangeRequest(locationId))?.proposed_fields : null;
  return {
    locationId,
    partnerId: data.partner_id,
    reviewed,
    live,
    images: proposed?.images ?? live.images,
    meta: proposed?.image_meta ?? live.image_meta,
    pendingReview: !!proposed && ('images' in proposed || 'image_meta' in proposed),
  };
}

async function write(state, images, meta) {
  if (state.reviewed) {
    await stageOrMergeProfileChange(state.locationId, state.partnerId, { images, image_meta: meta }, state.live, { allowRevert: true });
    return toGalleryPhotos(images, meta);
  }
  const { data, error } = await supabaseAdmin
    .from('locations')
    .update({ images, image_meta: meta })
    .eq('id', state.locationId)
    .select('images, image_meta')
    .single();
  if (error) throw error;
  return toGalleryPhotos(data.images, data.image_meta);
}

const cleanCategory = (value) => String(value ?? '').trim().slice(0, MAX_CATEGORY_LENGTH);
const cleanAlt = (value) => String(value ?? '').trim().slice(0, MAX_ALT_LENGTH);

export async function getGallery(locationId) {
  const { images, meta } = await read(locationId);
  return toGalleryPhotos(images, meta);
}

/** The merchant screen: `pending` marks a photo customers do not see yet. */
export async function getGalleryForBusiness(locationId) {
  const { images, meta, live, pendingReview } = await read(locationId);
  return {
    photos: toGalleryPhotos(images, meta).map((photo) => ({ ...photo, pending: pendingReview && !live.images.includes(photo.url) })),
    pending_review: pendingReview,
  };
}

/** A file on the live page stays in storage until Admin accepts its removal, whatever the merchant's copy says. */
export async function isOnLivePage(locationId, url) {
  const { live } = await read(locationId);
  return live.images.includes(url);
}

export async function addPhoto(locationId, url, { category, alt } = {}) {
  const state = await read(locationId);
  return write(state, [...state.images, url], { ...state.meta, [url]: { category: cleanCategory(category), alt: cleanAlt(alt) } });
}

export async function updatePhoto(locationId, url, { category, alt }) {
  const state = await read(locationId);
  if (!state.images.includes(url)) throw fail('not_found', 'Image not found on this location', 404);
  const current = state.meta[url] ?? {};
  return write(state, state.images, {
    ...state.meta,
    [url]: {
      category: category === undefined ? (current.category ?? '') : cleanCategory(category),
      alt: alt === undefined ? (current.alt ?? '') : cleanAlt(alt),
    },
  });
}

/** `urls` must be exactly this location's photos in the new order: nothing added, nothing missing. */
export async function reorderPhotos(locationId, urls) {
  const state = await read(locationId);
  const same = Array.isArray(urls) && urls.length === state.images.length && new Set(urls).size === urls.length && urls.every((u) => state.images.includes(u));
  if (!same) throw fail('order_mismatch', 'The list of photos has changed. Reload and try again.', 409);
  return write(state, urls, state.meta);
}

/** Swaps a photo in place, keeping its position, category and description. @returns the old URL's photos list */
export async function replacePhoto(locationId, oldUrl, newUrl) {
  const state = await read(locationId);
  if (!state.images.includes(oldUrl)) throw fail('not_found', 'Image not found on this location', 404);
  const { [oldUrl]: oldMeta, ...rest } = state.meta;
  return write(state, state.images.map((u) => (u === oldUrl ? newUrl : u)), { ...rest, [newUrl]: oldMeta ?? { category: '', alt: '' } });
}

export async function removePhoto(locationId, url) {
  const state = await read(locationId);
  if (!state.images.includes(url)) throw fail('not_found', 'Image not found on this location', 404);
  const { [url]: _removed, ...rest } = state.meta;
  return write(state, state.images.filter((u) => u !== url), rest);
}
