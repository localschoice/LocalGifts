import * as areasService from '../services/admin.areas.service.js';

export const getAreas = async (req, res, next) => {
  try {
    const areas = await areasService.getAll();
    res.status(200).json(areas);
  } catch (error) {
    next(error);
  }
};

export const createArea = async (req, res, next) => {
  try {
    const { name, name_nl, name_en, coordinates } = req.body;
    const nl = (name_nl ?? name)?.trim();

    if (!nl) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const area = await areasService.create({ name: nl, name_nl, name_en, coordinates });
    res.status(201).json(area);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'An area with this name already exists' });
    }
    next(error);
  }
};

export const updateArea = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, name_nl, name_en, coordinates } = req.body;
    const nl = (name_nl ?? name)?.trim();

    if (!nl) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const area = await areasService.update(id, { name: nl, name_nl, name_en, coordinates });
    res.status(200).json(area);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'An area with this name already exists' });
    }
    next(error);
  }
};

export const toggleArea = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await areasService.toggle(id);

    if (!result) {
      return res.status(404).json({ error: 'Area not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteArea = async (req, res, next) => {
  try {
    const { id } = req.params;
    await areasService.remove(id);
    res.status(204).end();
  } catch (error) {
    if (error.code === '23503') {
      return res.status(409).json({ error: 'This area still has cities linked to it' });
    }
    next(error);
  }
};
