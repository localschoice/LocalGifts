import { create } from 'zustand';

/**
 * In-flight state for the redeem.start -> redeem.verified -> redeem.success
 * multi-route flow (Phase 4, TASK 14) — same reasoning as
 * giftWizardStore.js for a multi-step flow that's 3 separate Next.js
 * routes, not one component's local state: the checked gift/redeem result
 * has to survive navigation between `/business/redeem`, `/business/redeem/verified`, and
 * `/business/redeem/success`.
 *
 * Deliberately NOT persisted (no sessionStorage/localStorage), unlike
 * giftWizardStore — a lost mid-flow redeem state on a stray refresh is
 * safe to simply restart from `/business/redeem` (nothing is committed until the
 * confirm step actually succeeds, and re-checking a gift is a harmless
 * read), so there's no draft worth preserving across a reload.
 */
export const useRedeemFlowStore = create((set) => ({
  giftIdPublic: null,
  checkData: null,
  amountCents: null,
  redeemResult: null, // { ok: true, status, balance_cents } | { ok: false, reason, message }

  setChecked: (giftIdPublic, checkData) => set({ giftIdPublic, checkData, amountCents: null, redeemResult: null }),
  setAmountCents: (amountCents) => set({ amountCents }),
  setRedeemResult: (redeemResult) => set({ redeemResult }),
  reset: () => set({ giftIdPublic: null, checkData: null, amountCents: null, redeemResult: null }),
}));
