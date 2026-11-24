/**
 * services/vendor.claims.service.js
 *
 * Partner/vendor access is gated by dashboard_token (no login required).
 * Returns partner's locations + claims grouped by pending/today/history.
 * Optionally filtered by location_id for the per-location tab view.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { CLAIM_EXPIRY_MINUTES } from '../constants/claims.js';
import { recordValidActivity } from './engagement.service.js';
import { ACTIVITY_SOURCE } from '../constants/engagement.js';

const PAGE_SIZE = 50;

const CLAIM_FIELDS =
  'id, deal_id, pass_id, deal_title, deal_type, location_name, location_id, customer_name, pass_type, pass_public_id, status, created_at, resolved_at';

// ─── Resolve partner by dashboard_token ───────────────────────────────────────

async function getPartnerByToken(dashboard_token) {
  const { data, error } = await supabaseAdmin
    .from('partners')
    .select('id, name')
    .eq('dashboard_token', dashboard_token)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// ─── Get partner's active locations ──────────────────────────────────────────

async function getPartnerLocations(partner_id) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, city:cities(name)')
    .eq('partner_id', partner_id)
    .eq('active', true)
    .order('name', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((loc) => ({ ...loc, city: loc.city?.name ?? null }));
}

// ─── Attach each claim's deal details (image, validity, min spend, etc.) ─────
// claims.deal_id has no FK (see migration note above), so PostgREST can't embed
// deals(...) directly — fetch the details in one extra query and merge them in
// by id instead. Deal fields are denormalized onto the claim as deal_* so the
// vendor UI doesn't need a second lookup for benefit terms/conditions.

async function attachDealDetails(claimLists) {
  const dealIds = [...new Set(
    claimLists.flatMap((list) => list.map((c) => c.deal_id).filter(Boolean))
  )];
  if (!dealIds.length) return;

  const { data: deals, error } = await supabaseAdmin
    .from('deals')
    .select('id, image_url, valid_when, spend_threshold, usage_limit_type, terms')
    .in('id', dealIds);

  if (error) throw error;

  const dealById = new Map((deals ?? []).map((d) => [d.id, d]));
  for (const list of claimLists) {
    for (const claim of list) {
      const deal = dealById.get(claim.deal_id);
      claim.deal_image = deal?.image_url ?? null;
      claim.deal_valid_when = deal?.valid_when ?? null;
      claim.deal_min_spend = deal?.spend_threshold ?? null;
      claim.deal_usage_limit_type = deal?.usage_limit_type ?? null;
      claim.deal_terms = deal?.terms ?? null;
    }
  }
}

// ─── Attach each pending claim's derived expiry timestamp ─────────────────────
// claims has no expires_at column — the expireClaims job (see
// jobs/expireClaims.js) marks a pending claim 'expired' once it's older than
// CLAIM_EXPIRY_MINUTES, so that's the authoritative rule to expose here too.

function attachClaimExpiry(claimLists) {
  for (const list of claimLists) {
    for (const claim of list) {
      claim.expires_at = claim.status === 'pending'
        ? new Date(new Date(claim.created_at).getTime() + CLAIM_EXPIRY_MINUTES * 60 * 1000).toISOString()
        : null;
    }
  }
}

// ─── Attach each claim's pass valid-until date ────────────────────────────────
// passes.expiration_date is computed once at purchase/activation time and is
// the authoritative valid-until date — no need to re-derive it from pass_type.

async function attachPassValidUntil(claimLists) {
  const passIds = [...new Set(
    claimLists.flatMap((list) => list.map((c) => c.pass_id).filter(Boolean))
  )];
  if (!passIds.length) return;

  const { data: passes, error } = await supabaseAdmin
    .from('passes')
    .select('id, expiration_date')
    .in('id', passIds);

  if (error) throw error;

  const expirationById = new Map((passes ?? []).map((p) => [p.id, p.expiration_date]));
  for (const list of claimLists) {
    for (const claim of list) {
      claim.pass_valid_until = expirationById.get(claim.pass_id) ?? null;
    }
  }
}

// ─── Get claims for this partner ──────────────────────────────────────────────

export async function getVendorClaims(dashboard_token, { date_filter, location_id } = {}) {
  const partner = await getPartnerByToken(dashboard_token);
  if (!partner) return null;

  const [locations] = await Promise.all([getPartnerLocations(partner.id)]);

  const baseQuery = (q) => {
    q = q.eq('vendor_id', partner.id);
    if (location_id) q = q.eq('location_id', location_id);
    return q;
  };

  // Pending (all time)
  const { data: pending, error: pendingErr } = await baseQuery(
    supabaseAdmin.from('claims').select(CLAIM_FIELDS).eq('status', 'pending')
  ).order('created_at', { ascending: false });

  if (pendingErr) throw pendingErr;

  // Today's resolved
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const { data: todayResolved, error: todayErr } = await baseQuery(
    supabaseAdmin.from('claims').select(CLAIM_FIELDS).in('status', ['accepted', 'rejected', 'expired'])
  )
    .gte('resolved_at', todayStart.toISOString())
    .order('resolved_at', { ascending: false });

  if (todayErr) throw todayErr;

  // History — past resolved with optional date filter (includes expired)
  let historyQuery = baseQuery(
    supabaseAdmin.from('claims').select(CLAIM_FIELDS).in('status', ['accepted', 'rejected', 'expired'])
  )
    .lt('resolved_at', todayStart.toISOString())
    .order('resolved_at', { ascending: false })
    .limit(PAGE_SIZE);

  if (date_filter) {
    const dayStart = new Date(date_filter);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date_filter);
    dayEnd.setHours(23, 59, 59, 999);
    historyQuery = historyQuery
      .gte('resolved_at', dayStart.toISOString())
      .lte('resolved_at', dayEnd.toISOString());
  }

  const { data: history, error: historyErr } = await historyQuery;
  if (historyErr) throw historyErr;

  const claimLists = [pending ?? [], todayResolved ?? [], history ?? []];
  attachClaimExpiry(claimLists);
  await Promise.all([attachDealDetails(claimLists), attachPassValidUntil(claimLists)]);

  return {
    partner:      { id: partner.id, name: partner.name },
    locations,
    pending:      pending       ?? [],
    todayResolved: todayResolved ?? [],
    history:      history        ?? [],
  };
}

// ─── Resolve a claim ──────────────────────────────────────────────────────────

async function resolveClaim(dashboard_token, claim_id, status, table_number) {
  const partner = await getPartnerByToken(dashboard_token);
  if (!partner) return null;

  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('claims')
    .select('id, status, vendor_id, customer_id, location_id, deal_title, location_name')
    .eq('id', claim_id)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing)                      return { error: 'not_found' };
  if (existing.vendor_id !== partner.id) return { error: 'forbidden' };
  if (existing.status !== 'pending')  return { error: 'already_resolved' };

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('claims')
    .update({ status, resolved_at: new Date().toISOString() })
    .eq('id', claim_id)
    .select('id, status, resolved_at')
    .single();

  if (updateErr) throw updateErr;

  if (existing.customer_id) {
    const isAccepted = status === 'accepted';
    const note = typeof table_number === 'string' ? table_number.trim() : '';
    const description = `${existing.deal_title} at ${existing.location_name ?? 'venue'}` +
      (note ? ` — ${note}` : '');
    createActivity({
      customerId:  existing.customer_id,
      type:        isAccepted ? ACTIVITY_TYPE.BENEFIT_ACCEPTED : ACTIVITY_TYPE.BENEFIT_REJECTED,
      title:       isAccepted ? 'Benefit confirmed' : 'Benefit request declined',
      description,
      metadata:    { claim_id: existing.id, table_number: note || null },
    });

    // Member x Location engagement engine (Module D) — a vendor-accepted
    // claim is a verified 'redemption' activity. Fire-and-forget, silent on
    // error — never blocks the resolve response. Idempotent alongside
    // business.claims.service.js's own call for the same claim id (unique
    // constraint on source+source_ref_id) in case both dashboards are ever
    // live at once.
    if (status === 'accepted' && existing.location_id) {
      recordValidActivity({
        customerId: existing.customer_id,
        locationId: existing.location_id,
        source: ACTIVITY_SOURCE.REDEMPTION,
        sourceRefId: existing.id,
        occurredAt: updated.resolved_at,
      }).catch((err) => {
        console.error('[vendor.claims] recordValidActivity error (silent):', err.message);
      });
    }
  }

  return { claim: updated };
}

export const acceptClaim = (token, id, tableNumber) => resolveClaim(token, id, 'accepted', tableNumber);
export const rejectClaim = (token, id, tableNumber) => resolveClaim(token, id, 'rejected', tableNumber);
