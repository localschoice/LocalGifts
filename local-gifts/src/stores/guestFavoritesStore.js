import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * TASK 23 — guest-side favorites. Spec §5: "Guest favorites may be
 * local-only until account creation/sign-in." Deliberately `localStorage`
 * (unlike discoverStore's `sessionStorage`) — a favorite a guest saves is
 * meant to survive across separate future visits until they eventually
 * sign in and it gets merged server-side, matching `locationStore.js`'s
 * own "durable preference" reasoning, not `giftWizardStore`'s transient one.
 *
 * De-dupe key is `target_type + target_id` — matching spec §5's own
 * requirement for the eventual guest-to-signed-in merge (TASK 29, now
 * done in CustomerAuthProvider.jsx) — kept in this exact shape so that
 * merge can send these items to the real API with zero translation.
 * `target_type` here uses the SAME values the real `/api/likes` API uses
 * (`'gift'` | `'location'` — TASK 20 confirmed Place favoriting reuses
 * `entity_type: 'location'`, not `'place'`), not an app-invented alias,
 * so the merge in CustomerAuthProvider sends them directly with no
 * conversion needed.
 *
 * Review #10 - an item may also carry the optional person / occasion link
 * (`person_name`, `occasion_key`) chosen when it was saved; the merge sends
 * those along too.
 *
 * TASK 29 — added `clearAll` action, called by CustomerAuthProvider after
 * a successful guest-to-signed-in merge so the guest store isn't kept
 * around indefinitely after the favorites have been pushed to the real API.
 */
const same = (i, targetType, targetId) => i.target_type === targetType && i.target_id === targetId;

export const useGuestFavoritesStore = create(
  persist(
    (set, get) => ({
      items: [], // [{ target_type: 'gift'|'location', target_id, person_name?, occasion_key? }]

      isFavorited: (targetType, targetId) => get().items.some((i) => same(i, targetType, targetId)),

      getItem: (targetType, targetId) => get().items.find((i) => same(i, targetType, targetId)) ?? null,

      toggle: (targetType, targetId) =>
        set((s) => {
          const exists = s.items.some((i) => same(i, targetType, targetId));
          return {
            items: exists
              ? s.items.filter((i) => !same(i, targetType, targetId))
              : [...s.items, { target_type: targetType, target_id: targetId }],
          };
        }),

      /** Save (or re-save) with an optional person / occasion link. */
      save: (targetType, targetId, meta = {}) =>
        set((s) => {
          const rest = s.items.filter((i) => !same(i, targetType, targetId));
          return {
            items: [
              ...rest,
              {
                target_type: targetType,
                target_id: targetId,
                person_name: meta.person_name || null,
                occasion_key: meta.occasion_key || null,
              },
            ],
          };
        }),

      remove: (targetType, targetId) => set((s) => ({ items: s.items.filter((i) => !same(i, targetType, targetId)) })),

      /**
       * TASK 29 — called by CustomerAuthProvider after a successful merge
       * so the local guest store doesn't persist stale favorites that have
       * already been pushed to the real API.
       */
      clearAll: () => set({ items: [] }),
    }),
    {
      name: 'lg-guest-favorites',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
