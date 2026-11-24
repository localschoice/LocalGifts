import { useState, useCallback, useEffect, useRef } from "react";

const STORAGE_KEY = "lc_user_coords";

function readCached() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCached(coords) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(coords)); } catch { /* noop */ }
}

// Geolocation permission is only ever requested via `request()` (never automatically).
// Once granted, coords are cached in sessionStorage so navigating between pages within
// the same browser tab session reuses them instead of prompting/fetching again.
export function useUserLocation() {
  const [coords, setCoords] = useState(readCached);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState(null);
  // Once the user has explicitly blocked geolocation, the browser refuses to show its
  // native permission prompt again on our command — that's intentional browser security
  // behavior, not something a site can override. All we can do is keep listening (below)
  // in case they flip it back on themselves via the browser's own UI.
  const coordsRef = useRef(coords);
  coordsRef.current = coords;

  const fetchPosition = useCallback(() => {
    if (coordsRef.current) return;
    if (!navigator.geolocation) { setError("unsupported"); return; }
    // Chrome (and most modern browsers) silently refuse geolocation on an insecure
    // origin (plain http, not localhost) — getCurrentPosition's callbacks may never
    // fire at all rather than erroring, which is exactly "Locating… forever, nothing
    // happens". Catching it upfront gives an actual message instead of a silent hang.
    if (!window.isSecureContext) { setError("insecure"); return; }
    setError(null);
    setLocating(true);
    // Belt-and-braces: some browsers/embedded webviews (e.g. an iframe without
    // `allow="geolocation"`) never invoke either getCurrentPosition callback when
    // the request is blocked by permissions policy, instead of erroring — the
    // native 10s timeout below only covers a *slow* GPS fix, not "never asked at
    // all". This forces the UI out of "Locating…" either way.
    let settled = false;
    const stuckTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setError("unavailable");
      setLocating(false);
    }, 12000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(stuckTimer);
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        writeCached(next);
        setCoords(next);
        setLocating(false);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(stuckTimer);
        // GeolocationPositionError.code: 1 = PERMISSION_DENIED (the browser will refuse
        // to re-prompt), 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT — both 2 and 3 are
        // transient and permission is still granted, so mislabeling them "denied" both
        // shows the wrong "enable it in your browser settings" message AND wrongly
        // makes the caller think permission itself needs fixing.
        setError(err?.code === 1 ? "denied" : err?.code === 3 ? "timeout" : "unavailable");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, []);

  const request = useCallback(() => {
    fetchPosition();
  }, [fetchPosition]);

  // If we're currently blocked, watch the Permissions API for the user re-enabling
  // location themselves (e.g. via the browser's address-bar site-settings icon) —
  // no page reload or extra click needed, coords just start flowing once allowed.
  useEffect(() => {
    if (error !== "denied" || coords) return;
    if (!navigator.permissions?.query) return;
    let status;
    let handleChange;
    let cancelled = false;
    navigator.permissions.query({ name: "geolocation" }).then((s) => {
      if (cancelled) return;
      status = s;
      handleChange = () => {
        if (status.state === "granted" || status.state === "prompt") fetchPosition();
      };
      status.addEventListener("change", handleChange);
    }).catch(() => { /* Permissions API unsupported for "geolocation" in this browser */ });
    return () => {
      cancelled = true;
      if (status && handleChange) status.removeEventListener("change", handleChange);
    };
  }, [error, coords, fetchPosition]);

  return { coords, request, locating, error };
}
