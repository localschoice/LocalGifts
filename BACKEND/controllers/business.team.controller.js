/**
 * controllers/business.team.controller.js
 *
 * Business OS Team & Access — invite/manage additional logins (Manager /
 * Staff) scoped to the caller's own partner. Mounted under /api/business
 * (requirePartnerAuth), matching every other Business OS resource in
 * routes/business.js.
 */

import * as businessTeamService from '../services/business.team.service.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error('[business.team] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listTeam(req, res) {
  try {
    const { partnerId } = req.partner;
    const result = await businessTeamService.listTeam(partnerId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function inviteMember(req, res) {
  try {
    const { partnerId, profileId, role } = req.partner;
    const member = await businessTeamService.inviteMember(partnerId, profileId, req.body ?? {}, role);
    return res.status(201).json({ member });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function resendInvite(req, res) {
  try {
    const { partnerId } = req.partner;
    const { memberId } = req.params;
    const result = await businessTeamService.resendInvite(memberId, partnerId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateMember(req, res) {
  try {
    const { partnerId, profileId, role } = req.partner;
    const { memberId } = req.params;
    const member = await businessTeamService.updateMember(memberId, partnerId, req.body ?? {}, { actorId: profileId, role });
    return res.status(200).json({ member });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function removeMember(req, res) {
  try {
    const { partnerId, profileId, role } = req.partner;
    const { memberId } = req.params;
    const result = await businessTeamService.removeMember(memberId, partnerId, { actorId: profileId, role });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}
