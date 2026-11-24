"use client";

/**
 * A delivery area's center (and radius rings) with the locations assigned to it (gold) and eligible but not assigned (blue outline).
 * Google Maps (19 Nov 2026).
 */
import GoogleMapView from "@/components/admin/GoogleMapView";

export default function DeliveryAreaLocationsMap({ area, assigned = [], eligible = [] }) {
  if (!area.center) {
    return (
      <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-fg">
        This area&apos;s center (Area/City) has no coordinates set — nothing to plot yet.
      </div>
    );
  }
  const c = area.center;
  const assignedIds = new Set(assigned.map((row) => row.location?.id).filter(Boolean));
  const unassignedEligible = eligible.filter((loc) => !assignedIds.has(loc.id));
  const circles = [];
  if (area.match_type === "radius" && area.radius_max_km != null) circles.push({ id: "max", lat: c.lat, lng: c.lng, radiusM: Number(area.radius_max_km) * 1000, color: "#C9A96A" });
  if (area.match_type === "radius" && Number(area.radius_min_km) > 0) circles.push({ id: "min", lat: c.lat, lng: c.lng, radiusM: Number(area.radius_min_km) * 1000, color: "#C9A96A", dashed: true, fillOpacity: 0 });
  const markers = [
    { id: "center", lat: c.lat, lng: c.lng, style: "center", label: `${area.center_name} (center)`, labelOpen: true },
    ...assigned.filter((row) => row.location?.coordinates?.lat != null).map((row) => ({ id: `a-${row.location.id}`, lat: row.location.coordinates.lat, lng: row.location.coordinates.lng, style: "sand", label: `${row.location.name} — assigned` })),
    ...unassignedEligible.filter((loc) => loc.coordinates?.lat != null).map((loc) => ({ id: `e-${loc.id}`, lat: loc.coordinates.lat, lng: loc.coordinates.lng, style: "eligible", label: `${loc.name} — eligible, not assigned` })),
  ];
  return <GoogleMapView center={{ lat: c.lat, lng: c.lng }} zoom={12} markers={markers} circles={circles} className="relative z-0 h-80 rounded-md border border-border" testId="delivery-area-map" />;
}
