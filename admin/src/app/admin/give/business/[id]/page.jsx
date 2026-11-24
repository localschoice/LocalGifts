"use client";

/**
 * Business Detail (spec §4; mock: LG_Give_Admin_FINAL.pdf page 2) — Give
 * Admin (track 02) TASK 2's real deliverable.
 *
 * The actual view now lives in the shared `GiveBusinessDetail` component
 * (`components/admin/GiveBusinessDetail.jsx`) — extracted so it can also be
 * rendered from `/admin/locations/[id]?product=lg` (direct user request:
 * a LocalChoice/LocalGifts toggle on the Locations page, since that page's
 * original detail view was built entirely for LocalChoice). This route
 * keeps working exactly as before, just as a thin wrapper.
 */
import { useParams, usePathname } from "next/navigation";
import GiveBusinessDetail from "@/components/admin/GiveBusinessDetail";
import { getAdminBasePath } from "@/lib/adminPortal";

export default function GiveBusinessDetailPage() {
  const { id } = useParams();
  const backHref = getAdminBasePath(usePathname()) + "/give";

  return <GiveBusinessDetail id={id} backHref={backHref} backLabel="Back" parentLabel="Businesses" showEditInLocationsLink />;
}
