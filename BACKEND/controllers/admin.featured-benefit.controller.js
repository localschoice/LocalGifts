import * as service from '../services/admin.featured-benefit.service.js';

export const listBenefits = async (req, res, next) => {
  try {
    const benefits = await service.listEligibleBenefits();
    res.status(200).json(benefits);
  } catch (error) {
    next(error);
  }
};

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
    const { benefit_id } = req.body;

    if (!benefit_id) {
      return res.status(400).json({ error: 'benefit_id is required' });
    }

    const result = await service.setFeatured(benefit_id, req.admin?.email);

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
