"use client";

/**
 * Give Admin — Businesses directory (direct user request). A real
 * browse/search entry point into Business Detail, living inside the Give
 * section's own nav.
 *
 * The actual list now lives in the shared `GiveBusinessesList` component
 * (`components/admin/GiveBusinessesList.jsx`) — extracted so it's also
 * reusable from `/admin/locations` (a LocalChoice/LocalGifts toggle, direct
 * user request). This route keeps working exactly as before.
 */
import { usePathname } from "next/navigation";
import GiveBusinessesList from "@/components/admin/GiveBusinessesList";
import { getAdminBasePath } from "@/lib/adminPortal";

export default function GiveBusinessesPage() {
  const giveBase = getAdminBasePath(usePathname()) + "/give";
  return <GiveBusinessesList rowHref={(id) => `${giveBase}/business/${id}`} />;
}
