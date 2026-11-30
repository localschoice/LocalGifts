import * as citiesService from '../services/admin.cities.service.js';

export const getCities = async (req, res, next) => {
  try {
    const { area_id } = req.query;
    const cities = await citiesService.getAll({ area_id });
    res.status(200).json(cities);
  } catch (error) {
    next(error);
  }
};

export const createCity = async (req, res, next) => {
  try {
    const { name, area_id, coordinates, municipality } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!area_id) {
      return res.status(400).json({ error: 'area_id is required' });
    }

    const city = await citiesService.create({ name: name.trim(), area_id, coordinates, municipality });
    res.status(201).json(city);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A city with this name already exists in that area' });
    }
    next(error);
  }
};

export const updateCity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, area_id, coordinates, municipality } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!area_id) {
      return res.status(400).json({ error: 'area_id is required' });
    }

    const city = await citiesService.update(id, { name: name.trim(), area_id, coordinates, municipality });
    res.status(200).json(city);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'A city with this name already exists in that area' });
    }
    next(error);
  }
};

export const toggleCity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await citiesService.toggle(id);

    if (!result) {
      return res.status(404).json({ error: 'City not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteCity = async (req, res, next) => {
  try {
    const { id } = req.params;
    await citiesService.remove(id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
