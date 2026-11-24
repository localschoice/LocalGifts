"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminHeader from "@/components/admin/AdminHeader";

export default function AdminLayout({ children }) {
  const { role, scope, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (role !== "admin") {
      router.replace("/");
      return;
    }
    // Review-doc item 4 ("LG-Only Admin") — only the bare /admin entry
    // point redirects an LG-scoped account to its own portal (matches the
    // literal ask: "take me to local gifts portal" on login/landing).
    // Deliberately NOT a blanket /admin/* bounce — every LG-relevant page
    // (including Give's own tabs/detail routes) is now natively mounted
    // under /lg-admin/* too (see lgAdminNav.js), with every reused page's
    // own internal links made portal-aware (@/lib/adminPortal) so normal
    // navigation never leaves /lg-admin once there. Typing a classic
    // /admin/... URL directly still works for an LG-scoped account
    // (disclosed, not hardened — a deeper per-route scope check is a
    // separate task from "fix the navigation loopholes").
    if (scope === "lg" && pathname === "/admin") router.replace("/lg-admin");
  }, [loading, role, scope, pathname, router]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
      </div>
    );
  }

  if (role !== "admin" || (scope === "lg" && pathname === "/admin")) return null;

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Sidebar — desktop only */}
      <div className="hidden lg:flex lg:flex-shrink-0">
        <AdminSidebar />
      </div>

      {/* Main area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile header */}
        <AdminHeader />

        <main className="flex-1 overflow-y-auto bg-background">
          {children}
        </main>
      </div>
    </div>
  );
}
