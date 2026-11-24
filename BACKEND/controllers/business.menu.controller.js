/**
 * controllers/business.menu.controller.js
 *
 * CRUD + toggle + image upload for the business-facing menu management.
 * Every action is scoped to a location owned by the calling partner via
 * assertOwnedLocation() — same pattern as business.offers.controller.js.
 *
 * `category` is free text (no DB CHECK constraint on lg_menu_items.category)
 * — the frontend now offers the admin-managed subcategories for this
 * location's own main category (see getLocationSubcategoryOptions, shared
 * with the Gift wizard's own "Can be used for" field), falling back to a
 * fixed list (coffee/breakfast/lunch/drinks/sweets/other) when that lookup
 * comes back empty. Both sources are free text as far as this controller
 * is concerned, so validation only rejects an empty value.
 */

import * as menuService from '../services/business.menu.service.js';
import { getLocationSubcategoryOptions } from '../services/business.locationCategories.service.js';
import { uploadLocationMenuFile, deleteLocationMenuFile } from '../lib/storage.js';

const ITEM_EDITABLE_FIELDS = [
  'category', 'name_nl', 'name_en', 'description_nl', 'description_en',
  'price', 'active', 'sort_order',
];

async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await menuService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

function pickFields(body) {
  const out = {};
  for (const key of ITEM_EDITABLE_FIELDS) {
    if (body[key] !== undefined) {
      switch (key) {
        case 'price':
          out[key] = body[key] === '' || body[key] === null ? null : Number(body[key]);
          break;
        case 'sort_order':
          out[key] = body[key] === '' || body[key] === null ? 0 : Number(body[key]);
          break;
        case 'active':
          out[key] = Boolean(body[key]);
          break;
        case 'description_nl':
        case 'description_en':
          out[key] = body[key] === '' ? null : body[key];
          break;
        default:
          out[key] = body[key];
      }
    }
  }
  return out;
}

function validateFields(body, { partial = false } = {}) {
  const errors = {};

  if (!partial) {
    if (!body.name_nl || !String(body.name_nl).trim()) errors.name_nl = 'Dutch name is required';
    if (!body.name_en || !String(body.name_en).trim()) errors.name_en = 'English name is required';
    if (body.price === undefined || body.price === null || body.price === '') {
      errors.price = 'Price is required';
    }
  }

  if (body.name_nl !== undefined && !String(body.name_nl).trim()) errors.name_nl = 'Dutch name cannot be empty';
  if (body.name_en !== undefined && !String(body.name_en).trim()) errors.name_en = 'English name cannot be empty';

  if (body.price !== undefined && body.price !== null && body.price !== '') {
    const p = Number(body.price);
    if (isNaN(p) || p < 0) errors.price = 'Price must be a non-negative number';
  }

  if (body.category !== undefined && !String(body.category).trim()) {
    errors.category = 'category cannot be empty';
  }

  return Object.keys(errors).length ? errors : null;
}

// ─── GET /locations/:locationId/menu-categories ───────────────────────────────

export async function getMenuCategoryOptions(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const categories = await getLocationSubcategoryOptions(req.params.locationId);
    return res.status(200).json({ categories });
  } catch (err) {
    console.error('[business.menu] getMenuCategoryOptions error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /locations/:locationId/menu-items ────────────────────────────────────

export async function listMenuItems(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const items = await menuService.listMenuItems(req.params.locationId);
    return res.status(200).json(items);
  } catch (err) {
    console.error('[business.menu] listMenuItems error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /locations/:locationId/menu-items ───────────────────────────────────

export async function createMenuItem(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const errors = validateFields(req.body);
    if (errors) return res.status(422).json({ errors });

    const fields = pickFields(req.body);
    // Default category to 'other' if not provided
    if (!fields.category) fields.category = 'other';

    const item = await menuService.createMenuItem(req.params.locationId, fields);
    return res.status(201).json(item);
  } catch (err) {
    console.error('[business.menu] createMenuItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PUT /locations/:locationId/menu-items/:itemId ────────────────────────────

export async function updateMenuItem(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const errors = validateFields(req.body, { partial: true });
    if (errors) return res.status(422).json({ errors });

    const fields = pickFields(req.body);
    const item = await menuService.updateMenuItem(req.params.itemId, req.params.locationId, fields);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    return res.status(200).json(item);
  } catch (err) {
    console.error('[business.menu] updateMenuItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /locations/:locationId/menu-items/:itemId/toggle ──────────────────

export async function toggleMenuItem(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const item = await menuService.toggleMenuItem(req.params.itemId, req.params.locationId);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    return res.status(200).json(item);
  } catch (err) {
    console.error('[business.menu] toggleMenuItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── DELETE /locations/:locationId/menu-items/:itemId ─────────────────────────

export async function deleteMenuItem(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    // Fetch item first to get image_url for cleanup
    const item = await menuService.getMenuItem(req.params.itemId, req.params.locationId);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    if (item.image_url) {
      try { await deleteLocationMenuFile(item.image_url); } catch { /* best-effort */ }
    }

    await menuService.deleteMenuItem(req.params.itemId, req.params.locationId);
    return res.status(204).send();
  } catch (err) {
    console.error('[business.menu] deleteMenuItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /locations/:locationId/menu-items/:itemId/image ─────────────────────

export async function uploadMenuItemImage(req, res) {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    const item = await menuService.getMenuItem(req.params.itemId, req.params.locationId);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    // Remove old image if one exists
    if (item.image_url) {
      try { await deleteLocationMenuFile(item.image_url); } catch { /* best-effort */ }
    }

    const url = await uploadLocationMenuFile(
      req.params.locationId,
      req.file.buffer,
      req.file.mimetype,
    );

    const updated = await menuService.setMenuItemImageUrl(req.params.itemId, req.params.locationId, url);
    return res.status(200).json({ url, item: updated });
  } catch (err) {
    console.error('[business.menu] uploadMenuItemImage error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
