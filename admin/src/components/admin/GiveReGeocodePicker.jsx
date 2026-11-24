"use client";

/**
 * Give Admin (track 02) — TASK 2: Business Detail's re-geocode action.
 * Same real search+map interaction as `local-gifts/src/components/shared/
 * AddressMapPickerMap.jsx` (self-registration's own address picker) — that
 * file can't be imported directly (a different Next.js app/package, no
 * cross-app node_modules resolution), so this is a real port of the same
 * pattern into the admin app's own components/conventions (shadcn `Input`,
 * `giveBusinessService.searchAddress` instead of `geocodeApi`), not a
 * second, differently-designed picker.
 *
 * Candidate search hits the EXISTING public `GET /api/geocode/search`
 * (see giveBusinessService.js's own comment) — this component only adds
 * the "confirm and commit" half that's genuinely new to this task.
 */
import { useEffect, useRef, useState } from "react";
import GoogleMapView from "@/components/admin/GoogleMapView";
import { Search, Loader2 } from "lucide-react";
import { giveBusinessService } from "@/services/giveBusinessService";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const newSession = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export default function GiveReGeocodePicker({ initialAddress, currentCoordinates, onCommit, committing }) {
  const [query, setQuery] = useState(initialAddress ?? "");
  const [results, setResults] = useState([]);
  const [picked, setPicked] = useState(currentCoordinates ?? null);
  const [resolving, setResolving] = useState(false);
  const debounceRef = useRef(null);
  const sessionRef = useRef(null);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  function handleQueryChange(next) {
    setQuery(next);
    clearTimeout(debounceRef.current);
    if (next.trim().length < 3) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        if (!sessionRef.current) sessionRef.current = newSession();
        const res = await giveBusinessService.searchAddress(next.trim(), sessionRef.current);
        setResults(res ?? []);
      } catch {
        setResults([]);
      }
    }, 500);
  }

  async function pickResult(r) {
    setQuery(r.label);
    setResults([]);
    if (r.lat != null && r.lng != null) { setPicked({ lat: r.lat, lng: r.lng }); return; }
    // Google suggestion: coordinates come from Place Details (ends the billing session).
    const session = sessionRef.current;
    sessionRef.current = null;
    setResolving(true);
    try {
      const place = await giveBusinessService.placeDetails(r.place_id, session);
      if (place?.label) setQuery(place.label);
      if (place?.lat != null && place?.lng != null) setPicked({ lat: place.lat, lng: place.lng });
    } catch {
      // keep the typed text; the admin can still tap the map
    } finally {
      setResolving(false);
    }
  }

  const center = picked ?? { lat: 52.3885317, lng: 4.6388048 }; // Haarlem — same reference default the customer app already uses

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-1 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Search for an address…"
          className="pl-9"
          aria-label="Search for a corrected address"
          aria-busy={resolving}
        />
        {resolving && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-fg" aria-hidden="true" />}
        {results.length > 0 && (
          <div className="absolute z-1000 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-border bg-surface shadow-md">
            {results.map((r, i) => (
              <button
                key={r.place_id ?? `${r.lat}-${r.lng}-${i}`}
                type="button"
                onClick={() => pickResult(r)}
                className="block w-full cursor-pointer truncate px-3 py-2 text-left text-sm hover:bg-surface-muted"
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <GoogleMapView
        center={center}
        zoom={picked ? 16 : 12}
        recenterKey={picked ? `${picked.lat},${picked.lng}` : "none"}
        markers={picked ? [{ id: "pick", lat: picked.lat, lng: picked.lng, style: "gold", draggable: true }] : []}
        onMapClick={(lat, lng) => setPicked({ lat, lng })}
        onMarkerDragEnd={(_id, lat, lng) => setPicked({ lat, lng })}
        className="h-56 w-full rounded-lg border border-border"
        testId="regeocode-map"
      />
      <p className="text-xs text-muted-fg">Search above, tap the map, or drag the marker — then commit.</p>

      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={!picked || committing || resolving}
          // 2nd argument (the address text in the box) is additive - existing callers that only read the first are unaffected.
          onClick={() => onCommit(picked, query)}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {committing && <Loader2 size={13} className="animate-spin" />}
          Save corrected location
        </Button>
      </div>
    </div>
  );
}
