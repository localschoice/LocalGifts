/**
 * controllers/admin.cardTemplates.controller.js
 *
 * LG Admin > Gift Cards (LocalGifts 1.0 section 6/14, A1): the Gift Card templates - titles, subtitles, suggested NL/EN messages, the
 * Moment and occasion links and the active flag - with version control (every content change is a new content_version in
 * gift_card_template_versions) and an audit row per change. Admin only (requireAdmin on every route).
 */
import {
  adminListCardTemplates, adminUpdateCardTemplate, adminSetTemplateMoments, adminUpsertTemplateOccasion, adminRemoveTemplateOccasion, adminSetCardMomentTop3,
} from '../services/lg.cardTemplates.service.js';

const handle = (fn) => async (req, res) => {
  try {
    return res.status(200).json(await fn(req));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[admin.cardTemplates]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const listCardTemplates = handle(() => adminListCardTemplates());
export const updateCardTemplate = handle((req) => adminUpdateCardTemplate(req.params.id, req.body ?? {}, req.admin.sub));
export const setCardTemplateMoments = handle((req) => adminSetTemplateMoments(req.params.id, req.body?.moment_keys, req.admin.sub));
export const setCardMomentTop3 = handle((req) => adminSetCardMomentTop3(req.params.id, req.body?.card_codes, req.admin.sub));
export const upsertCardTemplateOccasion = handle((req) => adminUpsertTemplateOccasion(req.params.id, req.body ?? {}, req.admin.sub));
export const removeCardTemplateOccasion = handle((req) => adminRemoveTemplateOccasion(req.params.id, String(req.query.occasion_key ?? ''), req.admin.sub));
