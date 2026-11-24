"use client";

/**
 * Review-doc item 4 ("LG-Only Admin") — a dedicated, LG-only portal, kept
 * genuinely separate from /admin (which stays fully intact, untouched —
 * this is purely additive, not a migration that removes anything). Mirrors
 * admin/layout.jsx's own guard shape exactly.
 *
 * Any role="admin" account can open this portal (a full-scope admin
 * trying the simpler LG-only view is harmless) — only a signed-out or
 * partner session gets bounced. The REVERSE direction (an LG-scoped
 * account wandering into /admin) is what's actually blocked, in
 * admin/layout.jsx's own guard.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminHeader from "@/components/admin/AdminHeader";
import { lgAdminNavGroups } from "@/components/admin/lgAdminNav";
import { AdminLocaleProvider } from "@/lib/adminI18n/AdminLocaleProvider";

// Real LocalGifts red (matches the customer/business apps' own brand
// color, e.g. RevealScreen.jsx's confetti palette) — NOT this admin app's
// `--primary` token, which is actually the Locals Choice gold. Using that
// would make the two portals look like the same brand, defeating the
// whole point of a visually distinct LG portal.
const BRAND = (
  <span data-no-translate>
    Local<span className="text-[#D4273A]">Gifts</span>
    <span className="ml-1.5 text-xs font-normal text-muted-fg">Admin</span>
  </span>
);

export default function LgAdminLayout({ children }) {
  const { role, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && role !== "admin") router.replace("/");
  }, [loading, role, router]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
      </div>
    );
  }

  if (role !== "admin") return null;

  return (
    <AdminLocaleProvider>
    <div className="flex h-dvh overflow-hidden">
      <div className="hidden lg:flex lg:flex-shrink-0">
        <AdminSidebar groups={lgAdminNavGroups} homeHref="/lg-admin" brand={BRAND} />
      </div>

      <div className="flex flex-1 flex-col overflow-hidden">
        <AdminHeader groups={lgAdminNavGroups} homeHref="/lg-admin" brand={BRAND} />

        <main className="flex-1 overflow-y-auto bg-background">
          {children}
        </main>
      </div>
    </div>
    </AdminLocaleProvider>
  );
}
