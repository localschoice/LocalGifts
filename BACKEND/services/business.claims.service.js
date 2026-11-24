/**
 * services/business.claims.service.js
 *
 * Business OS Claims — physical QR benefit verification for a partner's
 * location. Ownership resolved via partnerId (claims.vendor_id is the
 * partner's own id), mirroring the ownership pattern order.service.js uses
 * for the Orders board. Query/attach logic ported from
 * vendor.claims.service.js — the old dashboard_token-gated vendor dashboard
 * this replaces for Business OS.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { CLAIM_EXPIRY_MINUTES } from '../constants/claims.js';
import { recordValidActivity } from './engagement.service.js';
import { ACTIVITY_SOURCE } from '../constants/engagement.js';

const LIST_LIMIT = 200;

const CLAIM_FIELDS =
  'id, deal_id, pass_id, deal_title, deal_type, location_id, location_name, customer_id, customer_name, pass_type, pass_public_id, status, created_at, resolved_at';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

async function assertLocationOwnership(locationId, partnerId) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .select('id, partner_id')
    .eq('id', locationId)
    .maybeSingle();

  if (error) throw error;
  if (!location || location.partner_id !== partnerId) {
    throw serviceError('location_not_found', 'Location not found', 404);
  }
}

// ─── Attach each claim's deal details (image, validity, min spend, etc.) ─────
// claims.deal_id has no FK (see migration note in claims.sql), so PostgREST
// can't embed deals(...) directly — fetch the details in one extra query and
// merge them in by id. Deal fields are denormalized onto the claim as
// deal_* so the detail panel doesn't need a second lookup for benefit terms.

async function attachDealDetails(claims) {
  const dealIds = [...new Set(claims.map((c) => c.deal_id).filter(Boolean))];
  if (!dealIds.length) return;

  const { data: deals, error } = await supabaseAdmin
    .from('deals')
    .select('id, image_url, valid_when, spend_threshold, usage_limit_type, terms')
    .in('id', dealIds);

  if (error) throw error;

  const dealById = new Map((deals ?? []).map((d) => [d.id, d]));
  for (const claim of claims) {
    const deal = dealById.get(claim.deal_id);
    claim.deal_image = deal?.image_url ?? null;
    claim.deal_valid_when = deal?.valid_when ?? null;
    claim.deal_min_spend = deal?.spend_threshold ?? null;
    claim.deal_usage_limit_type = deal?.usage_limit_type ?? null;
    claim.deal_terms = deal?.terms ?? null;
  }
}

// ─── Attach each pending claim's derived expiry timestamp ─────────────────────
// claims has no expires_at column — the expireClaims job (jobs/expireClaims.js)
// marks a pending claim 'expired' once it's older than CLAIM_EXPIRY_MINUTES,
// so that's the authoritative rule to expose here too.

function attachClaimExpiry(claims) {
  for (const claim of claims) {
    claim.expires_at = claim.status === 'pending'
      ? new Date(new Date(claim.created_at).getTime() + CLAIM_EXPIRY_MINUTES * 60 * 1000).toISOString()
      : null;
  }
}

// ─── Attach each claim's pass valid-until date ────────────────────────────────
// passes.expiration_date is computed once at purchase/activation time and is
// the authoritative valid-until date — no need to re-derive it from pass_type.

async function attachPassValidUntil(claims) {
  const passIds = [...new Set(claims.map((c) => c.pass_id).filter(Boolean))];
  if (!passIds.length) return;

  const { data: passes, error } = await supabaseAdmin
    .from('passes')
    .select('id, expiration_date')
    .in('id', passIds);

  if (error) throw error;

  const expirationById = new Map((passes ?? []).map((p) => [p.id, p.expiration_date]));
  for (const claim of claims) {
    claim.pass_valid_until = expirationById.get(claim.pass_id) ?? null;
  }
}

/**
 * GET /api/business/locations/:locationId/claims — every claim at this
 * location (all statuses), newest first. The Claims page groups these by
 * status into its Pending/Accepted/Declined/Expired tabs and applies the
 * member/benefit search filter client-side.
 */
export async function listClaimsForLocation(locationId, partnerId) {
  await assertLocationOwnership(locationId, partnerId);

  const { data, error } = await supabaseAdmin
    .from('claims')
    .select(CLAIM_FIELDS)
    .eq('location_id', locationId)
    .order('created_at', { ascending: false })
    .limit(LIST_LIMIT);

  if (error) throw error;

  const claims = data ?? [];
  attachClaimExpiry(claims);
  await Promise.all([attachDealDetails(claims), attachPassValidUntil(claims)]);

  return { claims };
}

// ─── Resolve a claim ──────────────────────────────────────────────────────────

async function resolveClaim(claimId, partnerId, status, tableNumber) {
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('claims')
    .select('id, status, vendor_id, customer_id, location_id, deal_title, location_name')
    .eq('id', claimId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing || existing.vendor_id !== partnerId) {
    throw serviceError('claim_not_found', 'Claim not found', 404);
  }
  if (existing.status !== 'pending') {
    throw serviceError('already_resolved', 'This claim was already resolved', 409);
  }

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('claims')
    .update({ status, resolved_at: new Date().toISOString() })
    .eq('id', claimId)
    .select('id, status, resolved_at')
    .single();

  if (updateErr) throw updateErr;

  if (existing.customer_id) {
    const isAccepted = status === 'accepted';
    const note = typeof tableNumber === 'string' ? tableNumber.trim() : '';
    const description = `${existing.deal_title} at ${existing.location_name ?? 'venue'}` +
      (note ? ` — ${note}` : '');
    createActivity({
      customerId: existing.customer_id,
      type: isAccepted ? ACTIVITY_TYPE.BENEFIT_ACCEPTED : ACTIVITY_TYPE.BENEFIT_REJECTED,
      title: isAccepted ? 'Benefit confirmed' : 'Benefit request declined',
      description,
      metadata: { claim_id: existing.id, table_number: note || null },
    });

    // Member x Location engagement engine (Module D) — a vendor-accepted
    // claim is a verified 'redemption' activity. Fire-and-forget, silent on
    // error — never blocks the resolve response.
    if (status === 'accepted' && existing.location_id) {
      recordValidActivity({
        customerId: existing.customer_id,
        locationId: existing.location_id,
        source: ACTIVITY_SOURCE.REDEMPTION,
        sourceRefId: existing.id,
        occurredAt: updated.resolved_at,
      }).catch((err) => {
        console.error('[business.claims] recordValidActivity error (silent):', err.message);
      });
    }
  }

  return updated;
}

export const acceptClaim = (claimId, partnerId, tableNumber) => resolveClaim(claimId, partnerId, 'accepted', tableNumber);
export const rejectClaim = (claimId, partnerId, tableNumber) => resolveClaim(claimId, partnerId, 'rejected', tableNumber);
