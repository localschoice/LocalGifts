import express from 'express';
import { getAllLgContent, getOneLgContent } from '../services/lg.cms.service.js';
import createError from 'http-errors';

const router = express.Router();

/**
 * GET /api/lg/cms
 * Returns all LG CMS content for a locale as a flat key-value map.
 * ?locale=nl|en (default: nl)
 * ?prefix=homepage (optional filter)
 */
router.get('/', async (req, res, next) => {
  try {
    const locale = req.query.locale || 'nl';
    if (!['nl', 'en'].includes(locale)) {
      throw createError(400, 'Invalid locale');
    }
    
    const prefix = req.query.prefix;
    const content = await getAllLgContent(locale, prefix);
    
    res.json(content);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/lg/cms/:key
 * Returns a single entry by key.
 */
router.get('/:key', async (req, res, next) => {
  try {
    const locale = req.query.locale || 'nl';
    if (!['nl', 'en'].includes(locale)) {
      throw createError(400, 'Invalid locale');
    }

    const item = await getOneLgContent(req.params.key, locale);
    if (!item) {
      throw createError(404, 'Content key not found');
    }
    
    res.json(item);
  } catch (err) {
    next(err);
  }
});

export default router;
