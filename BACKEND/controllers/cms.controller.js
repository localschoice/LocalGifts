import * as cmsService from '../services/cms.service.js';

const VALID_LOCALES = ['nl', 'en'];

export const getAllContent = async (req, res, next) => {
  try {
    const { locale = 'nl', prefix } = req.query;

    if (!VALID_LOCALES.includes(locale)) {
      return res.status(400).json({ error: "locale must be 'nl' or 'en'" });
    }

    const content = await cmsService.getAllContent(locale, prefix || null);

    res.status(200).json(content);
  } catch (err) {
    next(err);
  }
};

export const getOneContent = async (req, res, next) => {
  try {
    const { key } = req.params;
    const { locale = 'nl' } = req.query;

    if (!VALID_LOCALES.includes(locale)) {
      return res.status(400).json({ error: "locale must be 'nl' or 'en'" });
    }

    const content = await cmsService.getOneContent(key, locale);

    if (!content) {
      return res.status(404).json({ error: 'Content key not found' });
    }

    res.status(200).json(content);
  } catch (err) {
    next(err);
  }
};
