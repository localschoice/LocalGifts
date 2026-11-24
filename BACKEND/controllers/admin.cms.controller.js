/**
 * controllers/admin.cms.controller.js
 *
 * Admin CMS management — all routes require requireAdmin middleware.
 *
 * Endpoints:
 *   GET /api/admin/cms              → getAdminContent
 *   PUT /api/admin/cms/bulk         → bulkUpdateContent
 *   PUT /api/admin/cms/:key         → updateContent
 */

import * as adminCmsService from '../services/admin.cms.service.js';

const VALID_LOCALES = ['nl', 'en'];

// ─── Shared validation helpers ────────────────────────────────────────────────

function validateLocale(locale) {
  if (!locale) return "locale is required ('nl' or 'en')";
  if (!VALID_LOCALES.includes(locale)) return "locale must be 'nl' or 'en'";
  return null;
}

function validateValue(value) {
  if (value === undefined || value === null || value === '') return 'value is required';
  return null;
}

/**
 * Checks key existence and max_length constraint.
 * Returns an error string or null.
 */
async function validateKeyAndLength(key, value) {
  const exists = await adminCmsService.keyExists(key);
  if (!exists) return null; // signal: key not found (handled as 404 by caller)

  const row = await adminCmsService.getMaxLength(key);
  if (row && row.max_length !== null && value.length > row.max_length) {
    return `Value exceeds max length of ${row.max_length} characters`;
  }
  return ''; // empty string = valid
}

// ─── GET /api/admin/cms ───────────────────────────────────────────────────────

export async function getAdminContent(req, res) {
  try {
    const { locale = 'nl', prefix } = req.query;

    const localeErr = validateLocale(locale);
    if (localeErr) return res.status(400).json({ error: localeErr });

    const data = await adminCmsService.getAdminContent({ locale, prefix: prefix || null });

    return res.status(200).json(data);
  } catch (err) {
    console.error('[admin.cms.controller] getAdminContent error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PUT /api/admin/cms/:key ──────────────────────────────────────────────────

export async function updateContent(req, res) {
  try {
    const { key }            = req.params;
    const { locale, value }  = req.body;
    const adminEmail         = req.admin.email;

    const localeErr = validateLocale(locale);
    if (localeErr) return res.status(400).json({ error: localeErr });

    const valueErr = validateValue(value);
    if (valueErr) return res.status(400).json({ error: valueErr });

    // Distinguish "key not found at all" (404) from "max_length exceeded" (400)
    const meta = await adminCmsService.getKeyMeta(key);
    if (!meta) return res.status(404).json({ error: 'Content key not found' });

    if (meta.max_length !== null && value.length > meta.max_length) {
      return res.status(400).json({
        error: `Value exceeds max length of ${meta.max_length} characters`,
      });
    }

    const updated = await adminCmsService.upsertOne({ key, locale, value, adminEmail });

    return res.status(200).json(updated);
  } catch (err) {
    console.error('[admin.cms.controller] updateContent error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PUT /api/admin/cms/bulk ──────────────────────────────────────────────────

export async function bulkUpdateContent(req, res) {
  try {
    const { updates }  = req.body;
    const adminEmail   = req.admin.email;

    // ── Structural validation ────────────────────────────────────────────────
    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: 'updates must be a non-empty array' });
    }
    if (updates.length > 50) {
      return res.status(400).json({ error: 'updates must contain at most 50 items' });
    }

    // ── Per-item validation (all items validated before any write) ───────────
    const errors = [];

    for (let i = 0; i < updates.length; i++) {
      const { key, locale, value } = updates[i];
      const itemErrors = [];

      const localeErr = validateLocale(locale);
      if (localeErr) itemErrors.push(localeErr);

      const valueErr = validateValue(value);
      if (valueErr) itemErrors.push(valueErr);

      // Only check DB constraints when key/locale/value are structurally valid
      if (!localeErr && !valueErr && key) {
        const meta = await adminCmsService.getKeyMeta(key);
        if (!meta) {
          itemErrors.push('Content key not found');
        } else if (meta.max_length !== null && value.length > meta.max_length) {
          itemErrors.push(`Value exceeds max length of ${meta.max_length} characters`);
        }
      } else if (!key) {
        itemErrors.push('key is required');
      }

      if (itemErrors.length > 0) {
        errors.push({ index: i, key: key ?? null, errors: itemErrors });
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    // ── All items valid — single upsert operation ────────────────────────────
    const count = await adminCmsService.upsertMany(updates, adminEmail);

    return res.status(200).json({ updated: count });
  } catch (err) {
    console.error('[admin.cms.controller] bulkUpdateContent error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
