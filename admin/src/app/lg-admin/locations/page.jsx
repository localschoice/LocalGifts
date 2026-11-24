"use client";

// Locked to LocalGifts — same real list/data (GiveBusinessesList) as
// /admin/locations?product=lg, just with the LC/LG toggle UI hidden (see
// LocationsPage's `lockProduct` prop). `basePath` keeps every row click and
// create-redirect inside /lg-admin's own chrome (the real [id] detail route
// is re-exported at lg-admin/locations/[id]).
import LocationsPage from "@/app/admin/locations/page.jsx";

export default function LgAdminLocationsPage() {
  return <LocationsPage lockProduct="lg" basePath="/lg-admin/locations" />;
}
