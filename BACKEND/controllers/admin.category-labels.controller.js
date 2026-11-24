import * as categoryLabelsService from '../services/admin.category-labels.service.js';

export const getLabels = async (req, res, next) => {
  try {
    const { main_category_id } = req.query;
    const labels = await categoryLabelsService.getAll({ main_category_id });
    res.status(200).json(labels);
  } catch (error) {
    next(error);
  }
};

export const createLabel = async (req, res, next) => {
  try {
    const { name, name_nl, main_category_id, image_url } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!main_category_id) {
      return res.status(400).json({ error: 'main_category_id is required' });
    }

    const label = await categoryLabelsService.create({ name: name.trim(), name_nl, main_category_id, image_url });
    res.status(201).json(label);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A label with this name already exists in that main category' });
    }
    next(error);
  }
};

export const updateLabel = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, name_nl, main_category_id, image_url } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!main_category_id) {
      return res.status(400).json({ error: 'main_category_id is required' });
    }

    const label = await categoryLabelsService.update(id, { name: name.trim(), name_nl, main_category_id, image_url });
    res.status(200).json(label);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A label with this name already exists in that main category' });
    }
    next(error);
  }
};

export const reorderLabels = async (req, res, next) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && id)) {
      return res.status(400).json({ error: 'ids must be a non-empty array of label ids' });
    }

    await categoryLabelsService.reorder(ids);
    res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
};

export const toggleLabel = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await categoryLabelsService.toggle(id);

    if (!result) {
      return res.status(404).json({ error: 'Label not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteLabel = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await categoryLabelsService.remove(id);
    if (result?.blocked) {
      return res.status(409).json({ error: 'This category label is still linked to real Gifts or businesses — deactivate it instead of deleting it', referenceCount: result.referenceCount });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
