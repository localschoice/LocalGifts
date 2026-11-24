/**
 * Google Maps JavaScript API loader for Admin (19 Nov 2026: "Google Maps everywhere"). One script, loaded on first use with the public
 * browser key (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY). Every Admin map goes through components/admin/GoogleMapView.jsx.
 */
export const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

let loading = null;

export function loadGoogleMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error("Google Maps key missing"));
  loading ??= new Promise((resolve, reject) => {
    window.__lgAdminGoogleMapsReady = () => resolve(window.google.maps);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&callback=__lgAdminGoogleMapsReady&loading=async&v=weekly&region=NL&language=en`;
    script.async = true;
    script.onerror = () => { loading = null; reject(new Error("Google Maps could not load")); };
    document.head.appendChild(script);
  });
  return loading;
}

const PIN = (fill, stroke = "#1f1f1f", dot = "#fff") => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="1"><path d="M12 22s8-6.6 8-12a8 8 0 1 0-16 0c0 5.4 8 12 8 12Z"/><circle cx="12" cy="10" r="3" fill="${dot}" stroke="none"/></svg>`;
const DOT = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="#1f1f1f" stroke="#C9A96A" stroke-width="1.5"><circle cx="12" cy="12" r="6"/></svg>`;

/** The pin styles Admin used before: gold (default), grey, blue-outline (eligible), dark dot (area center). */
export const PIN_STYLES = {
  gold: { svg: PIN("#C9A227"), size: 32, anchor: "bottom" },
  sand: { svg: PIN("#C9A96A"), size: 28, anchor: "bottom" },
  grey: { svg: PIN("#9CA3AF"), size: 22, anchor: "bottom" },
  eligible: { svg: PIN("#fff", "#3b82f6", "#3b82f6"), size: 22, anchor: "bottom" },
  center: { svg: DOT, size: 26, anchor: "center" },
};

export function iconFor(maps, style = "gold") {
  const s = PIN_STYLES[style] ?? PIN_STYLES.gold;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(s.svg)}`,
    scaledSize: new maps.Size(s.size, s.size),
    anchor: new maps.Point(s.size / 2, s.anchor === "center" ? s.size / 2 : s.size),
  };
}
