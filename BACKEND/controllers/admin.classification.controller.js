/**
 * controllers/admin.classification.controller.js - Simplified gift mapping (27 Oct 2026): the 22 launch options and each Gift's
 * classification. See services/giftClassification.service.js and services/adminClassificationOptions.service.js.
 */
import * as options from '../services/adminClassificationOptions.service.js';
import { getClassificationOptions, getGiftClassification, setGiftClassification, CLASSIFICATION_MESSAGE } from '../services/giftClassification.service.js';

const STATUS = {
  invalid_kind: 400, label_required: 400, category_required: 400, duplicate: 409, not_found: 404,
  gift_not_found: 404, invalid_category: 400, category_inactive: 400, invalid_moment: 400, moment_inactive: 400,
  invalid_interest: 400, interest_inactive: 400, interest_category_mismatch: 400,
  one_category_only: 400, invalid_cuisine: 400, cuisine_inactive: 400, cuisine_needs_food_category: 400,
  invalid_option: 400, option_inactive: 400, diet_needs_food_category: 400, group_required: 400,
};
const reply = (res, result, okStatus = 200) => (result.ok ? res.status(okStatus).json(result) : res.status(STATUS[result.error] ?? 400).json({ error: result.error }));

export const getOptions = async (req, res, next) => {
  try { res.status(200).json({ ...(await getClassificationOptions()), usage: await options.getOptionUsage() }); } catch (e) { next(e); }
};
export const createOption = async (req, res, next) => { try { reply(res, await options.createOption(req.params.kind, req.body ?? {}, req.admin?.sub), 201); } catch (e) { next(e); } };
export const updateOption = async (req, res, next) => { try { reply(res, await options.updateOption(req.params.kind, req.params.id, req.body ?? {}, req.admin?.sub)); } catch (e) { next(e); } };
export const toggleOption = async (req, res, next) => { try { reply(res, await options.toggleOption(req.params.kind, req.params.id, req.admin?.sub)); } catch (e) { next(e); } };
export const reorderOptions = async (req, res, next) => { try { reply(res, await options.reorderOptions(req.params.kind, req.body?.ids, req.admin?.sub)); } catch (e) { next(e); } };

export const getGiftClass = async (req, res, next) => {
  try { res.status(200).json({ ...(await getGiftClassification(req.params.id)), requirement: CLASSIFICATION_MESSAGE }); } catch (e) { next(e); }
};
export const putGiftClass = async (req, res, next) => {
  try {
    const { category_ids, moment_ids, interest_ids, cuisine_ids, option_ids } = req.body ?? {};
    reply(res, await setGiftClassification(req.params.id, { categoryIds: category_ids, momentIds: moment_ids, interestIds: interest_ids, cuisineIds: cuisine_ids, optionIds: option_ids }, req.admin?.sub));
  } catch (e) { next(e); }
};
