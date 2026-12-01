import { create } from 'zustand';

/**
 * Likes & Wishlist V3 (1 Dec 2026): the two app-wide Wishlist dialogs, mounted once in the customer layout (WishlistDialogs.jsx).
 *   full   - "Je Wishlist is vol": the incoming Gift plus the current nine wishes, pick exactly one to replace.
 *   unlike - "Ook uit je Wishlist verwijderen?": unliking a Gift that is the source of a wish.
 * Not persisted.
 */
export const useWishlistUiStore = create((set) => ({
  full: null, // { incoming: { gift_id, kind, title, image_url, price_cents }, items: [wishlist items] }
  unlike: null, // { giftId }
  openFull: (full) => set({ full }),
  closeFull: () => set({ full: null }),
  openUnlike: (unlike) => set({ unlike }),
  closeUnlike: () => set({ unlike: null }),
}));
