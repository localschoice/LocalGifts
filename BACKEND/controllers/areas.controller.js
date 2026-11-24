import * as areasService from '../services/areas.service.js';

// Public GET /api/areas — real Area/City data, unfiltered (inactive rows are
// still served; admin-side LocationForm is responsible for only offering
// active options when creating/editing a location).
export const getAreas = async (req, res, next) => {
  try {
    const areas = await areasService.getAreasWithCities();
    res.status(200).json(areas);
  } catch (error) {
    next(error);
  }
};
