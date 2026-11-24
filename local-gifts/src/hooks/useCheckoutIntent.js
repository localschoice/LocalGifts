'use client';

/**
 * TASK 25 — CheckoutIntent lifecycle for the customer app, against TASK 18's
 * real backend contract (API_DOCS_LG.md §5): create once per gift per
 * browsing session, PATCH on every personalise-mode change, never a second
 * create for the same in-progress purchase (the confirmed TASK 17 bug this
 * whole backend redesign exists to fix).
 *
 * Persistence: the in-progress `intent_id` is kept in `sessionStorage`,
 * keyed per gift (`lg-checkout-intent-<giftId>`) — investigated, not copied
 * blindly from discoverStore.js's own precedent. `sessionStorage` matches
 * "one browsing session" exactly the same way TASK 23 reasoned for Discover
 * filters; `localStorage` would resurrect a stale, possibly-already-paid or
 * long-abandoned intent on a completely unrelated later visit, which is
 * wrong here (an abandoned checkout shouldn't silently reappear a week
 * later). Deliberately NOT put in the URL at all (unlike Discover's own
 * filter state) — an intent is a payment draft, not something meant to be
 * shareable; putting it in a URL would let anyone with that link view/edit
 * someone else's in-progress purchase.
 */
import { useState, useCallback, useRef } from 'react';
import { lgCustomerApi } from '@/services/customerApi';

// Deliberately still ONE key per giftId, not per-tile — `useResumeCheckoutIntent`
// below (Payment/confirmation screens) has no way to know which tile was
// picked (it's a separate route, reached with no query param carrying it),
// so it can only ever look up "the stored intent for this gift"; a
// per-tile key would make Payment's own resume silently fail to find
// anything for every flexible gift. The real fix for the stale-resume bug
// (see ensureIntent's own comment below) is detecting a MISMATCHED stored
// intent and replacing it, not changing the key shape.
function storageKey(giftId) {
  return `lg-checkout-intent-${giftId}`;
}

function readStoredIntentId(giftId) {
  try {
    return sessionStorage.getItem(storageKey(giftId));
  } catch {
    return null;
  }
}

function writeStoredIntentId(giftId, intentId) {
  try {
    sessionStorage.setItem(storageKey(giftId), intentId);
  } catch {
    // sessionStorage unavailable (private browsing, etc.) — the intent still
    // works for this single page load via in-memory state; it just won't
    // survive a reload. Non-fatal, matches this codebase's own established
    // posture for storage writes elsewhere (discoverStore.js/guestFavoritesStore.js).
  }
}

function clearStoredIntentId(giftId) {
  try {
    sessionStorage.removeItem(storageKey(giftId));
  } catch {
    // see writeStoredIntentId
  }
}

/**
 * Personalise screens: resumes a stored, still-'open' intent for this gift,
 * or creates a fresh one. An intent found in a non-'open' status (a payment
 * attempt already started or completed under it, e.g. the customer used the
 * browser's Back button after paying) is deliberately NOT resumed for
 * editing — the backend itself would reject a PATCH against it anyway
 * (409 not_editable) — a fresh intent is created instead; the old one is
 * simply left alone server-side (CheckoutIntents are never deleted, per §8).
 *
 * @param {string} giftId
 * @param {{ buyerEmail?: string|null, locale?: string, selectedValueCents?: number|null }} [opts] — buyerEmail:
 *   the signed-in customer's account email, if any (TASK 22,
 *   `useCustomerAuth()`), used to default a NEW intent's buyer_email — never
 *   overwrites an existing resumed intent's own value. `locale`: the site's
 *   current language (`useLocalization()`) — real bug found live
 *   (client-reported: a signed-in EN customer's gift, and the recipient's
 *   email/reveal page, both came out in Dutch): this call never sent
 *   `locale` at all, so the backend's own default ('nl') silently won for
 *   every single purchase regardless of which language the buyer was
 *   actually using. This is the ONE place a checkout intent's language gets
 *   decided; nothing downstream (email, reveal page) has its own separate
 *   language signal to fall back on.
 *
 * UXUI pack §5/§6 — `selectedValueCents`: the tile the customer picked on
 * Gift Detail for a flexible Value gift (gift.is_flexible_value), read via
 * a `?amount=` query param on the checkout link (see gift/[id]/page.js).
 * Only ever sent on CREATE — a brand-new intent for a flexible gift with
 * no selection yet is a genuine 400 from the backend (never silently
 * defaulted to a tile the customer didn't pick); an already-resumed
 * intent keeps its own already-confirmed `selected_value_cents` server-side.
 */
export function usePersonaliseIntent(giftId, { buyerEmail = null, locale = 'nl', selectedValueCents = null, deliveryPc4 = null, calendarMoment = {} } = {}) {
  const [state, setState] = useState({ status: 'loading', intent: null, error: null, initializedFor: null });

  // Real bug found live via Playwright while verifying this task: React's
  // StrictMode (dev-mode default) intentionally double-invokes effects —
  // the caller's `useEffect(() => { ensureIntent(); }, [giftId])` fires
  // TWICE on mount, and with no guard here both invocations raced past
  // "no stored id yet" and each created its OWN intent — the exact
  // duplicate-intent bug this whole CheckoutIntent redesign (TASK 18)
  // exists to prevent, just reached via a different trigger than the
  // original TASK 17 bug. Fixed with an in-flight-promise guard, keyed per
  // giftId: a second call for the SAME giftId while the first is still
  // running (or already finished) returns the SAME promise/result instead
  // of starting a new create — refs survive StrictMode's double-invoke
  // because it's the same mounted component instance, not a real remount.
  const inFlightRef = useRef(null);

  const ensureIntent = useCallback(() => {
    if (!giftId) return Promise.resolve();
    if (inFlightRef.current?.giftId === giftId && inFlightRef.current?.selectedValueCents === selectedValueCents) {
      return inFlightRef.current.promise;
    }

    setState((s) => ({ ...s, status: 'loading', error: null }));

    const promise = (async () => {
      try {
        const storedId = readStoredIntentId(giftId);
        if (storedId) {
          try {
            const res = await lgCustomerApi.getCheckoutIntent(storedId);
            // Real bug found live (direct user report, 2 screenshots) — a
            // stored intent used to be resumed unconditionally whenever it
            // was still 'open', which was always safe pre-flexible-value
            // (one gift_id could only ever have one real price). A
            // flexible Value gift breaks that: landing here fresh from
            // Gift Detail with a NEW `selectedValueCents` (a different
            // tile than an earlier, still-open attempt for the same gift)
            // used to silently resume the OLD intent instead — wrong
            // amount AND wrong delivery_mode (whatever that old intent
            // happened to have, which is exactly what surfaced as the URL
            // jumping from .../now to .../later with the old €10 showing).
            // `selectedValueCents` is only ever passed by the Personalise
            // screens on a FRESH arrival (PersonaliseScreen.jsx reads it
            // once, from the URL) — when it's provided and doesn't match
            // what the stored intent actually has, that stored intent is
            // for a different purchase attempt, not a resumable draft of
            // THIS one.
            // Home Delivery: a draft made for another postcode area is another purchase attempt (a fresh intent is checked again).
            const matchesSelection = (selectedValueCents == null || res.data.selected_value_cents === selectedValueCents)
              && (deliveryPc4 == null || res.data.delivery_pc4 === deliveryPc4);
            if (res.data.status === 'open' && matchesSelection) {
              setState({ status: 'ready', intent: res.data, error: null, initializedFor: giftId });
              return res.data;
            }
            // ONE MASTER 13 Nov §07: "Wijzig Gift" in the Reveal preview sends the buyer to the Gift's amount selector with a one-time
            // marker. Coming back with another amount then keeps THIS draft (occasion, message, video, recipient) and only changes its
            // amount on the server, instead of starting an empty checkout. Without the marker the old rule above stays as it was.
            let keepDraft = false;
            try { keepDraft = sessionStorage.getItem(`lg-keep-draft-${giftId}`) === '1'; sessionStorage.removeItem(`lg-keep-draft-${giftId}`); } catch { /* no storage */ }
            if (res.data.status === 'open' && !matchesSelection && keepDraft) {
              try {
                const patched = await lgCustomerApi.updateCheckoutIntent(storedId, { gift_id: giftId, selected_value_cents: selectedValueCents });
                setState({ status: 'ready', intent: patched.data, error: null, initializedFor: giftId });
                return patched.data;
              } catch { /* amount not accepted: fall through to a fresh intent */ }
            }
            // Not editable anymore (pending_payment/paid), or a genuine
            // mismatch — abandon this stored id, fall through to creating
            // a fresh one below.
          } catch {
            // 404 or any other fetch failure — treat the stored id as stale.
          }
          clearStoredIntentId(giftId);
        }

        const createRes = await lgCustomerApi.createCheckoutIntent({
          gift_id: giftId,
          buyer_email: buyerEmail || undefined,
          locale,
          selected_value_cents: selectedValueCents ?? undefined,
          delivery_pc4: deliveryPc4 ?? undefined,
          ...calendarMoment, // LocalGifts 1.0 section 9: the Gift Calendar occasion this gift is for (when it came from one)
        });
        writeStoredIntentId(giftId, createRes.data.intent_id);
        setState({ status: 'ready', intent: createRes.data, error: null, initializedFor: giftId });
        return createRes.data;
      } catch (err) {
        setState({ status: 'error', intent: null, error: err.response?.data?.error ?? 'unknown', initializedFor: giftId });
        return null;
      }
    })();

    inFlightRef.current = { giftId, selectedValueCents, promise };
    return promise;
  }, [giftId, buyerEmail, locale, selectedValueCents, deliveryPc4]); // eslint-disable-line react-hooks/exhaustive-deps -- calendarMoment is read when the intent is created; a new object each render must not re-create this callback

  /**
   * PATCHes the same intent with a full personalise payload (the backend's
   * update endpoint replaces the whole personalise shape per call, it's not
   * a partial-field patch) and updates local state from the real response —
   * never optimistic, the server-computed amount_cents/status are the
   * source of truth.
   *
   * Real bug found live via Playwright while verifying this task: a
   * debounced PATCH (from typing) and an immediate PATCH (from a mode
   * toggle) can both end up genuinely in flight at once — clearing the
   * debounce *timer* on a toggle only cancels it if it hasn't fired yet;
   * once a request is actually sent, nothing can un-send it. Since this
   * endpoint REPLACES the whole personalise shape per call (not a partial
   * merge), whichever response lands last simply overwrites the other —
   * observed as a toggle visibly reverting itself with no further user
   * action. Fixed with a single-flight queue: at most one PATCH is ever
   * in flight for a given intent; a call that arrives while one is already
   * running doesn't fire a second request, it just updates what the
   * in-flight request's own follow-up loop will send next — so the LAST
   * desired state always wins, never a stale one arriving late.
   */
  const patchQueueRef = useRef({ runningPromise: null, latestFields: null });

  // ⚠️ A SECOND real bug found live (client-reported: Continue would
  // navigate to Payment, and Payment would then 400 with
  // occasion_required, even though the occasion had genuinely just been
  // selected and a PATCH with it was confirmed reaching the server): this
  // used to return `null` IMMEDIATELY to any caller arriving while a
  // request was already in flight, instead of a promise that resolves once
  // THAT caller's own data had actually been sent. handleContinue
  // (PersonaliseScreen.jsx) awaits patchIntent(...) specifically so it only
  // navigates once the save is confirmed — but if an earlier toggle's PATCH
  // (e.g. "For someone else") was still in flight at that moment, this
  // resolved `null` on the spot, and handleContinue moved on to Payment
  // before the real request (which the while-loop below WOULD eventually
  // send, just later) had completed. Fixed by having every caller share
  // and await the SAME in-flight promise instead of returning early.
  const patchIntent = useCallback((fields) => {
    const current = state.intent;
    if (!current) return Promise.resolve(null);

    patchQueueRef.current.latestFields = fields;

    if (!patchQueueRef.current.runningPromise) {
      patchQueueRef.current.runningPromise = (async () => {
        try {
          let result = null;
          while (patchQueueRef.current.latestFields) {
            const toSend = patchQueueRef.current.latestFields;
            patchQueueRef.current.latestFields = null; // a newer patchIntent() call during this await re-sets it
            const res = await lgCustomerApi.updateCheckoutIntent(current.intent_id, { gift_id: giftId, ...toSend });
            setState((s) => ({ ...s, intent: res.data }));
            result = res.data;
          }
          return result;
        } finally {
          patchQueueRef.current.runningPromise = null;
        }
      })();
    }

    return patchQueueRef.current.runningPromise;
  }, [giftId, state.intent]);

  return { ...state, ensureIntent, patchIntent };
}

/**
 * Payment (+ confirmation "try again") screens: resumes the stored intent
 * WITHOUT ever creating a new one — if none is stored (or it 404s), the
 * caller must send the customer back to Personalise; there is nothing
 * sensible to pay for otherwise.
 */
export function useResumeCheckoutIntent(giftId) {
  const [state, setState] = useState({ status: 'loading', intent: null });

  const resume = useCallback(async () => {
    if (!giftId) return;
    const storedId = readStoredIntentId(giftId);
    if (!storedId) {
      setState({ status: 'missing', intent: null });
      return;
    }
    try {
      const res = await lgCustomerApi.getCheckoutIntent(storedId);
      setState({ status: 'ready', intent: res.data });
    } catch {
      setState({ status: 'missing', intent: null });
    }
  }, [giftId]);

  return { ...state, resume };
}

export { readStoredIntentId, writeStoredIntentId, clearStoredIntentId };
