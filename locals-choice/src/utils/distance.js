const EARTH_RADIUS_KM = 6371;

const toRad = (deg) => (deg * Math.PI) / 180;

// Straight-line distance between two {lat,lng} points, in kilometers.
export function getDistanceKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// "350 m away" under 1km, "1.4 km away" otherwise.
export function formatDistance(km, locale = "en") {
  if (km == null || Number.isNaN(km)) return null;
  if (km < 1) return locale === "nl" ? `${Math.round(km * 1000)} m` : `${Math.round(km * 1000)} m away`;
  const rounded = km < 10 ? km.toFixed(1) : Math.round(km);
  return locale === "nl" ? `${rounded} km` : `${rounded} km away`;
}
