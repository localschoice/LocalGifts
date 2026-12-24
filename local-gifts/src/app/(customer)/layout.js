import { CustomerAuthProvider } from "@/lib/auth/CustomerAuthProvider";
import { LocalizationProvider } from "@/providers/LocalizationProvider";
import { FavoriteSaveSheet } from "@/components/favorites/FavoriteSaveSheet";
import { WishlistDialogs } from "@/components/wishlist/WishlistDialogs";
import { GoogleTermsGate } from "@/components/auth/GoogleTermsGate";
import { TrackingProvider } from "@/components/tracking/TrackingProvider";
import { ThemeSync } from "@/components/theme/ThemeSync";
import { ParentGateProvider } from "@/components/kids/ParentGate";

/**
 * TASK 22, Part 1/2 — wraps every customer route in CustomerAuthProvider.
 * A route group ("(customer)"), not a real `customer/` folder — these
 * routes live directly at the site root (spec's own architecture decision:
 * the customer app owns `/`), this group only exists to attach one shared
 * layout without adding a URL segment. NOT wrapped in a blanket auth guard
 * (unlike src/app/business/(protected)/layout.js's AuthGuard) — see
 * src/lib/auth/CustomerAuthProvider.jsx's own doc comment for why: guest
 * access must keep working everywhere spec §8 requires it.
 */
export default function CustomerLayout({ children }) {
  return (
    <CustomerAuthProvider>
      {/* Consumer Light/Dark theme (27 Nov 2026): applies the saved choice to <html> on consumer routes only. */}
      <ThemeSync />
      <LocalizationProvider>
        {/* Tracking option B: renders nothing unless a NEXT_PUBLIC_POSTHOG_KEY / NEXT_PUBLIC_META_PIXEL_ID is set. */}
        <TrackingProvider>
          {/* LocalGifts for Kids phase 2: the parent gate (P17) every child-mode screen opens via useParentGate(). */}
          <ParentGateProvider>
          {children}
          <FavoriteSaveSheet />
          {/* Likes & Wishlist V3 (1 Dec 2026): "Je Wishlist is vol" + "Ook uit je Wishlist verwijderen?" */}
          <WishlistDialogs />
          <GoogleTermsGate />
          </ParentGateProvider>
        </TrackingProvider>
      </LocalizationProvider>
    </CustomerAuthProvider>
  );
}
