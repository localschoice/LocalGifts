"use client";

/**
 * Retired Give admin tab (27 Oct 2026, "Simplified gift mapping"): Wishes (R2), Matching, Taxonomy and Match Preview managed the old
 * wish / goal / attribute mapping, which no longer drives matching. Old links land on the Give overview instead of a dead page.
 */
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getAdminBasePath } from "@/lib/adminPortal";

export default function RetiredGiveTab() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => { router.replace(`${getAdminBasePath(pathname)}/give`); }, [router, pathname]);
  return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-muted-fg" /></div>;
}
