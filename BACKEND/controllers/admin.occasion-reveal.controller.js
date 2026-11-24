/**
 * controllers/admin.occasion-reveal.controller.js
 *
 * Gift Reveal V10: HTTP layer for `/api/admin/give/occasion-reveal` (page-1 copy per occasion, edited from Admin -> Taxonomy ->
 * Occasions). Same shape as admin.give-taxonomy.controller.js: call service -> map its sentinels to clean 4xx/503s.
 */
import * as revealService from '../services/adminOccasionReveal.service.js';

export const listOccasionReveal = async (req, res, next) => {
  try {
    res.status(200).json(await revealService.listOccasionReveal());
  } catch (error) {
    next(error);
  }
};

export const saveOccasionReveal = async (req, res, next) => {
  try {
    const result = await revealService.saveOccasionReveal(req.params.itemId, req.body, req.admin.sub);
    if (result.invalid) return res.status(400).json({ error: 'invalid_reveal_copy', errors: result.invalid });
    if (result.notFound) return res.status(404).json({ error: 'Occasion not found' });
    if (result.migrationPending) return res.status(503).json({ error: 'migration_pending' });
    if (result.conflict) return res.status(409).json({ error: 'This occasion was changed since you loaded it', current: result.current });
    res.status(200).json(result.current);
  } catch (error) {
    if (error.code === '22P02') return res.status(404).json({ error: 'Occasion not found' }); // malformed uuid
    next(error);
  }
};
