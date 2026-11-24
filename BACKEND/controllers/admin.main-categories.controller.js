import * as mainCategoriesService from '../services/admin.main-categories.service.js';
import { uploadCategoryImage as uploadCategoryImageToStorage } from '../lib/storage.js';

export const getMainCategories = async (req, res, next) => {
  try {
    const categories = await mainCategoriesService.getAll();
    res.status(200).json(categories);
  } catch (error) {
    next(error);
  }
};

export const createMainCategory = async (req, res, next) => {
  try {
    const { name, name_nl, image_url, description_en, description_nl } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const category = await mainCategoriesService.create({ name: name.trim(), name_nl, image_url, description_en, description_nl });
    res.status(201).json(category);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A main category with this name already exists' });
    }
    next(error);
  }
};

export const updateMainCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, name_nl, default_activity_window_days, image_url, description_en, description_nl } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (default_activity_window_days !== undefined && (!Number.isInteger(default_activity_window_days) || default_activity_window_days < 1)) {
      return res.status(400).json({ error: 'default_activity_window_days must be a positive integer' });
    }

    const category = await mainCategoriesService.update(id, { name: name.trim(), name_nl, default_activity_window_days, image_url, description_en, description_nl });
    res.status(200).json(category);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A main category with this name already exists' });
    }
    next(error);
  }
};

export const reorderMainCategories = async (req, res, next) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && id)) {
      return res.status(400).json({ error: 'ids must be a non-empty array of main category ids' });
    }

    await mainCategoriesService.reorder(ids);
    res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
};

export const toggleMainCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await mainCategoriesService.toggle(id);

    if (!result) {
      return res.status(404).json({ error: 'Main category not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteMainCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await mainCategoriesService.remove(id);
    if (result?.blocked) {
      return res.status(409).json({ error: 'This main category is still linked to real subcategories, businesses, or offers — deactivate it instead of deleting it', referenceCount: result.referenceCount });
    }
    res.status(204).end();
  } catch (error) {
    if (error.code === '23503') {
      return res.status(409).json({ error: 'This main category still has subcategories linked to it' });
    }
    next(error);
  }
};

export const uploadCategoryImage = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const url = await uploadCategoryImageToStorage(req.file.buffer, req.file.mimetype);
    res.status(200).json({ url });
  } catch (error) {
    next(error);
  }
};
