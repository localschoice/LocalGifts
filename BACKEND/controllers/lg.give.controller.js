/**
 * controllers/lg.give.controller.js
 *
 * Give. No auth (matches controllers/lg.public.controller.js). Only the taxonomy read remains here: the guided journey's single
 * matching endpoint is GET /api/lg/give/match3 (controllers/lg.give3.controller.js). The old results / results-by-category / match /
 * places endpoints and their Give 2.0 wish engine were retired on 27 Oct 2026 ("Simplified gift mapping").
 */
import { getGiveTaxonomy } from '../services/lg.give.taxonomy.service.js';

export const getTaxonomy = async (req, res, next) => {
  try {
    const taxonomy = await getGiveTaxonomy();
    res.status(200).json(taxonomy);
  } catch (error) {
    next(error);
  }
};
