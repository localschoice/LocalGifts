"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessSession } from "@/hooks/useBusiness";
import { canAccessPage } from "@/lib/businessAccess";
import { businessNavItems } from "@/components/business/businessNav";
import BusinessSidebar from "@/components/business/BusinessSidebar";
import BusinessHeader from "@/components/business/BusinessHeader";

function pageKeyForPathname(pathname) {
  const item = businessNavItems.find((i) => (i.exact ? pathname === i.href : pathname.startsWith(i.href)));
  return item?.page ?? null;
}

export default function BusinessLayout({ children }) {
  const { role, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // The set-password page is public — anyone with an invite link lands there
  // before they have a session at all, so it's exempt from the role gate and
  // the dark Business OS shell (it uses the shared light login styling).
  const isPublic = pathname?.startsWith("/business/set-password");

  const { data: session, isLoading: sessionLoading } = useBusinessSession({
    enabled: !isPublic && !loading && role === "partner",
  });

  const currentPage = pageKeyForPathname(pathname ?? "");
  const hasAccess = !currentPage || canAccessPage(session, currentPage);
  // First nav item this role/permission set can actually reach — where a
  // Manager/Staff member lands instead of the Owner-only Overview, and where
  // anyone gets bounced back to if they navigate straight to a locked URL.
  const firstAllowedHref = businessNavItems.find((i) => canAccessPage(session, i.page))?.href;

  useEffect(() => {
    if (isPublic || loading) return;
    if (role !== "partner") {
      router.replace("/");
      return;
    }
    if (!sessionLoading && session && !hasAccess && firstAllowedHref) {
      router.replace(firstAllowedHref);
    }
  }, [isPublic, loading, role, router, sessionLoading, session, hasAccess, firstAllowedHref]);

  if (isPublic) return children;

  if (loading || (role === "partner" && sessionLoading)) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
      </div>
    );
  }

  if (role !== "partner") return null;
  if (!hasAccess) return null;

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Sidebar — desktop only */}
      <div className="hidden lg:flex lg:flex-shrink-0">
        <BusinessSidebar />
      </div>

      {/* Main area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile header */}
        <BusinessHeader />

        <main className="flex-1 overflow-y-auto bg-background">
          {children}
        </main>
      </div>
    </div>
  );
}
