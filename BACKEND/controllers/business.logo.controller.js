/**
 * #3 (24 Nov 2026): Store Page logo - business side (upload for review, withdraw / remove) and Admin side (queue, approve / reject,
 * set / replace / remove directly). Rules live in services/business.logo.service.js; files use the existing location-images storage.
 */
import * as logoService from '../services/business.logo.service.js';
import * as profileService from '../services/business.profile.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';
import { validateImageFile } from '../lib/imageValidation.js';
import { ACTOR_TYPE } from '../constants/auditEvents.js';

const ROLE_ACTOR = { owner: ACTOR_TYPE.BUSINESS_OWNER, manager: ACTOR_TYPE.BUSINESS_MANAGER, staff: ACTOR_TYPE.BUSINESS_STAFF };
const businessActor = (req) => ({ actorId: req.partner.profileId, actorType: ROLE_ACTOR[req.partner.role] ?? ACTOR_TYPE.BUSINESS_OWNER });

const sendError = (res, next, err) => (err?.status ? res.status(err.status).json({ error: err.message, code: err.code }) : next(err));

/** Remove replaced / rejected logo files of THIS location from storage (never another location's file); failures are only logged. */
async function cleanup(locationId, urls) {
  for (const url of urls.filter(Boolean)) {
    if (!String(url).includes(`/location-images/${locationId}/`)) continue;
    try { await deleteLocationImage(url); } catch (e) { console.error('[logo] could not delete old file:', e.message); }
  }
}

async function ownedLocation(req, res) {
  const location = await profileService.assertOwnedLocation(req.params.locationId, req.partner.partnerId);
  if (!location) { res.status(404).json({ error: 'Location not found' }); return null; }
  return location;
}

// ─── Business ────────────────────────────────────────────────────────────────

export const getBusinessLogo = async (req, res, next) => {
  try {
    if (!(await ownedLocation(req, res))) return;
    res.json(await logoService.getLogo(req.params.locationId));
  } catch (err) { sendError(res, next, err); }
};

export const uploadBusinessLogo = async (req, res, next) => {
  try {
    if (!(await ownedLocation(req, res))) return;
    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.message, code: check.code });
    const url = await uploadLocationImage(req.params.locationId, req.file.buffer, check.mimeType);
    const { state, replacedPendingUrl } = await logoService.submitLogo(req.params.locationId, url, businessActor(req));
    await cleanup(req.params.locationId, [replacedPendingUrl]);
    res.status(200).json(state);
  } catch (err) { sendError(res, next, err); }
};

export const deleteBusinessLogo = async (req, res, next) => {
  try {
    if (!(await ownedLocation(req, res))) return;
    const which = req.query.which === 'live' ? 'live' : 'pending';
    const { state, removedUrl } = await logoService.removeLogo(req.params.locationId, which, businessActor(req));
    await cleanup(req.params.locationId, [removedUrl]);
    res.json(state);
  } catch (err) { sendError(res, next, err); }
};

// ─── Admin ───────────────────────────────────────────────────────────────────

export const adminListPending = async (_req, res, next) => {
  try { res.json(await logoService.listPendingLogos()); } catch (err) { sendError(res, next, err); }
};

export const adminGetLogo = async (req, res, next) => {
  try { res.json(await logoService.getLogo(req.params.id)); } catch (err) { sendError(res, next, err); }
};

export const adminReviewLogo = async (req, res, next) => {
  try {
    const { state, replacedLiveUrl, rejectedUrl } = await logoService.reviewLogo(req.params.id, { decision: req.body?.decision, note: req.body?.note }, { adminId: req.admin.sub });
    await cleanup(req.params.id, [replacedLiveUrl, rejectedUrl]);
    res.json(state);
  } catch (err) { sendError(res, next, err); }
};

export const adminUploadLogo = async (req, res, next) => {
  try {
    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.message, code: check.code });
    await logoService.getLogo(req.params.id); // 404 / 503 before anything is stored
    const url = await uploadLocationImage(req.params.id, req.file.buffer, check.mimeType);
    const { state, replacedUrls } = await logoService.adminSetLogo(req.params.id, url, { adminId: req.admin.sub });
    await cleanup(req.params.id, replacedUrls);
    res.json(state);
  } catch (err) { sendError(res, next, err); }
};

export const adminRemoveLogo = async (req, res, next) => {
  try {
    const { state, replacedUrls } = await logoService.adminSetLogo(req.params.id, null, { adminId: req.admin.sub });
    await cleanup(req.params.id, replacedUrls);
    res.json(state);
  } catch (err) { sendError(res, next, err); }
};
