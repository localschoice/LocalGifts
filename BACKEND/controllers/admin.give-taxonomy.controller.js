/**
 * controllers/admin.give-taxonomy.controller.js
 *
 * Give Admin (track 02) — TASK 1. HTTP layer for `/api/admin/give/taxonomy`,
 * mirroring `controllers/admin.main-categories.controller.js`'s own shape
 * (validate → call service → map known DB errors to clean 4xxs).
 */

import * as taxonomyService from '../services/adminGive.taxonomy.service.js';

const GROUPS = ['category', 'preference', 'occasion', 'wish', 'attribute_group', 'attribute', 'goal', 'goal_wish'];

export const getTaxonomy = async (req, res, next) => {
  try {
    const items = await taxonomyService.getAllForAdmin();
    res.status(200).json(items);
  } catch (error) {
    next(error);
  }
};

export const createTaxonomyItem = async (req, res, next) => {
  try {
    const { group, category_id, attribute_group_id, goal_id, show_in_give, label_nl, label_en, icon_key, display_order } = req.body;

    if (!GROUPS.includes(group)) {
      return res.status(400).json({ error: `group must be one of: ${GROUPS.join(', ')}` });
    }
    if (!label_nl?.trim() || !label_en?.trim()) {
      return res.status(400).json({ error: 'label_nl and label_en are both required' });
    }
    if (group === 'preference' && !category_id) {
      return res.status(400).json({ error: 'category_id is required when group is "preference"' });
    }
    if (group !== 'preference' && category_id) {
      return res.status(400).json({ error: `category_id must not be set when group is "${group}"` });
    }
    if (group === 'attribute' && !attribute_group_id) {
      return res.status(400).json({ error: 'attribute_group_id is required when group is "attribute"' });
    }
    if (group !== 'attribute' && attribute_group_id) {
      return res.status(400).json({ error: `attribute_group_id must not be set when group is "${group}"` });
    }

    if (group === 'goal_wish' && !goal_id) {
      return res.status(400).json({ error: 'goal_id is required when group is "goal_wish"' });
    }
    if (group !== 'goal_wish' && goal_id) {
      return res.status(400).json({ error: `goal_id must not be set when group is "${group}"` });
    }

    const item = await taxonomyService.create({
      group,
      goalId: goal_id ?? null,
      categoryId: category_id ?? null,
      attributeGroupId: attribute_group_id ?? null,
      showInGive: show_in_give,
      labelNl: label_nl.trim(),
      labelEn: label_en.trim(),
      iconKey: icon_key,
      displayOrder: display_order,
      actorId: req.admin.sub,
    });
    res.status(201).json(item);
  } catch (error) {
    // Postgres trigger `enforce_give_taxonomy_category_id_is_category` /
    // `give_taxonomy_category_id_pairing` CHECK — a malformed category_id/
    // group pairing that slipped past the app-level checks above (e.g. a
    // category_id pointing at a preference row) surfaces here as a raised
    // exception, mapped to a clean 400 rather than a raw 500.
    if (error.code === '23514' || error.message?.includes('does not reference a category-group row') || error.message?.includes('does not reference an attribute_group row') || error.message?.includes('does not reference a goal row')) {
      return res.status(400).json({ error: 'Invalid category_id or attribute_group_id for this taxonomy item' });
    }
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A taxonomy item with this system key already exists' });
    }
    next(error);
  }
};

export const updateTaxonomyItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { label_nl, label_en, icon_key, display_order, show_in_give, attribute_group_id, expected_updated_at } = req.body;

    if (!label_nl?.trim() || !label_en?.trim()) {
      return res.status(400).json({ error: 'label_nl and label_en are both required' });
    }
    if (!expected_updated_at) {
      return res.status(400).json({ error: 'expected_updated_at is required (optimistic concurrency check)' });
    }

    const result = await taxonomyService.update(id, {
      labelNl: label_nl.trim(),
      labelEn: label_en.trim(),
      iconKey: icon_key,
      displayOrder: display_order,
      showInGive: show_in_give,
      attributeGroupId: attribute_group_id,
      expectedUpdatedAt: expected_updated_at,
      actorId: req.admin.sub,
    });

    if (!result) {
      return res.status(404).json({ error: 'Taxonomy item not found' });
    }
    if (result.conflict) {
      return res.status(409).json({ error: 'This item was changed since you loaded it', current: result.current });
    }
    res.status(200).json(result.current);
  } catch (error) {
    next(error);
  }
};

export const toggleTaxonomyItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const item = await taxonomyService.toggle(id, req.admin.sub);
    if (!item) {
      return res.status(404).json({ error: 'Taxonomy item not found' });
    }
    res.status(200).json(item);
  } catch (error) {
    next(error);
  }
};

export const reorderTaxonomyItems = async (req, res, next) => {
  try {
    const { group, ids } = req.body;

    if (!GROUPS.includes(group)) {
      return res.status(400).json({ error: `group must be one of: ${GROUPS.join(', ')}` });
    }
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && id)) {
      return res.status(400).json({ error: 'ids must be a non-empty array of taxonomy item ids' });
    }

    await taxonomyService.reorder(group, ids, req.admin.sub);
    res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
};

// Review #12 — move all Gifts of one wish onto another (before archiving it).
export const reassignWish = async (req, res, next) => {
  try {
    const { to_id } = req.body;
    if (!to_id || typeof to_id !== 'string') {
      return res.status(400).json({ error: 'to_id is required' });
    }
    const result = await taxonomyService.reassignWish(req.params.id, to_id, req.admin.sub);
    if (!result) return res.status(404).json({ error: 'Wish not found' });
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteTaxonomyItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await taxonomyService.remove(id, req.admin.sub);

    if (!result) {
      return res.status(404).json({ error: 'Taxonomy item not found' });
    }
    if (result.blocked) {
      return res.status(409).json({ error: 'This taxonomy item still has references and cannot be deleted', reference_count: result.referenceCount });
    }
    res.status(204).end();
  } catch (error) {
    // ON DELETE RESTRICT from a join table's FK — belt-and-suspenders behind
    // the app-level reference-count check above (a genuine race between the
    // count read and the delete, however unlikely with a small admin team).
    if (error.code === '23503') {
      return res.status(409).json({ error: 'This taxonomy item still has references and cannot be deleted' });
    }
    next(error);
  }
};
