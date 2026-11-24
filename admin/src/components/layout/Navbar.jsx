"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

export default function Navbar() {
  const { user, role, loading, logout } = useAuth();
  const pathname = usePathname();

  if (pathname.startsWith("/admin")) return null;
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-surface/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="text-base font-semibold tracking-tight text-charcoal">
            Locals<span className="text-gold" data-no-translate>Choice</span>
          </span>
        </Link>

        <nav className="flex items-center gap-2">
          {loading ? (
            <div className="h-8 w-20 animate-pulse rounded-md bg-surface-muted" />
          ) : user ? (
            <motion.div
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3"
            >
              <span className="hidden text-sm text-muted-fg sm:block">
                {user.name ?? user.email}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="gap-1.5 text-muted-fg hover:text-charcoal"
              >
                <LogOut size={15} />
                Logout
              </Button>
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <Button
                asChild
                size="sm"
                className="bg-gold text-black hover:bg-gold-hover"
              >
                <Link href="/login">Login</Link>
              </Button>
            </motion.div>
          )}
        </nav>
      </div>
    </header>
  );
}
