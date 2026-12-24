/**
 * LocalGifts for Kids, phase 0: public status (entry link + Kids Home fallback) and the Admin switch, regions and review queue.
 * Rules live in services/kids.service.js.
 */
import {
  getKidsStatus, getKidsSettings, saveKidsSettings, getKidsRegions, setRegionKidsMode,
  listKidsReviewQueue, saveKidsReview, getKidsReview,
} from '../services/kids.service.js';
import { childProfilesAvailable } from '../services/kids.childSession.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (res, where, err) => {
  console.error(`[kids] ${where} error:`, err);
  return res.status(500).json({ error: 'Internal server error' });
};
const send = (res, result) => (result.error ? res.status(result.status ?? 400).json({ error: result.error }) : res.status(200).json(result.data));

// ── public ───────────────────────────────────────────────────────────────────

/** GET /api/lg/kids/status?area_id= */
export async function getStatus(req, res) {
  try {
    const areaId = UUID_RE.test(req.query.area_id ?? '') ? req.query.area_id : null;
    res.set('Cache-Control', 'no-store');
    const status = await getKidsStatus({ areaId });
    // Phase 2: child profiles / child mode only when Kids is on AND env KIDS_CHILD_PROFILES_ENABLED=1 AND migration 273 exists.
    return res.status(200).json({ ...status, child_profiles: status.enabled ? await childProfilesAvailable() : false });
  } catch (err) { return fail(res, 'getStatus', err); }
}

// ── Admin ────────────────────────────────────────────────────────────────────

export async function getSettings(req, res) {
  try { return res.status(200).json(await getKidsRegions(await getKidsSettings())); } catch (err) { return fail(res, 'getSettings', err); }
}

export async function putSettings(req, res) {
  try { return send(res, await saveKidsSettings(req.body ?? {}, req.admin)); } catch (err) { return fail(res, 'putSettings', err); }
}

export async function patchRegion(req, res) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'invalid_id' });
    return send(res, await setRegionKidsMode(req.params.id, req.body?.kids_mode, req.admin));
  } catch (err) { return fail(res, 'patchRegion', err); }
}

export async function getReviewQueue(req, res) {
  try { return send(res, await listKidsReviewQueue({ status: req.query.status ?? 'suggested' })); } catch (err) { return fail(res, 'getReviewQueue', err); }
}

export async function getGiftReview(req, res) {
  try {
    if (!UUID_RE.test(req.params.giftId)) return res.status(400).json({ error: 'invalid_id' });
    return res.status(200).json({ review: await getKidsReview(req.params.giftId) });
  } catch (err) { return fail(res, 'getGiftReview', err); }
}

export async function putGiftReview(req, res) {
  try {
    if (!UUID_RE.test(req.params.giftId)) return res.status(400).json({ error: 'invalid_id' });
    return send(res, await saveKidsReview(req.params.giftId, req.body ?? {}, req.admin));
  } catch (err) { return fail(res, 'putGiftReview', err); }
}
