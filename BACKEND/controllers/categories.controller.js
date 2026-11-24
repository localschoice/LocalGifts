import * as categoriesService from '../services/categories.service.js';

export const getCategories = async (req, res, next) => {
  try {
    const categories = await categoriesService.getCategories();
    res.status(200).json(categories);
  } catch (error) {
    next(error);
  }
};
