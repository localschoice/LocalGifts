'use client';

/**
 * discover.location (spec §3, screen 038, mock 038_K02_Location_and_Radius.png)
 * — TASK 23 Part F, revised per direct user instruction: same true-overlay
 * treatment as FiltersSheet.jsx (see that file's own header comment for the
 * full intercepting-route reasoning) — rendered from both
 * @modal/(.)discover/location/page.js (intercepted, opens on top of
 * whatever page linked to it) and discover/location/page.js (the
 * non-intercepted fallback for a direct/hard load).
 *
 * UXUI pack §3 ("Home — targeted update") — direct user request: "LocalGifts
 * should use all cities currently included in Haarlem & Coast in Locals
 * Choice... keep the city source aligned with LC rather than maintaining a
 * separate hardcoded LocalGifts city list." This used to offer exactly one
 * hardcoded city (Haarlem); now offers the real 8-city "Haarlem & Coast"
 * list (`GET /api/lg/cities`, `useHaarlemCoastCitiesQuery` — the same
 * endpoint/hook built for the new Preferences screen's own city picker, not
 * a second implementation) vs. "Near me" (real navigator.geolocation
 * permission flow) vs. radius slider including "25+ km" (sends NO
 * radius_km at all — TASK 21's real "omit = no cap" contract, not a large-
 * number workaround).
 *
 * Denial/unavailable (§20.1, DIS-05): the geolocation failure handler
 * NEVER writes any draft point — the draft (seeded from the store's prior
 * point: Haarlem or an earlier successful "Near me") simply stays as-is,
 * and since the store itself is also never touched until "Apply location",
 * its real referencePoint can't regress to `{0,0}` either way.
 *
 * Both the location point AND the radius are held as page-local draft
 * state and committed together on "Apply location" — matching mock 038's
 * single CTA, which implies one combined commit, not location applying
 * immediately while radius alone waits.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, Navigation, MapPin, Info } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { MarqueeText } from '@/components/shared/MarqueeText';
import { geocodeApi } from '@/services/api';
import { useHaarlemCoastCitiesQuery } from '@/hooks/useCustomerProfile';

const RADIUS_STEPS = [1, 2, 5, 10, 25, null]; // null = "25+ km" (no cap)

// Local, self-contained dictionary — same pattern as
// components/reveal/RevealScreen.jsx's own `R` object. Deliberately NOT
// added to lib/i18n/en.js/nl.js (parallel work is touching those files).
const COPY = {
  en: {
    title: 'Location & distance',
    close: 'Close',
    cities: 'Cities',
    useMyCurrentLocation: 'Use my current location',
    locating: 'Locating…',
    currentLocationConfirmed: 'Current location ✓',
    labelledCurrentLocation: (label) => `${label}, Current location ✓`,
    fallbackCurrentLocationLabel: 'Current location',
    geoUnavailable: 'Location services are not available on this device, keeping your selected city.',
    geoInsecureContext: "This page isn't loaded securely, so your browser won't share your location here.",
    geoStuck: "Couldn't determine your location right now, keeping your previous location.",
    geoPermissionDenied: 'Location permission was denied, keeping your previous location.',
    geoTimeout: "Couldn't get your location in time, keeping your previous location. Try again.",
    geoGenericFailure: "Couldn't determine your location right now, keeping your previous location.",
    distance: 'Distance',
    oneKm: '1 km',
    tenKm: '10 km',
    twentyFivePlusKm: '25-50 km',
    within: (km) => `Within ${km} km`,
    resultsNote: 'Results are shown around this location.',
    applyLocation: 'Apply location',
  },
  nl: {
    title: 'Locatie & afstand',
    close: 'Sluiten',
    cities: 'Steden',
    useMyCurrentLocation: 'Gebruik mijn huidige locatie',
    locating: 'Bezig met zoeken…',
    currentLocationConfirmed: 'Huidige locatie ✓',
    labelledCurrentLocation: (label) => `${label}, Huidige locatie ✓`,
    fallbackCurrentLocationLabel: 'Huidige locatie',
    geoUnavailable: 'Locatievoorzieningen zijn niet beschikbaar op dit apparaat, je gekozen plaats blijft ingesteld.',
    geoInsecureContext: 'Deze pagina is niet beveiligd geladen, waardoor je browser hier je locatie niet kan delen.',
    geoStuck: 'Kon je locatie nu niet bepalen, je vorige locatie blijft ingesteld.',
    geoPermissionDenied: 'Locatietoegang is geweigerd, je vorige locatie blijft ingesteld.',
    geoTimeout: 'Kon je locatie niet op tijd bepalen, je vorige locatie blijft ingesteld. Probeer het opnieuw.',
    geoGenericFailure: 'Kon je locatie nu niet bepalen, je vorige locatie blijft ingesteld.',
    distance: 'Afstand',
    oneKm: '1 km',
    tenKm: '10 km',
    twentyFivePlusKm: '25-50 km',
    within: (km) => `Binnen ${km} km`,
    resultsNote: 'Resultaten worden getoond rond deze locatie.',
    applyLocation: 'Locatie toepassen',
  },
};

export function LocationSheet() {
  const router = useRouter();
  const store = useDiscoverStore();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const FALLBACK_CURRENT_LOCATION_LABEL = copy.fallbackCurrentLocationLabel;

  const [draftPoint, setDraftPoint] = useState(store.referencePoint);
  const [radiusKm, setRadiusKm] = useState(store.radiusKm);
  const [geoError, setGeoError] = useState(null);
  const [locating, setLocating] = useState(false);

  // UXUI pack §3 — the real "Haarlem & Coast" city list, not a single
  // hardcoded Haarlem option.
  const { data: cities, isLoading: citiesLoading } = useHaarlemCoastCitiesQuery();

  // Direct user request (2026-09-10) — is `draftPoint` a real geolocation
  // grant? Tracked by COORDINATES, not by string-matching `draftPoint.label`
  // (the old approach): the label is the real reverse-geocoded address
  // ("Kruisweg 70, 2011 LE Haarlem"), not a fixed "Current location"
  // string, so comparing it against that literal text would stop
  // recognizing the selection the moment reverse geocoding actually
  // succeeds. Generalized (was Haarlem-only) to check against EVERY real
  // city in the list — "current location" now correctly means "doesn't
  // match any known city," not just "isn't Haarlem."
  const isCitySelected = (point, city) => point != null && city?.coordinates != null && point.lat === city.coordinates.lat && point.lng === city.coordinates.lng;
  const isCurrentLocation = draftPoint != null && !(cities ?? []).some((city) => isCitySelected(draftPoint, city));

  const sliderIndex = RADIUS_STEPS.indexOf(radiusKm) === -1 ? RADIUS_STEPS.length - 1 : RADIUS_STEPS.indexOf(radiusKm);

  function useMyCurrentLocation() {
    if (!navigator.geolocation) {
      setGeoError(copy.geoUnavailable);
      return;
    }
    // Ported (2026-09-06) from a sibling project's own working "nearby"
    // feature (`local-choice/src/hooks/useUserLocation.js`), after a real
    // user report that the message-accuracy fix (§ below) alone didn't
    // make geolocation actually succeed. Two real safeguards that codebase
    // already has and this one didn't:
    if (!window.isSecureContext) {
      // Chrome (and most modern browsers) silently refuse geolocation on
      // an insecure origin (plain http, not localhost/https) — this
      // project's own real deployment IS https, so this specific branch
      // isn't the user's actual case, but it's a real, cheap guard against
      // a silent hang if ever hit (e.g. a future preview URL served over
      // plain http) rather than leaving "Locating…" spinning forever.
      setGeoError(copy.geoInsecureContext);
      return;
    }
    setLocating(true);
    setGeoError(null);
    // Belt-and-braces: some browsers/embedded webviews (e.g. an iframe
    // without `allow="geolocation"`, or a permissions-policy block) never
    // invoke EITHER getCurrentPosition callback at all when the request is
    // silently blocked, instead of erroring — the native `timeout` option
    // below only covers a *slow* fix, not "never responded, ever". This
    // independent timer forces the UI out of "Locating…" either way,
    // exactly the sibling project's own reasoning.
    let settled = false;
    const stuckTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setLocating(false);
      setGeoError(copy.geoStuck);
    }, 22_000);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (settled) return;
        settled = true;
        clearTimeout(stuckTimer);
        const { latitude: lat, longitude: lng } = position.coords;
        // Direct user request (2026-09-10): resolve the real address
        // instead of leaving the generic "Current location" label —
        // `GET /api/geocode/reverse` already exists (the self-registration
        // address picker uses it), see `geocode.service.js`'s own updated
        // header comment for the compact "street housenumber, postcode
        // city" format and its fallback ladder. A failure here (network
        // hiccup hitting our own backend, separate from the geolocation
        // grant itself) is swallowed, not surfaced as a location error —
        // the coordinates are still genuinely valid; only the label falls
        // back to the generic text.
        let label = FALLBACK_CURRENT_LOCATION_LABEL;
        try {
          const res = await geocodeApi.reverse(lat, lng);
          label = res.data?.label || FALLBACK_CURRENT_LOCATION_LABEL;
        } catch {
          // keep the fallback label — coordinates below are unaffected
        }
        setLocating(false);
        setDraftPoint({ label, lat, lng });
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(stuckTimer);
        // Real bug found and fixed (2026-09-05, user-reported): this
        // handler used to show "Location permission was denied" for EVERY
        // geolocation failure, regardless of `error.code` — a real
        // GeolocationPositionError is one of three distinct causes
        // (PERMISSION_DENIED=1, POSITION_UNAVAILABLE=2, TIMEOUT=3). Per
        // this file's own established rule (§20.1, DIS-05): still NEVER
        // touches the draft point on any failure — the prior draft
        // (Haarlem or an earlier grant) simply stays active regardless of
        // which of the three this is; only the message shown is accurate.
        // ⚠️ If the browser genuinely reports code 1 (PERMISSION_DENIED),
        // no client code — this one or the sibling project's — can
        // override that; it means the browser/OS itself is refusing, and
        // needs fixing in browser or OS settings, not here.
        setLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError(copy.geoPermissionDenied);
        } else if (error.code === error.TIMEOUT) {
          setGeoError(copy.geoTimeout);
        } else {
          setGeoError(copy.geoGenericFailure);
        }
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 5 * 60_000 }
    );
  }

  function selectCity(city) {
    if (city.coordinates) setDraftPoint({ label: city.name, lat: city.coordinates.lat, lng: city.coordinates.lng });
  }

  // router.back() — see FiltersSheet.jsx's own comment on why this, not a
  // push to a computed href, is the correct dismissal for an intercepted
  // modal.
  function close() {
    router.back();
  }

  function applyLocation() {
    if (draftPoint) store.setReferencePoint(draftPoint);
    store.setRadiusKm(radiusKm);
    close();
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{copy.title}</SheetTitle>
          <button type="button" onClick={close} aria-label={copy.close} className="flex size-8 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/70">
            <X className="size-4" />
          </button>
        </SheetHeader>

        <SheetBody className="space-y-6 p-5">
          {/* Direct user bug fix ("premium look" pass) — these used to be
              plain bordered rows (a bare `border` + `border-primary` when
              selected), which read as a form control, not a real choice
              card. Restyled as soft `bg-muted` rows that pick up a full
              brand-accent treatment (tinted fill + ring + a colored icon
              chip) when selected — the same selected-state language the
              redesigned quick-filter chips on the Discover shell already
              use, not a new pattern. */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={useMyCurrentLocation}
              disabled={locating}
              className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold transition-colors disabled:opacity-50 ${
                isCurrentLocation ? 'bg-accent text-accent-foreground ring-1 ring-primary/30' : 'bg-muted text-foreground hover:bg-muted/70'
              }`}
            >
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${isCurrentLocation ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                <Navigation className="size-4" />
              </span>
              {/* Real gap found and fixed, user-reported (2026-09-06): this
                  button never reflected success once geolocation actually
                  resolved — same "selected" treatment the city rows below
                  get, plus the label itself now confirms success instead
                  of silently reverting to the same static text as if
                  nothing happened.
                  Direct user request (2026-09-10): once resolved, shows
                  the real reverse-geocoded address as the row's own text
                  ("Kruisweg 70, 2011 LE Haarlem — Current location ✓"),
                  not just the generic fallback text. */}
              <MarqueeText
                className="flex-1"
                text={
                  locating
                    ? copy.locating
                    : isCurrentLocation
                      ? draftPoint.label !== FALLBACK_CURRENT_LOCATION_LABEL
                        ? copy.labelledCurrentLocation(draftPoint.label)
                        : copy.currentLocationConfirmed
                      : copy.useMyCurrentLocation
                }
              />
            </button>
          </div>

          {/* UXUI pack §3 — the real "Haarlem & Coast" city list (was a
              single hardcoded Haarlem button). Same selected-state
              treatment every row in this sheet already uses. */}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">{copy.cities}</p>
            {citiesLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => <div key={i} className="h-[52px] animate-pulse rounded-2xl bg-muted" />)}
              </div>
            ) : (
              <div className="space-y-2">
                {(cities ?? []).map((city) => {
                  const selected = isCitySelected(draftPoint, city);
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => selectCity(city)}
                      className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold transition-colors ${
                        selected ? 'bg-accent text-accent-foreground ring-1 ring-primary/30' : 'bg-muted text-foreground hover:bg-muted/70'
                      }`}
                    >
                      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                        <MapPin className="size-4" />
                      </span>
                      {city.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {geoError && (
            <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {geoError}
            </p>
          )}

          <div className="space-y-3 rounded-2xl bg-muted/60 p-4">
            <p className="text-sm font-semibold text-foreground">{copy.distance}</p>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{copy.oneKm}</span>
              <span>{copy.tenKm}</span>
              <span>{copy.twentyFivePlusKm}</span>
            </div>
            <input
              type="range"
              min={0}
              max={RADIUS_STEPS.length - 1}
              step={1}
              value={sliderIndex}
              onChange={(e) => setRadiusKm(RADIUS_STEPS[Number(e.target.value)])}
              className="w-full accent-primary"
            />
            <p className="text-center text-sm font-bold text-primary">
              {radiusKm == null ? copy.twentyFivePlusKm : copy.within(radiusKm)}
            </p>
          </div>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" /> {copy.resultsNote}
          </p>
        </SheetBody>

        <SheetFooter>
          <Button className="w-full rounded-full" size="lg" onClick={applyLocation}>
            {copy.applyLocation}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
