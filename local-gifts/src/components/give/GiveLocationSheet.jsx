'use client';

/**
 * TASK 7 — Give's "Change" location picker (spec §2, screens `L1`/`L2`).
 * Mechanical foundation reused from `LocationSheet.jsx` (Discover's own,
 * real, working picker) via the shared `useGeolocation` hook — see that
 * hook's own header comment for the extraction reasoning.
 *
 * Real, deliberate scope decision (documented, not silently dropped): the
 * supplied L1/L2 mocks show a second row, "Another location" / "Search by
 * name or place type", alongside "Near me". This is NOT built here.
 * Investigated first: spec §2's own written text only ever describes TWO
 * real location states for Give — Haarlem (the fallback) and Near me
 * (geolocation) — nowhere does it describe a free-text "search a location
 * by name" mechanism, and there is no backend endpoint anywhere in this
 * codebase that geocodes an arbitrary typed place name to coordinates
 * (confirmed: `LocationSheet.jsx`, Discover's own fully-shipped picker,
 * doesn't have this either — Haarlem + Near me + a radius slider is its
 * entire feature set). Per the pack's own source-of-truth order, written
 * spec rules outrank a visual's example content — building a fabricated
 * "search by name" control with no real geocoding behind it would be
 * exactly the kind of unbacked feature `docs/WORKING_STYLE.md` principle
 * #3 exists to prevent. This picker offers exactly the two REAL options:
 * Haarlem and Near me — matching `LocationSheet.jsx`'s own precedent
 * (minus the radius slider — Give has no customer-facing radius control,
 * see `giveStore.js`'s own `radiusKm` comment for that investigation).
 *
 * Sub-states:
 *   'list' — Haarlem / Near me rows (the sheet's default view)
 *   'l1'   — the pre-permission explanation card (spec: "Near me starts
 *            with a pre-permission explanation, THEN the OS request" —
 *            `useGeolocation`'s real `getCurrentPosition` call only fires
 *            once "Use near me" is tapped here, never on sheet open)
 *
 * On any geolocation FAILURE, this sheet closes and `giveStore.locationError`
 * is set — the L2 banner then renders on the underlying page
 * (`GiveLocationHeader.jsx`), per spec: not a sheet state, a persistent
 * inline banner on whichever screen the customer was already on.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { MapPin, Navigation, Info, X, Check, Loader2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveStore } from '@/stores/giveStore';
import { useGeolocation } from '@/hooks/useGeolocation';
import { MarqueeText } from '@/components/shared/MarqueeText';

export function GiveLocationSheet() {
  const { t } = useLocalization();
  const router = useRouter();
  const store = useGiveStore();
  const applyReferencePoint = useGiveStore((s) => s.applyReferencePoint);
  const setLocationError = useGiveStore((s) => s.setLocationError);

  const [substate, setSubstate] = useState('list');

  const { locate, locating } = useGeolocation({
    // Direct user request (2026-09-10): `label` is now the real reverse-
    // geocoded address ("Kruisweg 70, 2011 LE Haarlem") when
    // `useGeolocation` resolved one — falls back to the plain "Near me"
    // text only if that lookup itself failed (see that hook's own header
    // comment). Distance/results were already computed from `lat`/`lng`
    // directly, never from the label — this only changes what's DISPLAYED.
    onSuccess: ({ lat, lng, label }) => {
      // activate_near_me semantics (functional_logic.py, already ported
      // into TASK 2's engine): activates only on permission success AND a
      // usable coordinate pair — exactly this callback's own precondition.
      applyReferencePoint({ label: label || t('give.location.near_me', 'Near me'), lat, lng }, { nearMe: true });
      close();
    },
    onError: (message) => {
      setLocationError(message);
      close();
    },
  });

  function useHaarlem() {
    if (store.defaultReferencePoint) applyReferencePoint(store.defaultReferencePoint, { nearMe: false });
    close();
  }

  function close() {
    router.back();
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{t('give.location.title', 'Change location')}</SheetTitle>
          {/* TASK 10 audit fix: this was wrongly reusing `give.place.clear_search`
              (real text "Clear search") as this button's aria-label — a
              genuine mislabel a screen-reader user would have heard as
              "Clear search, button" on what is actually the sheet's Close
              control. Own dedicated key now. */}
          <button type="button" onClick={close} aria-label={t('give.location.close', 'Close')} className="flex size-8 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/70">
            <X className="size-4" />
          </button>
        </SheetHeader>

        {/* motion.dev, direct user request — the list⇄l1 substate switch now
            crossfades (`mode="wait"` so the outgoing view fully clears before
            the incoming one enters, avoiding an overlap in this fairly
            tight sheet) instead of snapping instantly; was `animate-in
            fade-in slide-in-from-bottom-1` (tailwindcss-animate) on l1 only,
            with no transition at all on the list state. */}
        <SheetBody className="p-5">
          <AnimatePresence mode="wait">
            {substate === 'list' ? (
              // Premium pass, direct user request — same real choice-card
              // treatment DiscoverShell's own LocationSheet.jsx already
              // established (soft `bg-muted` at rest, tinted `accent` fill +
              // ring + colored icon chip when selected), not the plain
              // bordered rows this used before.
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="space-y-2"
              >
                {/* TASK 10 audit fix: the active row used to be signaled by
                    border/text color alone (contract `location` states
                    `fallback`/`nearMe` — spec §10 "Do not rely on color alone
                    for selected... state"). Added `aria-pressed` (programmatic,
                    for AT) and a visible checkmark (non-color, for sighted
                    users who can't perceive the color difference). */}
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={useHaarlem}
                  aria-pressed={store.referencePoint?.label === 'Haarlem'}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold transition-colors ${
                    store.referencePoint?.label === 'Haarlem' ? 'bg-accent text-accent-foreground ring-1 ring-primary/30' : 'bg-muted text-foreground hover:bg-muted/70'
                  }`}
                >
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${store.referencePoint?.label === 'Haarlem' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                    <MapPin className="size-4" aria-hidden="true" />
                  </span>
                  {t('give.location.haarlem', 'Haarlem')}
                  {store.referencePoint?.label === 'Haarlem' && <Check className="ml-auto size-4" aria-hidden="true" />}
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => setSubstate('l1')}
                  aria-pressed={store.nearMeActive}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold transition-colors ${
                    store.nearMeActive ? 'bg-accent text-accent-foreground ring-1 ring-primary/30' : 'bg-muted text-foreground hover:bg-muted/70'
                  }`}
                >
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${store.nearMeActive ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                    <Navigation className="size-4" aria-hidden="true" />
                  </span>
                  {/* Direct user request — once resolved, shows the real
                      reverse-geocoded address ("Kruisweg 70, 2011 LE
                      Haarlem") as the row's own text, not just the generic
                      "Near me" label, with the same trailing confirmation
                      the mock asked for. Falls back to plain "Near me" when
                      the address itself is still that literal fallback text
                      (reverse lookup failed) — never shows a raw lat/lng. */}
                  <MarqueeText
                    className="flex-1"
                    text={
                      store.nearMeActive && store.referencePoint?.label && store.referencePoint.label !== t('give.location.near_me', 'Near me')
                        ? `${store.referencePoint.label}, ${t('give.location.near_me', 'Near me')} ✓`
                        : t('give.location.near_me', 'Near me')
                    }
                  />
                  {store.nearMeActive && <Check className="ml-auto size-4 shrink-0" aria-hidden="true" />}
                </motion.button>
              </motion.div>
            ) : (
              <motion.div
                key="l1"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="flex flex-col items-center gap-4 py-4 text-center"
              >
                <span className="flex size-16 items-center justify-center rounded-full bg-accent">
                  <Navigation className="size-6 text-primary" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold">{t('give.location.l1_title', 'Use your current location?')}</h2>
                  <p className="text-sm text-muted-foreground">{t('give.location.l1_subtitle', 'Find local Gifts based on where you are now.')}</p>
                </div>
                <p className="flex items-start gap-2 rounded-2xl bg-muted px-3.5 py-2.5 text-left text-xs text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {t('give.location.l1_privacy', 'We only use your location to show nearby Gifts.')}
                </p>
                {/* TASK 10 audit fix — same spinner treatment as the Results
                    screen's Retry CTA, matching the locked visual's own
                    primaryCta "Loading" state (spinner + label, not text-only). */}
                <Button onClick={locate} disabled={locating} className="w-full rounded-full" size="lg">
                  {locating && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {locating ? t('give.location.locating', 'Locating…') : t('give.location.use_near_me', 'Use near me')}
                </Button>
                <button type="button" onClick={() => setSubstate('list')} disabled={locating} className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted">
                  {t('give.location.not_now', 'Not now')}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </SheetBody>

        {substate === 'list' && (
          <SheetFooter>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {t('give.location.footer_note', 'Results are shown around this location.')}
            </p>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
