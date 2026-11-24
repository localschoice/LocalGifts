/**
 * services/lg.menuPhotos.service.js
 *
 * A4 Photo Menu. Reuses the location/ownership model and the upload route shape; new files live in the private `location-menu-photos`
 * bucket and are only ever handed out as time-limited signed links. Rows with `legacy_url` are the photos Admin uploaded before A4
 * (`locations.menu.images`, public bucket): kept working, and removing one also removes it from that list. No review gate: Photo Menu
 * publishes as soon as it is saved, for a LIVE business only (see lg.menu.service.js).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { uploadMenuPhoto, deleteMenuPhoto, signMenuPhotos, deleteLocationMenuFile } from '../lib/storage.js';

const FIELDS = 'id, location_id, category, storage_path, legacy_url, mime_type, size_bytes, width, height, alt_text, sort_order, created_at, updated_at';
const MAX_CATEGORY_LENGTH = 60;
const MAX_ALT_LENGTH = 200;
const LINK_SECONDS = 30 * 60;

function fail(code, message, status) {
  const e = new Error(message);
  e.code = code;
  e.status = status;
  return e;
}

export async function listRows(locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_menu_photos')
    .select(FIELDS)
    .eq('location_id', locationId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function countPhotos(locationId) {
  const { count, error } = await supabaseAdmin
    .from('location_menu_photos')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', locationId);
  if (error) throw error;
  return count ?? 0;
}

async function withLinks(rows) {
  const links = await signMenuPhotos(rows.filter((r) => r.storage_path).map((r) => r.storage_path), LINK_SECONDS);
  return rows
    .map((r) => ({
      id: r.id,
      category: r.category,
      alt: r.alt_text ?? '',
      sort_order: r.sort_order,
      url: r.legacy_url ?? links.get(r.storage_path) ?? null,
    }))
    .filter((r) => r.url);
}

export async function listPhotos(locationId) {
  return withLinks(await listRows(locationId));
}

async function ownedRow(locationId, photoId) {
  const { data, error } = await supabaseAdmin
    .from('location_menu_photos')
    .select(FIELDS)
    .eq('id', photoId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw fail('not_found', 'Menu photo not found', 404);
  return data;
}

const cleanCategory = (value) => String(value ?? '').trim().slice(0, MAX_CATEGORY_LENGTH);

export async function addPhoto(locationId, file, info, { category, alt, createdBy }) {
  const rows = await listRows(locationId);
  const nextOrder = rows.reduce((max, r) => Math.max(max, r.sort_order), 0) + 10;
  const path = await uploadMenuPhoto(locationId, file.buffer, info.mimeType);
  const { error } = await supabaseAdmin.from('location_menu_photos').insert({
    location_id: locationId,
    storage_path: path,
    category: cleanCategory(category),
    alt_text: String(alt ?? '').trim().slice(0, MAX_ALT_LENGTH) || null,
    mime_type: info.mimeType,
    size_bytes: file.buffer.length,
    width: info.width,
    height: info.height,
    sort_order: nextOrder,
    created_by: createdBy ?? null,
  });
  if (error) {
    await deleteMenuPhoto(path).catch(() => {});
    throw error;
  }
  return listPhotos(locationId);
}

export async function updatePhoto(locationId, photoId, { category, alt }) {
  await ownedRow(locationId, photoId);
  const patch = { updated_at: new Date().toISOString() };
  if (category !== undefined) patch.category = cleanCategory(category);
  if (alt !== undefined) patch.alt_text = String(alt).trim().slice(0, MAX_ALT_LENGTH) || null;
  const { error } = await supabaseAdmin.from('location_menu_photos').update(patch).eq('id', photoId).eq('location_id', locationId);
  if (error) throw error;
  return listPhotos(locationId);
}

export async function reorderPhotos(locationId, ids) {
  const rows = await listRows(locationId);
  const known = new Set(rows.map((r) => r.id));
  const same = Array.isArray(ids) && ids.length === rows.length && new Set(ids).size === ids.length && ids.every((id) => known.has(id));
  if (!same) throw fail('order_mismatch', 'The list of photos has changed. Reload and try again.', 409);
  await Promise.all(ids.map(async (id, index) => {
    const { error } = await supabaseAdmin.from('location_menu_photos').update({ sort_order: (index + 1) * 10 }).eq('id', id).eq('location_id', locationId);
    if (error) throw error;
  }));
  return listPhotos(locationId);
}

async function removeLegacyImage(locationId, url) {
  const { data, error } = await supabaseAdmin.from('locations').select('menu').eq('id', locationId).maybeSingle();
  if (error) throw error;
  const menu = data?.menu ?? {};
  const images = (Array.isArray(menu.images) ? menu.images : []).filter((u) => u !== url);
  const { error: updateError } = await supabaseAdmin.from('locations').update({ menu: { ...menu, images } }).eq('id', locationId);
  if (updateError) throw updateError;
  if (url.includes(`/location-menus/${locationId}/`)) {
    await deleteLocationMenuFile(url).catch((e) => console.error('[lg.menuPhotos] legacy delete failed:', e));
  }
}

async function removeStoredFile(locationId, row) {
  if (row.legacy_url) await removeLegacyImage(locationId, row.legacy_url);
  else await deleteMenuPhoto(row.storage_path).catch((e) => console.error('[lg.menuPhotos] delete failed:', e));
}

export async function replacePhoto(locationId, photoId, file, info) {
  const row = await ownedRow(locationId, photoId);
  const path = await uploadMenuPhoto(locationId, file.buffer, info.mimeType);
  const { error } = await supabaseAdmin
    .from('location_menu_photos')
    .update({
      storage_path: path, legacy_url: null, mime_type: info.mimeType, size_bytes: file.buffer.length,
      width: info.width, height: info.height, updated_at: new Date().toISOString(),
    })
    .eq('id', photoId)
    .eq('location_id', locationId);
  if (error) {
    await deleteMenuPhoto(path).catch(() => {});
    throw error;
  }
  await removeStoredFile(locationId, row);
  return listPhotos(locationId);
}

export async function deletePhoto(locationId, photoId) {
  const row = await ownedRow(locationId, photoId);
  const { error } = await supabaseAdmin.from('location_menu_photos').delete().eq('id', photoId).eq('location_id', locationId);
  if (error) throw error;
  await removeStoredFile(locationId, row);
  return listPhotos(locationId);
}

// Admin still uploads through /api/admin/locations/:id/menu/images into locations.menu.images; these keep that list and this table in step.
export async function registerLegacyPhoto(locationId, url) {
  const rows = await listRows(locationId);
  const nextOrder = rows.reduce((max, r) => Math.max(max, r.sort_order), 0) + 10;
  const { error } = await supabaseAdmin.from('location_menu_photos').insert({ location_id: locationId, legacy_url: url, sort_order: nextOrder });
  if (error && error.code !== '23505') throw error;
}

export async function unregisterLegacyPhoto(locationId, url) {
  const { error } = await supabaseAdmin.from('location_menu_photos').delete().eq('location_id', locationId).eq('legacy_url', url);
  if (error) throw error;
}
