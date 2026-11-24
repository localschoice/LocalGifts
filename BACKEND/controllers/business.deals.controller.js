import * as dealsService from '../services/business.deals.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';

const VALID_DEAL_TYPES = ['Direct Benefit', 'Loyalty Reward', 'Spend & Unlock'];
const VALID_BENEFIT_TYPES = ['fixed', 'percent'];
const VALID_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const VALID_VISIBILITY = ['public', 'login_required', 'pass_required'];
const VALID_ACTION_TYPES = ['scan', 'order', 'book'];
const VALID_USAGE_LIMIT_TYPES = ['once', 'per_day', 'unlimited'];
const VALID_FUNDING_SOURCES = ['location_funded', 'lc_funded'];
const VALID_MANAGEMENT_STATUSES = ['draft', 'planned', 'active', 'paused', 'ended', 'archived'];

// Same editable set as admin.deals.controller.js, minus `position` (the
// server assigns it — see findFreePosition) plus the new lifecycle fields.
const EDITABLE_FIELDS = [
  'deal_type',
  'title', 'title_nl', 'title_en',
  'description', 'description_nl', 'description_en',
  'trigger_moment', 'valid_when', 'valid_days', 'valid_time_start', 'valid_time_end',
  'spend_threshold', 'benefit', 'benefit_type', 'benefit_value', 'checkpoints',
  'start_date', 'end_date', 'visibility', 'action_type',
  'usage_limit_type', 'usage_limit_count', 'pickup_available', 'delivery_available', 'dine_in_available',
  'terms', 'funding_source',
];

async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await dealsService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

const validateDealFields = (body, { partial = false } = {}) => {
  const errors = {};

  if (body.deal_type !== undefined && body.deal_type !== null && body.deal_type !== '' &&
      !VALID_DEAL_TYPES.includes(body.deal_type)) {
    errors.deal_type = `deal_type must be one of: ${VALID_DEAL_TYPES.join(', ')}`;
  }

  if (body.benefit_type !== undefined && body.benefit_type !== null && body.benefit_type !== '' &&
      !VALID_BENEFIT_TYPES.includes(body.benefit_type)) {
    errors.benefit_type = `benefit_type must be one of: ${VALID_BENEFIT_TYPES.join(', ')}`;
  }

  if (body.benefit_value !== undefined && body.benefit_value !== null && body.benefit_value !== '' &&
      (isNaN(Number(body.benefit_value)) || Number(body.benefit_value) < 0)) {
    errors.benefit_value = 'benefit_value must be a non-negative number';
  }

  if (body.visibility !== undefined && body.visibility !== null && body.visibility !== '' &&
      !VALID_VISIBILITY.includes(body.visibility)) {
    errors.visibility = `visibility must be one of: ${VALID_VISIBILITY.join(', ')}`;
  }

  if (body.action_type !== undefined && body.action_type !== null && body.action_type !== '' &&
      !VALID_ACTION_TYPES.includes(body.action_type)) {
    errors.action_type = `action_type must be one of: ${VALID_ACTION_TYPES.join(', ')}`;
  }

  if (body.usage_limit_type !== undefined && body.usage_limit_type !== null && body.usage_limit_type !== '' &&
      !VALID_USAGE_LIMIT_TYPES.includes(body.usage_limit_type)) {
    errors.usage_limit_type = `usage_limit_type must be one of: ${VALID_USAGE_LIMIT_TYPES.join(', ')}`;
  }

  if (body.usage_limit_count !== undefined && body.usage_limit_count !== null && body.usage_limit_count !== '' &&
      (isNaN(Number(body.usage_limit_count)) || Number(body.usage_limit_count) < 1)) {
    errors.usage_limit_count = 'usage_limit_count must be a positive number';
  }

  if (body.funding_source !== undefined && body.funding_source !== null && body.funding_source !== '' &&
      !VALID_FUNDING_SOURCES.includes(body.funding_source)) {
    errors.funding_source = `funding_source must be one of: ${VALID_FUNDING_SOURCES.join(', ')}`;
  }

  if (body.valid_days !== undefined && body.valid_days !== null) {
    if (!Array.isArray(body.valid_days) ||
        !body.valid_days.every((d) => VALID_DAYS.includes(String(d).toLowerCase()))) {
      errors.valid_days = `valid_days must be an array of: ${VALID_DAYS.join(', ')}`;
    }
  }

  if (body.checkpoints !== undefined && body.checkpoints !== null) {
    if (!Array.isArray(body.checkpoints)) {
      errors.checkpoints = 'checkpoints must be an array';
    } else {
      const bad = body.checkpoints.some((c) =>
        c == null ||
        isNaN(Number(c.amount)) ||
        (c.benefit_type !== undefined && c.benefit_type !== null && c.benefit_type !== '' &&
          !VALID_BENEFIT_TYPES.includes(c.benefit_type))
      );
      if (bad) errors.checkpoints = 'each checkpoint needs a numeric amount and a valid benefit_type';
    }
  }

  if (!partial) {
    const hasTopLevelBenefit = (body.benefit && String(body.benefit).trim() !== '') ||
      (body.benefit_value !== undefined && body.benefit_value !== null && body.benefit_value !== '');
    const hasCheckpoints = Array.isArray(body.checkpoints) && body.checkpoints.length > 0;
    if (!hasTopLevelBenefit && !hasCheckpoints) errors.benefit = 'A benefit label, benefit value, or at least one tier is required';
  }

  return errors;
};

const normalizeField = (key, value) => {
  if (value === undefined) return undefined;
  switch (key) {
    case 'spend_threshold':
    case 'benefit_value':
      return value === '' || value === null ? null : Number(value);
    case 'usage_limit_count':
      return value === '' || value === null ? null : Number(value);
    case 'valid_days':
      return Array.isArray(value) ? value.map((d) => String(d).toLowerCase()) : null;
    case 'valid_time_start':
    case 'valid_time_end':
    case 'trigger_moment':
    case 'valid_when':
    case 'start_date':
    case 'end_date':
    case 'description':
    case 'description_nl':
    case 'description_en':
    case 'terms':
      return value === '' ? null : value;
    case 'checkpoints':
      return value === null ? null : value;
    case 'usage_limit_type':
      return value === '' || value === null ? 'once' : value;
    case 'pickup_available':
    case 'delivery_available':
    case 'dine_in_available':
      return Boolean(value);
    default:
      return value;
  }
};

const pickEditable = (body) => {
  const out = {};
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) {
      const v = normalizeField(key, body[key]);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
};

export const listDeals = async (req, res, next) => {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;
    const deals = await dealsService.getDealsForLocation(req.params.locationId);
    // Location's own fulfilment-channel flags travel alongside the deals so
    // the shared DealForm (same one admin/locations/[id] uses) can gate its
    // Channels switches the same way it does for admins.
    res.status(200).json({ location, deals });
  } catch (error) {
    next(error);
  }
};

export const getDeal = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const deal = await dealsService.getDealByIdAndLocation(req.params.dealId, req.params.locationId);
    if (!deal) return res.status(404).json({ error: 'Benefit not found' });
    res.status(200).json(deal);
  } catch (error) {
    next(error);
  }
};

export const createDeal = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;
    const { title, title_nl, title_en } = req.body;

    const errors = validateDealFields(req.body, { partial: false });

    if (!title_nl && !title_en && !title) {
      errors.title = 'At least one of title_nl or title_en is required';
    }

    const effectiveActionType = req.body.action_type ?? 'scan';
    if (req.body.deal_type === 'Direct Benefit' && effectiveActionType !== 'scan') {
      errors.action_type = 'Direct Benefit deals can only use the Scan action';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    // A new benefit goes live immediately (management_status: 'active'), so
    // it contests the same active-benefit cap as reactivating an existing
    // one — check it here too, not just in setDealStatus.
    const activeCount = await dealsService.countActiveDeals(locationId);
    if (activeCount >= dealsService.MAX_ACTIVE_BENEFITS) {
      return res.status(409).json({ error: new dealsService.ActiveCapError().message });
    }

    // No cap on total benefits — findFreePosition always finds a slot
    // (positions aren't limited to 1-3 here, see business.deals.service.js).
    const position = await dealsService.findFreePosition(locationId);

    const dealData = {
      location_id: locationId,
      position,
      ...pickEditable(req.body),
      title: title || title_nl || title_en,
      visibility: req.body.visibility ?? 'public',
      action_type: effectiveActionType,
      usage_limit_type: req.body.usage_limit_type || 'once',
      pickup_available: Boolean(req.body.pickup_available),
      delivery_available: Boolean(req.body.delivery_available),
      dine_in_available: Boolean(req.body.dine_in_available),
      funding_source: req.body.funding_source ?? 'location_funded',
      management_status: 'active',
      order_application_status: 'available',
      active: true,
    };

    const newDeal = await dealsService.createDeal(dealData);
    res.status(201).json(newDeal);
  } catch (error) {
    next(error);
  }
};

export const updateDeal = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dealId } = req.params;

    const existingDeal = await dealsService.getDealByIdAndLocation(dealId, locationId);
    if (!existingDeal) return res.status(404).json({ error: 'Benefit not found' });

    const updateData = pickEditable(req.body);
    if (Object.keys(updateData).length === 0) {
      return res.status(200).json(existingDeal);
    }

    const errors = validateDealFields(req.body, { partial: true });

    const effectiveDealType = updateData.deal_type !== undefined ? updateData.deal_type : existingDeal.deal_type;
    const effectiveActionType = updateData.action_type !== undefined ? updateData.action_type : existingDeal.action_type;
    if (effectiveDealType === 'Direct Benefit' && effectiveActionType && effectiveActionType !== 'scan') {
      errors.action_type = 'Direct Benefit deals can only use the Scan action';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const updatedDeal = await dealsService.updateDeal(dealId, locationId, updateData);
    res.status(200).json(updatedDeal);
  } catch (error) {
    next(error);
  }
};

export const setDealStatus = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dealId } = req.params;
    const { status } = req.body;

    if (!VALID_MANAGEMENT_STATUSES.includes(status)) {
      return res.status(400).json({ status: 'error', errors: { status: `status must be one of: ${VALID_MANAGEMENT_STATUSES.join(', ')}` } });
    }

    const existingDeal = await dealsService.getDealByIdAndLocation(dealId, locationId);
    if (!existingDeal) return res.status(404).json({ error: 'Benefit not found' });

    const from = existingDeal.management_status ?? 'draft';
    if (!dealsService.isValidStatusTransition(from, status)) {
      return res.status(400).json({ error: `Cannot move a benefit from "${from}" to "${status}"` });
    }

    const updated = await dealsService.setManagementStatus(dealId, locationId, status);
    res.status(200).json(updated);
  } catch (error) {
    if (error instanceof dealsService.ActiveCapError) {
      return res.status(409).json({ error: error.message });
    }
    next(error);
  }
};

export const uploadDealImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dealId } = req.params;

    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    const deal = await dealsService.getDealByIdAndLocation(dealId, locationId);
    if (!deal) return res.status(404).json({ error: 'Benefit not found' });

    const url = await uploadLocationImage(locationId, req.file.buffer, req.file.mimetype);

    if (deal.image_url) {
      try {
        await deleteLocationImage(deal.image_url);
      } catch (storageError) {
        console.error('Failed to delete old benefit image from storage:', storageError);
      }
    }

    const updated = await dealsService.updateDeal(dealId, locationId, { image_url: url });
    res.status(200).json({ url, deal: updated });
  } catch (error) {
    next(error);
  }
};

export const deleteDealImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dealId } = req.params;

    const deal = await dealsService.getDealByIdAndLocation(dealId, locationId);
    if (!deal) return res.status(404).json({ error: 'Benefit not found' });

    if (deal.image_url) {
      try {
        await deleteLocationImage(deal.image_url);
      } catch (storageError) {
        console.error('Failed to delete benefit image from storage:', storageError);
      }
    }

    const updated = await dealsService.updateDeal(dealId, locationId, { image_url: null });
    res.status(200).json({ deal: updated });
  } catch (error) {
    next(error);
  }
};
