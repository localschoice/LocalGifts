'use client';

/**
 * Give 2.0 / GMC R2 - data + lifecycle hooks for the new journey (/give/wish, /give/personalise, /give/review).
 */
import { selectionParams } from '@/lib/regionSelection';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { step2Params } from '@/lib/give3Step2';
import { lgCustomerApi } from '@/services/customerApi';
import { useGive3Store, useGive3StoreHydrated } from '@/stores/give3Store';

/** The active canonical taxonomy (goals/subgoals/Wishes/refinements/occasions/relationships). Rendered as returned, never hard-coded. */
export function useGiveTaxonomy3() {
  return useQuery({
    queryKey: ['give-taxonomy3'],
    queryFn: () => lgCustomerApi.giveTaxonomy3().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Once the persisted store has hydrated AND the taxonomy has loaded: (1) drop any stored key that is not (or no longer) in
 * the taxonomy, silently (stale-session safety, whenever the stored taxonomyVersion differs), then (2) apply the direct-entry
 * query params ONCE (they are then ordinary editable state). `params` = { goal, subgoal, wish, occasion } (all optional).
 */
export function useGive3Bootstrap(taxonomy, params = null) {
  const hydrated = useGive3StoreHydrated();
  const prune = useGive3Store((s) => s.pruneToTaxonomy);
  const applyEntry = useGive3Store((s) => s.applyEntryParams);
  const storedVersion = useGive3Store((s) => s.taxonomyVersion);
  const appliedRef = useRef(false);

  useEffect(() => {
    if (!hydrated || !taxonomy) return;
    if (storedVersion !== (taxonomy.taxonomyVersion ?? null)) prune(taxonomy);
    if (params && !appliedRef.current) {
      appliedRef.current = true;
      applyEntry(params, taxonomy);
    }
  }, [hydrated, taxonomy, storedVersion, params, prune, applyEntry]);

  return hydrated;
}

/** Label of a taxonomy item by locale. */
export const give3Label = (item, locale) => (item ? (locale === 'nl' ? item.label_nl : item.label_en) ?? item.label_en ?? item.label_nl ?? '' : '');

/** Query params of GET /api/lg/give/match3, built from the answers store + the shared location. Empty values are omitted. */
export function buildGive3MatchParams(s, giveLoc, { broaden = false } = {}) {
  const csv = (a) => (a?.length ? a.join(',') : undefined);
  if (s.momentKey) {
    // LocalGifts 1.0 journey: the Moment (+ optional occasion context) and the preference chips. Answers left over from the older
    // goal/Wish journey in the same session are deliberately not sent.
    return {
      // a neutral Zomaar (Voor jou shortcut, occasion unknown) is not sent, so it does not narrow the results
      moment: s.momentNeutral ? undefined : s.momentKey,
      preferences: csv(s.preferenceKeys),
      occasion: s.occasionKey || undefined,
      budget_min_cents: s.budget?.minCents,
      budget_max_cents: s.budget?.maxCents ?? undefined,
      lat: giveLoc?.referencePoint?.lat ?? undefined,
      lng: giveLoc?.referencePoint?.lng ?? undefined,
      radius_km: giveLoc?.radiusKm ?? undefined,
      ...selectionParams(giveLoc?.referencePoint), // 30 Nov 2026 region / place selection (area_ids / city_ids)
      business_id: s.selectedBusinessId || undefined,
      broaden: broaden ? '1' : undefined,
      // Give 1.0 Step 2: only the visible, effective selection is sent (lib/give3Step2.js)
      ...step2Params(s.step2, s.giftType, null, s.preferenceKeys),
    };
  }
  return {
    goal: s.goalKey || undefined,
    subgoal: s.subgoalKey || undefined,
    wishes: csv(s.explicitWishCodes),
    relationship: s.relationshipKey || undefined,
    occasion: s.occasionKey || undefined,
    participant_count: s.participantCount || undefined,
    buyer_joining: s.buyerJoining === true ? '1' : undefined,
    vibe: csv(s.vibeKeys),
    interest: csv(s.interestKeys),
    where: csv(s.whereKeys),
    planning: csv(s.planningKeys),
    gift_kind: csv(s.giftKindKeys),
    cuisine: csv(s.cuisineKeys),
    budget_min_cents: s.budget?.minCents,
    budget_max_cents: s.budget?.maxCents ?? undefined,
    lat: giveLoc?.referencePoint?.lat ?? undefined,
    lng: giveLoc?.referencePoint?.lng ?? undefined,
    radius_km: giveLoc?.radiusKm ?? undefined,
    ...selectionParams(giveLoc?.referencePoint),
    business_id: s.selectedBusinessId || undefined,
    broaden: broaden ? '1' : undefined,
  };
}

/**
 * Give 1.0 Step 2 live counts (GET /api/lg/give/counts3): one batched request for every option in the three accordions, with the same
 * params as the results. The query key is the full selection, so an older answer is never shown for a newer selection (React Query keeps
 * each key's own data); while the current one loads, `data` is undefined and the app shows no number rather than a guessed one.
 */
export function useGive3Counts(answers, giveLoc, { enabled = true } = {}) {
  const params = buildGive3MatchParams(answers, giveLoc);
  return useQuery({
    queryKey: ['give-counts3', params],
    queryFn: ({ signal }) => lgCustomerApi.giveCounts3(params, { signal }).then((res) => res.data),
    // a skipped Step 1 (no moment) still gets counts (ONE MASTER §02: Overslaan keeps the occasion null)
    enabled: enabled && params.budget_min_cents != null,
    staleTime: 30 * 1000,
  });
}

export function useGive3Match(answers, giveLoc, { broaden = false, enabled = true } = {}) {
  const params = buildGive3MatchParams(answers, giveLoc, { broaden });
  return useQuery({
    queryKey: ['give-match3', params],
    queryFn: ({ signal }) => lgCustomerApi.giveMatch3(params, { signal }).then((res) => res.data), // an older selection is aborted
    enabled: enabled && params.budget_min_cents != null,
    staleTime: 60 * 1000,
  });
}
