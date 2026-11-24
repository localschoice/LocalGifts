/**
 * controllers/admin.wrapped.controller.js
 *
 * Story Admin + Together review (#52 Master V2), all behind requireAdmin (routes/admin.js, namespace /api/admin/wrapped/*):
 *   GET    /wrapped/vibes
 *   GET    /wrapped/stories?wish=&vibe=&status=&locale=&test=&q=
 *   GET    /wrapped/stories/:id
 *   POST   /wrapped/stories                         create a story / variant
 *   POST   /wrapped/stories/import                  bulk import (body: { rows, apply })
 *   PATCH  /wrapped/stories/:id                     title, vibe, Wish mapping
 *   PUT    /wrapped/stories/:id/content/:locale     edit the text of one language
 *   POST   /wrapped/stories/:id/content/:locale/:action    approve | activate | deactivate | revert
 *   GET    /wrapped/together-review?filter=not_sure|pending|verified|all
 *   POST   /wrapped/together-review/:giftId/verify | /unverify
 */
import * as svc from '../services/adminWrapped.stories.service.js';

const send = (res, result, okStatus = 200) => (result?.error
  ? res.status(result.error.status ?? 400).json({ error: result.error.code, message: result.error.message })
  : res.status(okStatus).json(result));

const guard = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    console.error('[admin.wrapped]', req.method, req.originalUrl, err);
    return res.status(500).json({ error: 'internal_error', message: 'Something went wrong.' });
  }
};

export const getVibes = guard(async (_req, res) => res.status(200).json({ vibes: await svc.listVibes() }));
export const listStories = guard(async (req, res) => res.status(200).json({ stories: await svc.listStories(req.query) }));
export const getStory = guard(async (req, res) => {
  const story = await svc.getStory(req.params.id);
  return story ? res.status(200).json({ story }) : res.status(404).json({ error: 'not_found', message: 'Story not found.' });
});
export const createStory = guard(async (req, res) => {
  const b = req.body ?? {};
  return send(res, await svc.createStory({ storyNumber: b.story_number, internalTitle: b.internal_title, vibeKey: b.vibe_key, wishIds: b.wish_ids, isTest: !!b.is_test }, req.admin.sub), 201);
});
export const updateStory = guard(async (req, res) => {
  const b = req.body ?? {};
  return send(res, await svc.updateStory(req.params.id, { internalTitle: b.internal_title, vibeKey: b.vibe_key, wishIds: b.wish_ids }, req.admin.sub));
});
export const saveContent = guard(async (req, res) => send(res, await svc.saveContent(req.params.id, req.params.locale, req.body ?? {}, req.admin.sub)));
export const transition = guard(async (req, res) => send(res, await svc.transitionContent(req.params.id, req.params.locale, req.params.action, req.admin.sub)));
export const importStories = guard(async (req, res) => send(res, await svc.importRows(req.body?.rows, { apply: !!req.body?.apply }, req.admin.sub)));
export const listTogetherReview = guard(async (req, res) => res.status(200).json({ gifts: await svc.listTogetherReview({ filter: req.query.filter || 'not_sure' }) }));
export const verifyTogether = guard(async (req, res) => send(res, await svc.setTogetherVerified(req.params.giftId, true, req.admin.sub)));
export const unverifyTogether = guard(async (req, res) => send(res, await svc.setTogetherVerified(req.params.giftId, false, req.admin.sub)));
