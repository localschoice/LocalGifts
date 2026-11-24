"use client";

/**
 * A location's delivery zones: radius zones as circles (dashed for an open-ended "beyond X km" zone), postcode zones as grey pins, and
 * the location itself. Google Maps (19 Nov 2026).
 */
import GoogleMapView from "@/components/admin/GoogleMapView";

// A zone with no radius_max_km ("beyond X km") has no natural outer edge to draw: approximate one, dashed, so it stays visible.
function outerRadiusKm(zone) {
  if (zone.radius_max_km != null) return Number(zone.radius_max_km);
  return Number(zone.radius_min_km) + 2;
}

export default function DeliveryZonesMap({ locationCenter, zones = [] }) {
  const markers = [{ id: "location", lat: locationCenter.lat, lng: locationCenter.lng, style: "sand", label: "This location", labelOpen: true }];
  const circles = [];
  for (const zone of zones) {
    if (!zone.center) continue;
    const isActive = zone.status === "active";
    if (zone.match_type !== "radius") {
      markers.push({ id: `z-${zone.id}`, lat: zone.center.lat, lng: zone.center.lng, style: "grey", label: `${zone.name} — ${(zone.postcodes ?? []).length} postcodes${isActive ? "" : " (paused)"}` });
      continue;
    }
    circles.push({
      id: zone.id, lat: zone.center.lat, lng: zone.center.lng, radiusM: outerRadiusKm(zone) * 1000, color: isActive ? "#C9A96A" : "#9CA3AF",
      dashed: zone.radius_max_km == null, fillOpacity: isActive ? 0.08 : 0.04,
      label: `${zone.name} — ${zone.radius_min_km}–${zone.radius_max_km ?? "∞"} km · €${Number(zone.fee).toFixed(2)}${isActive ? "" : " (paused)"}`,
    });
  }
  return <GoogleMapView center={locationCenter} zoom={11} markers={markers} circles={circles} className="relative z-0 h-72 rounded-md border border-border" testId="delivery-zones-map" />;
}
