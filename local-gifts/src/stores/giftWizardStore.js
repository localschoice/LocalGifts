import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * The Create Gift wizard's draft state, shared across the three real
 * Next.js routes (gifts.create.details -> .rules -> .preview per spec §3
 * — three separate pages, not one component's local step state, so this
 * needs to live somewhere that survives navigation between them).
 *
 * Deliberately sessionStorage, not localStorage (unlike locationStore) —
 * a mid-wizard draft is transient by nature (abandoning it and starting a
 * fresh gift later shouldn't resurrect old data across a new browser
 * session), and clears itself on `reset()` after a successful
 * publish/save-as-draft.
 *
 * The wizard is entirely local until Preview (matching the mockup exactly
 * — Details/Rules only show "Continue"; Publish Gift / Save as draft both
 * live on the Preview screen's footer) — no backend call happens before
 * that, see src/lib/validations/gift.js's doc comment for the full
 * "how permissive is a draft" reasoning this design enables.
 */
export const useGiftWizardStore = create(
  persist(
    (set) => ({
      type: null, // 'value' | 'offer' — chosen at the top of Details (see gifts/create/details/page.js's own doc comment for why there, not a separate 0th step)
      details: {},
      rules: {},
      // Set when this wizard run is editing an existing gift (Gift Detail's
      // "Edit" button loads the gift into this store and reuses the same
      // 3 steps) — null means "creating a new gift". Preview reads this to
      // decide createGift-then-publish vs updateGift.
      editingGiftId: null,
      // Direct user bug fix (2026-09-15) — the gift's status AT THE TIME
      // editing started, so Preview knows whether a subsequent publish()
      // call is a genuine status transition (draft/paused -> published) or
      // a no-op re-submit of an ALREADY-published gift, which the backend
      // correctly refuses as an invalid transition (`ALLOWED_STATUS_
      // TRANSITIONS` in business.lg.service.js has no published -> published
      // edge — staying in the same state isn't a transition) — surfaced to
      // the merchant as the unreadable "Cannot move a gift from published
      // to published". See preview/page.js's own updated comment.
      editingGiftStatus: null,
      // The review request this run was filled from, if any. Sent back on save: it tells the server that a field set to its live value
      // means "take this out of the request" (BACKEND/services/changeRequest.stage.js).
      editingPendingChangeId: null,
      // A3: the JSON of the payload last persisted for this run, so reopening step 3 with nothing changed does not write again.
      savedPayload: null,
      // Answer 12 (19 Nov 2026): the draft payload (JSON) this run started from when editing an existing Gift, taken once from the loaded
      // form; null for a new Gift. The leave warning compares against it (GiftMakerLeaveGuard).
      baseline: null,
      setBaseline: (baseline) => set({ baseline }),

      setType: (type) => set({ type, details: {}, rules: {} }), // switching type mid-wizard discards type-specific fields — they don't carry over meaningfully between Value/Offer
      setDetails: (details) => set((s) => ({ details: { ...s.details, ...details } })),
      setRules: (rules) => set((s) => ({ rules: { ...s.rules, ...rules } })),
      loadForEdit: (gift, mapped) =>
        set({ type: gift.type, editingGiftId: gift.id, editingGiftStatus: gift.status, editingPendingChangeId: gift.pending_change?.id ?? null, savedPayload: null, baseline: null, details: mapped.details, rules: mapped.rules }),
      // A3: the Gift now exists on the server, so this run continues as an edit of it.
      markSaved: (gift, savedPayload) => set({ editingGiftId: gift.id, editingGiftStatus: gift.status, savedPayload }),
      reset: () => set({ type: null, details: {}, rules: {}, editingGiftId: null, editingGiftStatus: null, editingPendingChangeId: null, savedPayload: null, baseline: null }),
    }),
    {
      name: 'lg-gift-wizard-draft',
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);
