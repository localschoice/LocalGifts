import { AuthProvider } from "@/lib/auth/AuthProvider";
import { BusinessLocalizationProvider } from "@/providers/BusinessLocalizationProvider";

/**
 * TASK 22, Part 0 — the merchant Business app relocated from `/` to
 * `/business` so the customer-facing app (Part 1+) can own the root URL
 * space. This layout carries everything that's genuinely MERCHANT-scoped:
 * `<AuthProvider>` (Supabase partner-session auth — see
 * src/lib/auth/AuthProvider.jsx's own doc comment) and the merchant page
 * metadata. Neither wraps the new customer routes at src/app/(*)  outside
 * this folder — those need a completely different, customer-scoped auth
 * context (src/lib/auth/CustomerAuthProvider.jsx).
 *
 * Fonts/`<QueryProvider>` stay at the root layout (src/app/layout.js) — see
 * that file's own comment for why sharing one QueryClient across both apps
 * is safe (no query-key collisions: this app's hooks use
 * `['gifts', ...]`/`['sales', ...]`/etc., the customer app's own hooks use
 * an entirely disjoint key namespace).
 */
export const metadata = {
  title: "Localgifts Business",
  description: "Manage your Localgifts business — gifts, sales, and redemptions.",
};

export default function BusinessLayout({ children }) {
  return (
    <AuthProvider>
      <BusinessLocalizationProvider>{children}</BusinessLocalizationProvider>
    </AuthProvider>
  );
}
