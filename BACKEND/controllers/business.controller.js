import { getPartnerLocations } from '../services/business.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { LOCKED_ONBOARDING_STATUSES, MATERIAL_LOCATION_FIELDS, MATERIAL_GIFT_FIELDS, getOnboardingReadiness } from '../services/business.onboarding.service.js';

export async function listLocations(req, res) {
  try {
    const locations = await getPartnerLocations(req.partner.partnerId);
    return res.status(200).json(locations);
  } catch (err) {
    console.error('[business.controller] listLocations error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// GET /api/business/me — echoes what requirePartnerAuth already resolved, so
// the frontend can filter its own nav and gate redirects (see businessAccess.js)
// without duplicating the role/permission lookup. Ungated by page permission
// on purpose — every logged-in team member is allowed to know their own access.
// TASK 35 (Phase 8) — also surfaces onboarding_status + the two
// partner-visible fields AuthGuard.jsx's new onboarding screen needs.
// A fresh, small query here rather than adding these to
// requirePartnerAuth's own resolution — that middleware runs on every
// single partner-authenticated request in this app; onboarding fields are
// only ever needed by this one endpoint.
export async function getSession(req, res) {
  const { role, permissions, partnerId } = req.partner;

  // Onboarding State Machine Rework, Track 03 TASK 2 — also surfaces the
  // latest partner_onboarding_reviews revision (so the resubmit flow can
  // show "Revision N" — task 2c) and which material fields are currently
  // locked (task 2d — reused from business.onboarding.service.js's own
  // exported lists, not a second, hand-maintained copy client-side).
  const [{ data: partnerRow, error }, { data: latestReview, error: reviewErr }] = await Promise.all([
    supabaseAdmin
      .from('partners')
      // Direct user bug fix — `onboarding_live_celebrated_at` (migration
      // 143) replaces the old localStorage-only "seen it once" flag, which
      // broke across browsers/devices/cleared storage. See getSession's
      // return below and celebrateGoLive() for the write side.
      // Client doc "LG - Review" point 4 ("Main language must control the
      // complete account experience") — `locale` (migration 160) is now
      // the ONE real account-level business language, replacing the old
      // `notification_locale` (which only ever read the email-preferences
      // table, a narrower, Owner-only, admin-invisible concept — see that
      // migration's own superseded doc comment).
      .select('onboarding_status, changes_requested_note, onboarding_gift_id, onboarding_live_celebrated_at, locale')
      .eq('id', partnerId)
      .maybeSingle(),
    supabaseAdmin
      .from('partner_onboarding_reviews')
      .select('revision')
      .eq('partner_id', partnerId)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (error) {
    console.error('[business.controller] getSession onboarding lookup error:', error.message);
    return res.status(500).json({ status: 'error', error: 'internal_error' });
  }
  if (reviewErr) {
    console.error('[business.controller] getSession review lookup error:', reviewErr.message);
  }

  const onboardingStatus = partnerRow?.onboarding_status ?? 'live';
  const isLocked = LOCKED_ONBOARDING_STATUSES.includes(onboardingStatus);

  // Onboarding Journey UX Refresh (2026-09-17) — the new forced, sequential
  // onboarding wizard needs a real, backend-verified answer to "is Business
  // details/First Gift actually done" to gate navigation between its own
  // steps — only computed for the two statuses where it's meaningful
  // (`draft`/`changes_required`; every later status already has a
  // `partner_onboarding_reviews` snapshot to look at instead, and a `live`
  // business has no onboarding steps left to gate at all), so this doesn't
  // run two extra queries on every single authenticated business request.
  let onboardingReadiness = null;
  if (
    onboardingStatus === 'draft' ||
    onboardingStatus === 'changes_required' ||
    onboardingStatus === 'approved_awaiting_payment' ||
    onboardingStatus === 'paid_awaiting_activation'
  ) {
    // Critical Blocker #2 — payout readiness now comes from the SAME
    // `getOnboardingReadiness` call business/Gift readiness already use
    // (business.onboarding.service.js), for every one of these 4 statuses,
    // instead of a second, separately-maintained `partner_payout_details`
    // lookup here. This used to be its own copy of the "is payout complete"
    // check, which is exactly the kind of drift risk Critical Blocker #1
    // (financial data) already surfaced elsewhere in this codebase — one
    // real function now answers it everywhere.
    try {
      const readiness = await getOnboardingReadiness(partnerId);
      const businessGiftKnownComplete = onboardingStatus !== 'draft' && onboardingStatus !== 'changes_required';
      onboardingReadiness = {
        // Once approved, Business/Gift are LOCKED and already known-good —
        // `readiness.locationComplete`/`giftComplete` re-validates the exact
        // same real data regardless, so this is a genuine re-check, not a
        // blind synthetic `true` (only the resulting DISPLAY answer is
        // "always true" in practice, because those fields can't regress
        // once locked).
        business_complete: businessGiftKnownComplete ? true : readiness.locationComplete,
        gift_complete: businessGiftKnownComplete ? true : readiness.giftComplete,
        gift_id: readiness.gift?.id ?? partnerRow?.onboarding_gift_id ?? null,
        gift_count: businessGiftKnownComplete ? 1 : readiness.giftCount,
        payout_complete: readiness.payoutComplete,
        payout_verification_status: readiness.payoutVerificationStatus,
      };
    } catch (err) {
      console.error('[business.controller] getSession readiness lookup error:', err.message);
      onboardingReadiness = {
        business_complete: onboardingStatus !== 'draft' && onboardingStatus !== 'changes_required',
        gift_complete: onboardingStatus !== 'draft' && onboardingStatus !== 'changes_required',
        gift_id: partnerRow?.onboarding_gift_id ?? null,
        gift_count: 0,
        payout_complete: false,
        payout_verification_status: 'missing',
      };
    }
  }

  // W05 main stages 3-6: the compact Gift summary and View Gift modal. Served here because the Gift routes are capability-gated for a
  // business past `changes_required`. Dropped after the one-time Live screen, so an active business pays no extra query per request.
  const needsGiftSummary = partnerRow?.onboarding_gift_id && (onboardingStatus !== 'live' || !partnerRow?.onboarding_live_celebrated_at);
  const onboardingGift = needsGiftSummary ? await getOnboardingGiftSummary(partnerRow.onboarding_gift_id) : null;

  // A3: the one server answer to "has a first Gift really been saved". Before submission `onboarding_gift_id` is unset and the readiness
  // count says so; after it the id does. The preview endpoint re-checks this itself. Owner only, like the endpoint.
  const hasSavedGift = !!partnerRow?.onboarding_gift_id || (onboardingReadiness?.gift_count ?? 0) > 0;
  const storePreviewAvailable = role === 'owner' && onboardingStatus !== 'live' && hasSavedGift;

  return res.status(200).json({
    role,
    permissions,
    partnerId,
    store_preview_available: storePreviewAvailable,
    onboarding_gift: onboardingGift,
    onboarding_status: onboardingStatus,
    changes_requested_note: partnerRow?.changes_requested_note ?? null,
    onboarding_gift_id: partnerRow?.onboarding_gift_id ?? null,
    onboarding_revision: latestReview?.revision ?? null,
    locked_fields: {
      location: isLocked ? MATERIAL_LOCATION_FIELDS : [],
      gift: isLocked ? MATERIAL_GIFT_FIELDS : [],
    },
    onboarding_live_celebrated: partnerRow?.onboarding_live_celebrated_at != null,
    onboarding_readiness: onboardingReadiness,
    locale: partnerRow?.locale ?? 'en',
  });
}

async function getOnboardingGiftSummary(giftId) {
  const { data, error } = await supabaseAdmin
    .from('gifts')
        .select('id, type, title_nl, title_en, price_cents, value_cents, reference_value_cents, reference_value_verified_at, validity_days, image_url, is_flexible_value, location:locations(name, card_slogan_nl, card_slogan_en, city:cities(name))')
    .eq('id', giftId)
    .maybeSingle();
  if (error) {
    console.error('[business.controller] getSession gift summary lookup error:', error.message);
    return null;
  }
  if (!data) return null;
  const { location, ...gift } = data;
  return { ...gift, business_name: location?.name ?? null, city: location?.city?.name ?? null, slogan_nl: location?.card_slogan_nl ?? null, slogan_en: location?.card_slogan_en ?? null };
}

// POST /api/business/onboarding/celebrate-go-live — direct user bug fix.
// Marks the one-time "You're live!" screen as seen, server-side, so it
// never re-appears for this partner regardless of browser/device/cleared
// storage (see AuthGuard.jsx's updated gating and migration 143's own
// header comment for the localStorage-flag problem this replaces).
// Idempotent by design (a plain UPDATE, `IS NULL` guard is unnecessary —
// re-setting the same timestamp column on a duplicate call is harmless).
export async function celebrateGoLive(req, res) {
  const { partnerId } = req.partner;
  const { error } = await supabaseAdmin
    .from('partners')
    .update({ onboarding_live_celebrated_at: new Date().toISOString() })
    .eq('id', partnerId);

  if (error) {
    console.error('[business.controller] celebrateGoLive error:', error.message);
    return res.status(500).json({ error: 'internal_error' });
  }
  return res.status(200).json({ ok: true });
}
