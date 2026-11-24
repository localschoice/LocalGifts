/**
 * services/claim.service.js
 *
 * Data layer for the customer-initiated benefit claim flow.
 */

import { randomUUID } from 'crypto';
import { toZonedTime } from 'date-fns-tz';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';

const TIMEZONE = 'Europe/Amsterdam';

// ─── Resolve location by scan_token ──────────────────────────────────────────

export async function getClaimLocation(scan_token) {
  const now = new Date().toISOString();

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .select('id, name, city:cities(name), partner_id, active, partners(name)')
    .eq('scan_token', scan_token)
    .maybeSingle();

  if (locErr) throw locErr;
  if (!location) return null;

  // Fetch active in-window deals for this location
  const { data: deals } = await supabaseAdmin
    .from('deals')
    .select('id, title_en, title_nl, title, deal_type, benefit, benefit_type, benefit_value, checkpoints, visibility, action_type, usage_limit_type, image_url')
    .eq('location_id', location.id)
    .eq('active', true)
    .eq('action_type', 'scan')
    .or(`start_date.is.null,start_date.lte.${now}`)
    .or(`end_date.is.null,end_date.gte.${now}`)
    .order('sort_order', { ascending: true })
    .order('position', { ascending: true });

  return {
    id:           location.id,
    name:         location.name,
    city:         location.city?.name ?? null,
    partner_id:   location.partner_id   ?? null,
    partner_name: location.partners?.name ?? null,
    active:       location.active ?? true,
    deals: (deals ?? []).map((d) => ({
      id:              d.id,
      title:           d.title_en ?? d.title_nl ?? d.title ?? 'Benefit',
      deal_type:       d.deal_type,
      benefit:         d.benefit,
      benefit_type:    d.benefit_type,
      benefit_value:   d.benefit_value,
      checkpoints:     d.checkpoints,
      visibility:      d.visibility ?? 'public',
      usage_limit_type: d.usage_limit_type ?? 'once',
      image_url:       d.image_url ?? null,
    })),
  };
}

// ─── Resolve a specific deal by id, regardless of active/date-window state ──
// Used by the claim-creation flow so it can distinguish *why* a deal is
// unusable (inactive vs. out-of-window vs. not-at-this-location) instead of
// silently treating them all as "not found".

export async function getDealById(deal_id, location_id) {
  const { data: deal, error } = await supabaseAdmin
    .from('deals')
    .select('id, location_id, title_en, title_nl, title, deal_type, benefit, benefit_type, benefit_value, active, start_date, end_date, valid_days, valid_time_start, valid_time_end, action_type, usage_limit_type')
    .eq('id', deal_id)
    .eq('location_id', location_id)
    .maybeSingle();

  if (error) throw error;
  return deal;
}

// ─── Check whether "now" falls within a deal's valid_days/time window ───────

export function isWithinValidWindow(deal, now = new Date()) {
  if (Array.isArray(deal.valid_days) && deal.valid_days.length > 0) {
    const weekday = now
      .toLocaleDateString('en-US', { weekday: 'long', timeZone: TIMEZONE })
      .toLowerCase();
    if (!deal.valid_days.map((d) => d.toLowerCase()).includes(weekday)) {
      return false;
    }
  }

  if (deal.valid_time_start || deal.valid_time_end) {
    const nowTime = now.toLocaleTimeString('en-GB', {
      timeZone: TIMEZONE,
      hour12: false,
    }); // "HH:MM:SS"

    if (deal.valid_time_start && nowTime < deal.valid_time_start) return false;
    if (deal.valid_time_end && nowTime > deal.valid_time_end) return false;
  }

  return true;
}

// ─── Compute the dedup "bucket" a claim belongs to for its deal's usage limit ──
// 'once'      → a fixed constant, so any second active claim for the same
//               (pass_id, deal_id) collides — one claim, ever.
// 'per_day'   → the Amsterdam calendar date, so a new day is a fresh bucket.
// 'unlimited' → a fresh random value every call, so it can never collide —
//               i.e. never blocks a re-claim.

export function getClaimWindowKey(usageLimitType, now = new Date()) {
  if (usageLimitType === 'per_day') {
    return now.toLocaleDateString('en-CA', { timeZone: TIMEZONE }); // "YYYY-MM-DD"
  }
  if (usageLimitType === 'unlimited') {
    return randomUUID();
  }
  return 'once';
}

// ─── Batch claim lookup for a set of deals ───────────────────────────────────
// Used to enrich the public location/deals response with per-deal
// 'pending'/'accepted' status for the requesting customer's pass, so the
// frontend can show a "Pending"/"Used" badge and block re-claiming without
// waiting for a failed POST. Returns raw rows (not a status map) because the
// caller must cross-reference claim_window_key against each deal's own
// usage_limit_type — a 'per_day' deal claimed yesterday should NOT read as
// still used today.

export async function getActiveClaimsForPass(pass_id, deal_ids) {
  if (!pass_id || !deal_ids?.length) return [];

  const { data, error } = await supabaseAdmin
    .from('claims')
    .select('deal_id, status, claim_window_key')
    .eq('pass_id', pass_id)
    .in('deal_id', deal_ids)
    .in('status', ['pending', 'accepted']);

  if (error) throw error;
  return data ?? [];
}

// ─── Check whether this pass has already claimed this deal within the same ──
// usage-limit window. A 'pending' or 'accepted' claim in the same window
// blocks re-claiming (the benefit is either awaiting vendor confirmation or
// was already given out). A 'rejected'/'expired' claim, or one from a
// different window (e.g. a prior day for a 'per_day' deal), frees it up again.

export async function hasActiveClaimForPassAndDeal(pass_id, deal_id, claim_window_key) {
  const { data, error } = await supabaseAdmin
    .from('claims')
    .select('id')
    .eq('pass_id', pass_id)
    .eq('deal_id', deal_id)
    .eq('claim_window_key', claim_window_key)
    .in('status', ['pending', 'accepted'])
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

// ─── Get customer's active pass ───────────────────────────────────────────────

export async function getActivePassForCustomer(customer_id) {
  const nowUtc        = new Date();
  const nowAmsterdam  = toZonedTime(nowUtc, TIMEZONE);

  const { data: passes, error } = await supabaseAdmin
    .from('passes')
    .select('id, pass_id, pass_type, status, expiration_date, customer_name')
    .eq('customer_id', customer_id)
    .eq('status', 'active')
    .order('expiration_date', { ascending: false });

  if (error) throw error;

  // Find a pass that hasn't expired in Amsterdam time
  const activePass = (passes ?? []).find((p) => {
    const expiry = toZonedTime(new Date(p.expiration_date), TIMEZONE);
    return expiry > nowAmsterdam;
  });

  return activePass ?? null;
}

// ─── Create claim ─────────────────────────────────────────────────────────────

export async function createClaim({
  location_id,
  vendor_id,
  pass_id,
  pass_public_id,
  pass_type,
  customer_id,
  customer_name,
  deal_id,
  deal_title,
  deal_type,
  location_name,
  vendor_name,
  claim_window_key,
}) {
  const { data, error } = await supabaseAdmin
    .from('claims')
    .insert({
      location_id,
      vendor_id:     vendor_id    ?? null,
      pass_id,
      deal_id:       deal_id      ?? null,
      customer_id,
      customer_name: customer_name ?? null,
      pass_public_id,
      pass_type,
      deal_title,
      deal_type:     deal_type    ?? null,
      location_name: location_name ?? null,
      vendor_name:   vendor_name   ?? null,
      status:        'pending',
      claim_window_key: claim_window_key ?? 'once',
    })
    .select('id, status, created_at')
    .single();

  if (error) {
    // Postgres unique_violation on uq_claims_active_pass_deal — this pass
    // already has a pending/accepted claim for this deal (concurrent request
    // slipped past the app-layer dedup check).
    if (error.code === '23505') {
      const dupError = new Error('benefit_already_used');
      dupError.code = 'benefit_already_used';
      throw dupError;
    }
    throw error;
  }

  createActivity({
    customerId:  customer_id,
    type:        ACTIVITY_TYPE.BENEFIT_REQUESTED,
    title:       'Benefit request sent',
    description: `${deal_title} at ${location_name ?? 'venue'}`,
    metadata:    { claim_id: data.id, deal_id: deal_id ?? null },
  });

  return data;
}
