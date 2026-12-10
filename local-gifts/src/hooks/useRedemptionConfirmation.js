'use client';

/**
 * Haarlem pilot "Voor jou" (10 Dec 2026): when the live status watch (hooks/useRedemptionWatch.js) sees a new redemption on this
 * device, tell the server once. For the signed-in owner that is the verified-redeemer proof (services/lg.redeemerProof.service.js);
 * the answer also carries the Q04 contact permission offer for the success screen (null when not eligible).
 *
 * Guests: the server stores nothing about them, so their "once per business per session" lives in sessionStorage only.
 */
import { useEffect, useState } from 'react';
import { lgCustomerApi } from '@/services/customerApi';
import { questionSessionId } from '@/lib/voorJou/questionSession';

const GUEST_KEY = 'lg-q04-guest';

function guestSeen() {
  try { return JSON.parse(window.sessionStorage.getItem(GUEST_KEY) ?? '{}') ?? {}; } catch { return {}; }
}
export function markGuestQ04(locationId, instanceKey) {
  try {
    const seen = guestSeen();
    window.sessionStorage.setItem(GUEST_KEY, JSON.stringify({ ...seen, [`l:${locationId}`]: 1, [`g:${instanceKey}`]: 1 }));
  } catch { /* storage blocked: the server-side rules still apply */ }
}

/**
 * @param {object} p
 * @param {string} [p.instanceId]  signed-in owner's Gift
 * @param {string} [p.revealToken] Gift link token
 * @param {object|null} p.event    the redemption-status answer that showed the new redemption
 * @returns {{ offer: object|null, sessionId: string|null }}
 */
export function useRedemptionConfirmation({ instanceId, revealToken, event }) {
  const [offer, setOffer] = useState(null);
  const eventKey = event ? `${event.redemption_count}:${event.last_redemption?.redeemed_at ?? ''}` : null;

  useEffect(() => {
    if (!eventKey || !(instanceId || revealToken)) return undefined;
    let live = true;
    const body = { session_id: questionSessionId() };
    const call = instanceId ? lgCustomerApi.myGiftRedemptionConfirmed(instanceId, body) : lgCustomerApi.revealRedemptionConfirmed(revealToken, body);
    call.then((res) => {
      const q04 = res.data?.q04;
      if (!live || !q04?.eligible) return;
      if (!q04.identified) {
        const seen = guestSeen();
        const key = instanceId || revealToken;
        if (seen[`l:${q04.location_id}`] || seen[`g:${key}`]) return;
        markGuestQ04(q04.location_id, key);
      }
      setOffer(q04);
    }).catch(() => { /* optional card: the success screen never depends on it */ });
    return () => { live = false; };
  }, [eventKey, instanceId, revealToken]);

  return { offer: eventKey ? offer : null, sessionId: questionSessionId() };
}
