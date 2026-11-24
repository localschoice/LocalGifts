import * as service from '../services/admin.featured-deals.service.js';

const EDITABLE_FIELDS = ['ribbon', 'big', 'sub', 'cond', 'sort_order', 'active'];

const pick = (body) => {
  const out = {};
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) {
      if (key === 'sort_order') {
        out[key] = body[key] === '' || body[key] === null ? 0 : Number(body[key]);
      } else {
        out[key] = body[key];
      }
    }
  }
  return out;
};

const validate = (body, { partial = false } = {}) => {
  const errors = {};
  if (!partial) {
    if (!body.ribbon || String(body.ribbon).trim() === '') errors.ribbon = 'ribbon is required';
    if (!body.big    || String(body.big).trim()    === '') errors.big    = 'big is required';
    if (!body.sub    || String(body.sub).trim()    === '') errors.sub    = 'sub is required';
    if (!body.cond   || String(body.cond).trim()   === '') errors.cond   = 'cond is required';
  }
  if (body.sort_order !== undefined && body.sort_order !== null && body.sort_order !== '') {
    if (isNaN(Number(body.sort_order))) errors.sort_order = 'sort_order must be a number';
  }
  return errors;
};

export const listFeaturedDeals = async (req, res, next) => {
  try {
    const deals = await service.getAllFeaturedDeals();
    res.status(200).json(deals);
  } catch (error) {
    next(error);
  }
};

export const createFeaturedDeal = async (req, res, next) => {
  try {
    const errors = validate(req.body);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const dealData = {
      ...pick(req.body),
      active: req.body.active ?? true,
    };

    const deal = await service.createFeaturedDeal(dealData);
    res.status(201).json(deal);
  } catch (error) {
    next(error);
  }
};

export const updateFeaturedDeal = async (req, res, next) => {
  try {
    const { id } = req.params;

    const existing = await service.getFeaturedDealById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Featured deal not found' });
    }

    const updateData = pick(req.body);
    if (Object.keys(updateData).length === 0) {
      return res.status(200).json(existing);
    }

    const errors = validate(req.body, { partial: true });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const deal = await service.updateFeaturedDeal(id, updateData);
    res.status(200).json(deal);
  } catch (error) {
    next(error);
  }
};

export const toggleFeaturedDeal = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await service.toggleFeaturedDeal(id);
    if (!result) {
      return res.status(404).json({ error: 'Featured deal not found' });
    }
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteFeaturedDeal = async (req, res, next) => {
  try {
    const { id } = req.params;

    const existing = await service.getFeaturedDealById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Featured deal not found' });
    }

    await service.deleteFeaturedDeal(id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
