/**
 * controllers/admin.availability.controller.js
 *
 * Review #10 - HTTP layer for Admin availability controls (see
 * services/adminAvailability.service.js for the rules).
 */

import * as availability from '../services/adminAvailability.service.js';

function handle(fn) {
  return async (req, res, next) => {
    try {
      const result = await fn(req);
      if (result === null) return res.status(404).json({ error: 'not_found' });
      return res.status(200).json(result);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
      return next(err);
    }
  };
}

export const getLocation = handle((req) => availability.getLocationAvailability(req.params.id));
export const getGift = handle((req) => availability.getGiftAvailability(req.params.id));

const setterFor = (targetType) => handle((req) => {
  const { state, reason, effect, resolution, impossible_confirmed } = req.body ?? {};
  return availability.setAvailability({
    targetType,
    id: req.params.id,
    state,
    reason,
    effect,
    resolution,
    impossibleConfirmed: impossible_confirmed === true,
    actorId: req.admin.sub,
  });
});

export const setLocation = setterFor('location');
export const setGift = setterFor('gift');

export const closeLocation = handle((req) =>
  availability.closeBusiness({
    locationId: req.params.id,
    reason: req.body?.reason,
    effect: req.body?.effect,
    actorId: req.admin.sub,
  })
);
