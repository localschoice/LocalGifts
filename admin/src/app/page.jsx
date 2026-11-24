"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import LoginForm from "@/components/forms/LoginForm";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user?.role === "admin") {
      // Review-doc item 4 ("LG-Only Admin") — the real, DB-backed scope
      // (migration 169) decides which portal this account lands in. Every
      // pre-existing admin account defaults to scope='all' and keeps
      // landing on /admin exactly as before — this is purely additive.
      router.replace(user.scope === "lg" ? "/lg-admin" : "/admin");
    } else if (user?.role === "partner") {
      router.replace("/business");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-charcoal" />
      </div>
    );
  }

  if (user?.role === "admin" || user?.role === "partner") return null;

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <LoginForm showFill />
      </div>
    </div>
  );
}
