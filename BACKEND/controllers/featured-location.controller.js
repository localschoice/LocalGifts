import { getFeaturedLocation } from '../services/featured-location.service.js';
import { mapLocation } from './locations.controller.js';

export const getFeatured = async (req, res, next) => {
  try {
    const { locale = 'nl' } = req.query;
    const loc = await getFeaturedLocation();

    if (!loc) {
      return res.status(200).json(null);
    }

    res.status(200).json(mapLocation(loc, locale));
  } catch (error) {
    next(error);
  }
};
