/**
 * LocalGifts for Kids, phase 2: adult family endpoints (/api/lg/me/family/*, requireCustomerAuth + requireChildProfilesOn) and child
 * endpoints (/api/lg/kids/child/*, requireChildProfilesOn + requireChildSession). Rules live in services/kids.family.service.js and
 * services/kids.childSession.service.js. Errors are { error: '<code>' }.
 */
import * as family from '../services/kids.family.service.js';
import {
  ChildProfilesUnavailable, issueChildSession, revokeChildSession, createChildIntent, resolveChildIntent,
} from '../services/kids.childSession.service.js';

const langOf = (req) => (req.query?.lang === 'en' ? 'en' : 'nl');

/** Wraps a handler: service results { data, status } / { error, status }; a missing migration reads as the switch being off. */
const handle = (where, fn) => async (req, res) => {
  try {
    const result = await fn(req, res);
    if (res.headersSent) return undefined;
    if (result?.error) return res.status(result.status ?? 400).json({ error: result.error });
    return res.status(result?.status ?? 200).json(result?.data ?? { ok: true });
  } catch (err) {
    if (err instanceof ChildProfilesUnavailable) return res.status(404).json({ error: 'child_profiles_off' });
    console.error(`[kids.family] ${where} error:`, err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

const parentId = (req) => req.customer.customerId;

// ── adult ────────────────────────────────────────────────────────────────────

export const listChildren = handle('listChildren', async (req) => ({ data: { children: await family.listChildren(parentId(req)) } }));
export const createChild = handle('createChild', (req) => family.createChild(parentId(req), req.body ?? {}));
export const getChild = handle('getChild', (req) => family.getChildDetail(parentId(req), req.params.id, { lang: langOf(req) }));
export const updateChild = handle('updateChild', (req) => family.updateChild(parentId(req), req.params.id, req.body ?? {}));
export const deleteChild = handle('deleteChild', (req) => family.deleteChild(parentId(req), req.params.id));

export const createChildSession = handle('createChildSession', async (req) => {
  const owned = await family.loadOwnedChild(parentId(req), req.params.id);
  if (owned.error) return owned;
  const issued = await issueChildSession(parentId(req), owned.child.id);
  if (issued.error) return issued;
  const { id, nickname, avatar_key: avatarKey, age_band: ageBand } = owned.child;
  return { data: { token: issued.token, expires_at: issued.expires_at, child: { id, nickname, avatar_key: avatarKey, age_band: ageBand } }, status: 201 };
});

export const assignGift = handle('assignGift', (req) => family.assignGift(parentId(req), req.params.id, req.body?.instance_id));
export const unassignGift = handle('unassignGift', (req) => family.unassignGift(parentId(req), req.params.id, req.params.instanceId));
export const removeChildWish = handle('removeChildWish', (req) => family.adultRemoveWish(parentId(req), req.params.id, req.params.giftId));
export const removeChildDraft = handle('removeChildDraft', (req) => family.adultDeleteDraft(parentId(req), req.params.id, req.params.draftId));

export const resolveIntent = handle('resolveIntent', async (req) => {
  const r = await resolveChildIntent(parentId(req), req.params.id);
  return r.error ? r : { data: { path: r.path } };
});

// ── child (req.childSession = { session, child }) ────────────────────────────

const kid = (req) => req.childSession.child;

export const childMe = handle('childMe', async (req) => {
  const c = kid(req);
  return { data: {
    child: { id: c.id, nickname: c.nickname, avatar_key: c.avatar_key, age_band: c.age_band, birthday_day: c.birthday_day ?? null, birthday_month: c.birthday_month ?? null },
    expires_at: req.childSession.session.expires_at,
  } };
});

export const childEndSession = handle('childEndSession', async (req) => {
  await revokeChildSession(req.childSession.session.id);
  return { data: { ok: true } };
});

export const childWishes = handle('childWishes', async (req) => ({ data: { items: await family.listWishes(kid(req)) } }));
export const childAddWish = handle('childAddWish', (req) => family.addWish(kid(req), req.body?.gift_id));
export const childRemoveWish = handle('childRemoveWish', (req) => family.removeWish(kid(req), req.params.giftId));

export const childPlaces = handle('childPlaces', async (req) => ({ data: { items: await family.listPlacesFor(kid(req)) } }));
export const childAddPlace = handle('childAddPlace', (req) => family.addPlace(kid(req), req.body?.location_id));
export const childRemovePlace = handle('childRemovePlace', (req) => family.removePlace(kid(req), req.params.locationId));

export const childDrafts = handle('childDrafts', async (req) => ({ data: { items: await family.listDrafts(kid(req)) } }));
export const childCreateDraft = handle('childCreateDraft', (req) => family.createDraft(kid(req), req.body ?? {}));
export const childUpdateDraft = handle('childUpdateDraft', (req) => family.updateDraft(kid(req), req.params.id, req.body ?? {}));
export const childDeleteDraft = handle('childDeleteDraft', (req) => family.deleteDraft(kid(req), req.params.id));

export const childGifts = handle('childGifts', async (req) => ({ data: { items: await family.listAssignedGifts(kid(req), { lang: langOf(req) }) } }));
export const childGift = handle('childGift', async (req) => {
  const gift = await family.getAssignedGift(kid(req), req.params.instanceId, { lang: langOf(req) });
  return gift ? { data: { gift } } : { error: 'not_found', status: 404 };
});

export const childIntent = handle('childIntent', async (req) => {
  const r = await createChildIntent(req.childSession, req.body ?? {});
  return r.error ? r : { data: { intent_id: r.intent_id, expires_at: r.expires_at }, status: 201 };
});
