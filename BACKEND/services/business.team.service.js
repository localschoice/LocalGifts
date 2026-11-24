/**
 * services/business.team.service.js
 *
 * Business OS Team & Access — lets a partner Owner invite additional
 * logins (Manager / Staff, with Staff scoped by one or more permission
 * templates) to their own `partners` row. Mirrors the shape of the
 * existing owner-invite flow (admin.partners.service.js +
 * business.auth.service.js) but partner-initiated instead of admin-initiated.
 *
 * The Owner is never stored as a partner_members row — listTeam() derives
 * it from `partners` itself, which is also what makes "the last Owner
 * can't be removed" true by construction: no route here can ever touch it.
 */

import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  PERMISSION_TEMPLATES,
  PERMISSION_TEMPLATE_KEYS,
  MANAGER_PERMISSIONS_LABEL,
  BASE_ROLES,
} from '../constants/teamPermissions.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, actorTypeFromPartnerRole } from '../constants/auditEvents.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

function permissionSummary(baseRole, permissionTemplates) {
  if (baseRole === 'owner') return 'All permissions';
  if (baseRole === 'manager') return MANAGER_PERMISSIONS_LABEL;
  return (permissionTemplates ?? [])
    .map((key) => PERMISSION_TEMPLATES[key]?.label ?? key)
    .join(' + ') || 'No permissions assigned';
}

function validateInvitePayload({ name, email, base_role, permission_templates }) {
  if (!name || typeof name !== 'string' || !name.trim()) {
    throw serviceError('invalid_name', 'Name is required', 400);
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw serviceError('invalid_email', 'A valid email address is required', 400);
  }
  if (!BASE_ROLES.includes(base_role)) {
    throw serviceError('invalid_base_role', `base_role must be one of: ${BASE_ROLES.join(', ')}`, 400);
  }
  const templates = base_role === 'staff' ? (permission_templates ?? []) : [];
  if (base_role === 'staff') {
    if (!Array.isArray(templates) || templates.length === 0) {
      throw serviceError('templates_required', 'Staff members need at least one permission template', 400);
    }
    if (templates.some((t) => !PERMISSION_TEMPLATE_KEYS.includes(t))) {
      throw serviceError('invalid_template', `permission_templates must be a subset of: ${PERMISSION_TEMPLATE_KEYS.join(', ')}`, 400);
    }
  }
  return { name: name.trim(), email: email.trim().toLowerCase(), base_role, permission_templates: templates };
}

// ─── Identity collisions ────────────────────────────────────────────────────
// A profile can only be linked to one partner at a time — requirePartnerAuth
// resolves req.partner to exactly one partnerId per profile, so an email
// already tied to another business (as Owner or as an active/invited member)
// must be rejected rather than silently re-linked. Exported for reuse by
// business.auth.service.js#acceptPartnerInvite, which has the same gap.

export async function assertEmailNotLinkedToAnotherPartner(email, { excludePartnerId } = {}) {
  const normalized = email.trim().toLowerCase();

  const [{ data: ownerPartner, error: ownerErr }, { data: memberRows, error: memberErr }] = await Promise.all([
    supabaseAdmin
      .from('partners')
      .select('id')
      .ilike('email', normalized)
      .neq('id', excludePartnerId ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle(),
    supabaseAdmin
      .from('partner_members')
      .select('id, partner_id')
      .ilike('email', normalized)
      .neq('status', 'removed'),
  ]);

  if (ownerErr) throw ownerErr;
  if (memberErr) throw memberErr;

  if (ownerPartner) {
    throw serviceError('EMAIL_ALREADY_LINKED', 'This email is already linked to another business account', 409);
  }
  const linkedElsewhere = (memberRows ?? []).some((m) => m.partner_id !== excludePartnerId);
  if (linkedElsewhere) {
    throw serviceError('EMAIL_ALREADY_LINKED', 'This email is already linked to another business account', 409);
  }
}

// ─── List ───────────────────────────────────────────────────────────────────

export async function listTeam(partnerId) {
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, active')
    .eq('id', partnerId)
    .maybeSingle();

  if (partnerErr) throw partnerErr;
  if (!partner) throw serviceError('partner_not_found', 'Partner not found', 404);

  const { data: memberRows, error: membersErr } = await supabaseAdmin
    .from('partner_members')
    .select('id, name, email, base_role, permission_templates, refund_permission, status, created_at')
    .eq('partner_id', partnerId)
    .neq('status', 'removed')
    .order('created_at', { ascending: true });

  if (membersErr) throw membersErr;

  const ownerRow = {
    id: 'owner',
    name: partner.name,
    email: partner.email,
    base_role: 'owner',
    permission_templates: [],
    refund_permission: true, // Owners always have refund access, unconditionally — see requirePartnerAuth.js
    permission_summary: permissionSummary('owner'),
    status: partner.active ? 'active' : 'removed',
    editable: false,
  };

  const members = (memberRows ?? []).map((m) => ({
    ...m,
    permission_summary: permissionSummary(m.base_role, m.permission_templates),
    editable: true,
  }));

  return { members: [ownerRow, ...members] };
}

// ─── Invite ─────────────────────────────────────────────────────────────────

export async function inviteMember(partnerId, invitedByProfileId, payload, invitedByRole) {
  const { name, email, base_role, permission_templates } = validateInvitePayload(payload);

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, locale')
    .eq('id', partnerId)
    .maybeSingle();

  if (partnerErr) throw partnerErr;
  if (!partner) throw serviceError('partner_not_found', 'Partner not found', 404);

  if (email === partner.email.trim().toLowerCase()) {
    throw serviceError('OWNER_EMAIL', "This is the business owner's own email", 409);
  }

  await assertEmailNotLinkedToAnotherPartner(email, { excludePartnerId: partnerId });

  const { data: member, error: insertErr } = await supabaseAdmin
    .from('partner_members')
    .insert({
      partner_id: partnerId,
      name,
      email,
      base_role,
      permission_templates,
      status: 'invited',
      invited_by: invitedByProfileId,
    })
    .select('id, name, email, base_role, permission_templates, status, created_at')
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      throw serviceError('DUPLICATE_INVITE', 'This email already has a pending or active invite for this business', 409);
    }
    throw insertErr;
  }

  await issueInviteAndSend(member, partner);

  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.TEAM_MEMBER,
    entityId: member.id,
    action: AUDIT_ACTION.TEAM_MEMBER_INVITED,
    actorId: invitedByProfileId,
    actorType: actorTypeFromPartnerRole(invitedByRole),
    metadata: { email, base_role, permission_templates },
  });

  return { ...member, permission_summary: permissionSummary(member.base_role, member.permission_templates), editable: true };
}

async function issueInviteAndSend(member, partner) {
  const { sendTeamInviteEmail } = await import('../lib/email.js');

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();

  const { error: inviteError } = await supabaseAdmin
    .from('partner_member_invites')
    .insert({ member_id: member.id, token_hash: tokenHash, expires_at: expiresAt });

  if (inviteError) throw inviteError;

  const adminAppUrl = process.env.ADMIN_APP_URL || 'http://localhost:3000';
  const inviteLink = `${adminAppUrl}/business/set-password?token=${token}`;
  const roleLabel = member.base_role === 'manager' ? 'Manager' : 'Staff';

  // Awaited — same serverless "fire-and-forget doesn't actually fire" fix
  // as the auth verification emails (customer.auth.service.js's own
  // updated comment has the full writeup). This one carries an EXPIRING
  // invite token (`expiresAt` above), so the exact same "arrives late,
  // sometimes after expiry" risk applied here too, not just to signup.
  // A mail failure still doesn't roll back the invite itself — only the
  // send is awaited, not turned into a hard failure.
  try {
    await sendTeamInviteEmail({ to: member.email, name: member.name, businessName: partner.name, roleLabel, inviteLink, locale: partner.locale });
  } catch (err) {
    console.error('[business.team.service] invite email failed:', err);
  }
}

// ─── Resend invite ──────────────────────────────────────────────────────────

export async function resendInvite(memberId, partnerId) {
  const { data: member, error } = await supabaseAdmin
    .from('partner_members')
    .select('id, name, email, base_role, status, partner_id')
    .eq('id', memberId)
    .maybeSingle();

  if (error) throw error;
  if (!member || member.partner_id !== partnerId) {
    throw serviceError('member_not_found', 'Team member not found', 404);
  }
  if (member.status !== 'invited') {
    throw serviceError('not_pending', 'Only a pending invite can be resent', 409);
  }

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, locale')
    .eq('id', partnerId)
    .maybeSingle();

  if (partnerErr) throw partnerErr;

  // Supersede any still-unused prior tokens so an old emailed link stops working.
  const { error: expireErr } = await supabaseAdmin
    .from('partner_member_invites')
    .update({ used_at: new Date().toISOString() })
    .eq('member_id', memberId)
    .is('used_at', null);

  if (expireErr) throw expireErr;

  await issueInviteAndSend(member, partner);

  return { message: 'Invite email sent' };
}

// ─── Update role / permission templates ────────────────────────────────────

export async function updateMember(memberId, partnerId, payload, actor) {
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('partner_members')
    .select('id, partner_id, status, base_role, permission_templates, refund_permission')
    .eq('id', memberId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing || existing.partner_id !== partnerId) {
    throw serviceError('member_not_found', 'Team member not found', 404);
  }
  if (existing.status === 'removed') {
    throw serviceError('member_removed', 'This team member has been removed', 409);
  }

  const base_role = payload?.base_role;
  const permission_templates = payload?.permission_templates;
  if (!BASE_ROLES.includes(base_role)) {
    throw serviceError('invalid_base_role', `base_role must be one of: ${BASE_ROLES.join(', ')}`, 400);
  }
  const templates = base_role === 'staff' ? (permission_templates ?? []) : [];
  if (base_role === 'staff') {
    if (!Array.isArray(templates) || templates.length === 0) {
      throw serviceError('templates_required', 'Staff members need at least one permission template', 400);
    }
    if (templates.some((t) => !PERMISSION_TEMPLATE_KEYS.includes(t))) {
      throw serviceError('invalid_template', `permission_templates must be a subset of: ${PERMISSION_TEMPLATE_KEYS.join(', ')}`, 400);
    }
  }

  // refund_permission (Phase 3, TASK 7) — a field on the user record
  // itself per spec §5, not a permission_templates entry; only meaningful
  // for a Manager (role table: Owner always Yes, unconditionally, no flag
  // needed; Staff always No). Same "forced off for the wrong role" pattern
  // permission_templates above already uses for non-Staff roles.
  const refund_permission = base_role === 'manager' ? !!payload?.refund_permission : false;

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('partner_members')
    .update({ base_role, permission_templates: templates, refund_permission, updated_at: new Date().toISOString() })
    .eq('id', memberId)
    .select('id, name, email, base_role, permission_templates, refund_permission, status, created_at')
    .single();

  if (updateErr) throw updateErr;

  if (actor) {
    await logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.TEAM_MEMBER,
      entityId: memberId,
      action: AUDIT_ACTION.TEAM_MEMBER_UPDATED,
      actorId: actor.actorId,
      actorType: actorTypeFromPartnerRole(actor.role),
      metadata: {
        before: { base_role: existing.base_role, permission_templates: existing.permission_templates, refund_permission: existing.refund_permission },
        after: { base_role, permission_templates: templates, refund_permission },
      },
    });
  }

  return { ...updated, permission_summary: permissionSummary(updated.base_role, updated.permission_templates), editable: true };
}

// ─── Remove ─────────────────────────────────────────────────────────────────

export async function removeMember(memberId, partnerId, actor) {
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('partner_members')
    .select('id, partner_id, status, base_role, email')
    .eq('id', memberId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing || existing.partner_id !== partnerId) {
    throw serviceError('member_not_found', 'Team member not found', 404);
  }
  if (existing.status === 'removed') {
    return { id: memberId, status: 'removed' };
  }

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('partner_members')
    .update({ status: 'removed', updated_at: new Date().toISOString() })
    .eq('id', memberId)
    .select('id, status')
    .single();

  if (updateErr) throw updateErr;

  if (actor) {
    await logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.TEAM_MEMBER,
      entityId: memberId,
      action: AUDIT_ACTION.TEAM_MEMBER_REMOVED,
      actorId: actor.actorId,
      actorType: actorTypeFromPartnerRole(actor.role),
      metadata: { email: existing.email, base_role: existing.base_role },
    });
  }

  return updated;
}

// ─── Accept invite (team-member half of POST /api/business/accept-invite) ──
// Mirrors business.auth.service.js#acceptPartnerInvite: link-or-create the
// Supabase Auth identity by email, grant the 'partner' role, then activate
// the partner_members row (instead of partners.profile_id).

export async function acceptTeamInvite({ token, password }) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const { data: invite, error: inviteError } = await supabaseAdmin
    .from('partner_member_invites')
    .select('id, member_id, expires_at, used_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (inviteError) throw inviteError;
  if (!invite || invite.used_at || new Date(invite.expires_at) < new Date()) {
    throw serviceError('INVALID_OR_EXPIRED', 'Invite token is invalid or expired', 410);
  }

  const { data: member, error: memberError } = await supabaseAdmin
    .from('partner_members')
    .select('id, partner_id, name, email, status')
    .eq('id', invite.member_id)
    .maybeSingle();

  if (memberError) throw memberError;
  if (!member) throw serviceError('INVALID_OR_EXPIRED', 'Team member not found', 410);

  // Closes the invite→accept race: the email may have been linked to a
  // different (or this) partner as Owner/member in the meantime.
  await assertEmailNotLinkedToAnotherPartner(member.email, { excludePartnerId: member.partner_id });

  const { data: existingProfile, error: profileLookupError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('email', member.email)
    .maybeSingle();

  if (profileLookupError) throw profileLookupError;

  let profileId;

  if (existingProfile) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(existingProfile.id, { password });
    if (error) throw error;
    profileId = existingProfile.id;
  } else {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: member.email,
      password,
      email_confirm: true,
      user_metadata: { name: member.name },
    });
    if (error) throw error;
    profileId = data.user.id;

    const { error: insertError } = await supabaseAdmin
      .from('profiles')
      .insert({ id: profileId, name: member.name, email: member.email, locale: 'en' });

    if (insertError) {
      await supabaseAdmin.auth.admin.deleteUser(profileId);
      throw insertError;
    }
  }

  const { error: roleError } = await supabaseAdmin
    .from('profile_roles')
    .upsert({ profile_id: profileId, role: 'partner' }, { onConflict: 'profile_id,role' });

  if (roleError) throw roleError;

  const { error: memberUpdateError } = await supabaseAdmin
    .from('partner_members')
    .update({ profile_id: profileId, status: 'active' })
    .eq('id', member.id);

  if (memberUpdateError) throw memberUpdateError;

  const { error: markUsedError } = await supabaseAdmin
    .from('partner_member_invites')
    .update({ used_at: new Date().toISOString() })
    .eq('id', invite.id);

  if (markUsedError) throw markUsedError;

  return { partnerId: member.partner_id, profileId };
}
