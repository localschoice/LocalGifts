import * as adminDealsService from '../services/admin.deals.service.js';
import * as adminLocationsService from '../services/admin.locations.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';

const VALID_DEAL_TYPES = ['Direct Benefit', 'Loyalty Reward', 'Spend & Unlock'];
const VALID_BENEFIT_TYPES = ['fixed', 'percent'];
const VALID_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const VALID_VISIBILITY = ['public', 'login_required', 'pass_required'];
const VALID_ACTION_TYPES = ['scan', 'order', 'book'];
const VALID_USAGE_LIMIT_TYPES = ['once', 'per_day', 'unlimited'];
const VALID_FUNDING_SOURCES = ['location_funded', 'lc_funded'];

// Fields an admin may set on a deal. image_url is intentionally excluded — it is
// managed only through the dedicated image upload/delete endpoints.
const EDITABLE_FIELDS = [
  'position', 'deal_type',
  'title', 'title_nl', 'title_en',
  'description', 'description_nl', 'description_en',
  'trigger_moment', 'valid_when', 'valid_days', 'valid_time_start', 'valid_time_end',
  'spend_threshold', 'benefit', 'benefit_type', 'benefit_value', 'checkpoints',
  'sort_order', 'start_date', 'end_date', 'active', 'visibility', 'action_type',
  'usage_limit_type', 'usage_limit_count', 'pickup_available', 'delivery_available', 'dine_in_available',
  'terms', 'funding_source',
];

// Validates shared deal fields. Returns an errors object (empty = valid).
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

  // On create, a deal must carry a benefit somehow (label, numeric value, or multi-tier checkpoints).
  if (!partial) {
    const hasTopLevelBenefit = (body.benefit && String(body.benefit).trim() !== '') ||
      (body.benefit_value !== undefined && body.benefit_value !== null && body.benefit_value !== '');
    const hasCheckpoints = Array.isArray(body.checkpoints) && body.checkpoints.length > 0;
    if (!hasTopLevelBenefit && !hasCheckpoints) errors.benefit = 'A benefit label, benefit value, or at least one tier is required';
  }

  return errors;
};

// Normalises raw body values into DB-ready column values.
const normalizeField = (key, value) => {
  if (value === undefined) return undefined;
  switch (key) {
    case 'spend_threshold':
    case 'benefit_value':
    case 'usage_limit_count':
      return value === '' || value === null ? null : Number(value);
    case 'sort_order':
      return value === '' || value === null ? 0 : Number(value);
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

export const getDeals = async (req, res, next) => {
  try {
    const { locationId } = req.params;

    const location = await adminLocationsService.getLocationById(locationId);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const deals = await adminDealsService.getDealsForLocation(locationId);
    res.status(200).json(deals);
  } catch (error) {
    next(error);
  }
};

export const createDeal = async (req, res, next) => {
  try {
    const { locationId } = req.params;
    const { position, title, title_nl, title_en } = req.body;

    // Validate position
    if (![1, 2, 3].includes(position)) {
      return res.status(400).json({ status: 'error', errors: { position: 'Position must be 1, 2, or 3' } });
    }

    const errors = validateDealFields(req.body, { partial: false });

    // At least one title form required
    if (!title_nl && !title_en && !title) {
      errors.title = 'At least one of title_nl or title_en is required';
    }

    // Direct Benefit deals are physical-only — no Order/Book action.
    const effectiveActionType = req.body.action_type ?? 'scan';
    if (req.body.deal_type === 'Direct Benefit' && effectiveActionType !== 'scan') {
      errors.action_type = 'Direct Benefit deals can only use the Scan action';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const location = await adminLocationsService.getLocationById(locationId);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const active = req.body.active ?? true;
    const dealData = {
      location_id: locationId,
      ...pickEditable(req.body),
      // title column is NOT NULL — fall back to a localized title
      title: title || title_nl || title_en,
      active,
      // Keep management_status in lockstep with `active` on create too —
      // otherwise a new admin deal defaults to the column's 'draft', and
      // Business OS's Benefits page (which trusts management_status) would
      // show it as a draft even though it's live everywhere else.
      management_status: active ? 'active' : 'paused',
      visibility: req.body.visibility ?? 'public',
      action_type: effectiveActionType,
      usage_limit_type: req.body.usage_limit_type || 'once',
      pickup_available: Boolean(req.body.pickup_available),
      delivery_available: Boolean(req.body.delivery_available),
      dine_in_available: Boolean(req.body.dine_in_available),
      funding_source: req.body.funding_source ?? 'location_funded',
    };

    try {
      const newDeal = await adminDealsService.createDeal(dealData);
      res.status(201).json(newDeal);
    } catch (dbError) {
      if (dbError.code === '23505') {
        return res.status(409).json({ error: 'A deal already exists at this position. Update or remove it first.' });
      }
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

export const updateDeal = async (req, res, next) => {
  try {
    const { locationId, dealId } = req.params;

    const existingDeal = await adminDealsService.getDealByIdAndLocation(dealId, locationId);
    if (!existingDeal) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    const updateData = pickEditable(req.body);

    // Same lockstep rule as create/toggle: whenever `active` changes here,
    // management_status follows it, unless the caller explicitly set its
    // own management_status in the same request.
    if (updateData.active !== undefined && updateData.management_status === undefined) {
      updateData.management_status = updateData.active ? 'active' : 'paused';
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(200).json(existingDeal);
    }

    if (updateData.position !== undefined) {
      if (![1, 2, 3].includes(updateData.position)) {
        return res.status(400).json({ status: 'error', errors: { position: 'Position must be 1, 2, or 3' } });
      }
      if (updateData.position !== existingDeal.position) {
        const isTaken = await adminDealsService.checkPositionTaken(locationId, updateData.position);
        if (isTaken) {
          return res.status(409).json({ error: 'A deal already exists at this position. Update or remove it first.' });
        }
      }
    }

    const errors = validateDealFields(req.body, { partial: true });

    // Direct Benefit deals are physical-only — no Order/Book action.
    const effectiveDealType = updateData.deal_type !== undefined ? updateData.deal_type : existingDeal.deal_type;
    const effectiveActionType = updateData.action_type !== undefined ? updateData.action_type : existingDeal.action_type;
    if (effectiveDealType === 'Direct Benefit' && effectiveActionType && effectiveActionType !== 'scan') {
      errors.action_type = 'Direct Benefit deals can only use the Scan action';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    try {
      const updatedDeal = await adminDealsService.updateDeal(dealId, locationId, updateData);
      res.status(200).json(updatedDeal);
    } catch (dbError) {
      if (dbError.code === '23505') {
        return res.status(409).json({ error: 'A deal already exists at this position. Update or remove it first.' });
      }
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

export const toggleDeal = async (req, res, next) => {
  try {
    const { locationId, dealId } = req.params;

    const result = await adminDealsService.toggleDealActive(dealId, locationId);

    if (!result) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const uploadDealImage = async (req, res, next) => {
  try {
    const { locationId, dealId } = req.params;

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const deal = await adminDealsService.getDealByIdAndLocation(dealId, locationId);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    // Reuse the location-images bucket; key uploads under the location id.
    const url = await uploadLocationImage(locationId, req.file.buffer, req.file.mimetype);

    // Remove the previous image from storage if one existed.
    if (deal.image_url) {
      try {
        await deleteLocationImage(deal.image_url);
      } catch (storageError) {
        console.error('Failed to delete old deal image from storage:', storageError);
      }
    }

    const updated = await adminDealsService.updateDeal(dealId, locationId, { image_url: url });
    res.status(200).json({ url, deal: updated });
  } catch (error) {
    next(error);
  }
};

export const deleteDealImage = async (req, res, next) => {
  try {
    const { locationId, dealId } = req.params;

    const deal = await adminDealsService.getDealByIdAndLocation(dealId, locationId);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    if (deal.image_url) {
      try {
        await deleteLocationImage(deal.image_url);
      } catch (storageError) {
        console.error('Failed to delete deal image from storage:', storageError);
      }
    }

    const updated = await adminDealsService.updateDeal(dealId, locationId, { image_url: null });
    res.status(200).json({ deal: updated });
  } catch (error) {
    next(error);
  }
};
