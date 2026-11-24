import * as service from '../services/admin.featured-location.service.js';

export const getFeatured = async (req, res, next) => {
  try {
    const result = await service.getFeatured();
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const setFeatured = async (req, res, next) => {
  try {
    const { location_id } = req.body;

    if (!location_id) {
      return res.status(400).json({ error: 'location_id is required' });
    }

    const result = await service.setFeatured(location_id, req.admin?.email);

    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const clearFeatured = async (req, res, next) => {
  try {
    const result = await service.clearFeatured(req.admin?.email);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
