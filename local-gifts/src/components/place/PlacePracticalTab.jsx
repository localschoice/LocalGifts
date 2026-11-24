'use client';

/**
 * Place Detail — Practical tab (UXUI pack §4, "Store / Place — exact
 * 6-view structure": address+map, opening hours, contact, route planning,
 * "useful information" facilities). Replaces `PlaceLocationTab.jsx` —
 * same real address/map/hours/directions content that file already had,
 * PLUS Contact (phone/email/website, moved here from the old About tab —
 * this is where the mock puts it, not About) and a real facilities icon
 * row.
 *
 * Facilities row: the mock wants reservations/suitable-for-groups/
 * wheelchair-accessible/pets-allowed/children-welcome icons. No
 * reservation flag exists anywhere in this schema. The other four DO have
 * real backing columns already used elsewhere on this page (`features`:
 * wheelchair_accessible/pet_friendly/parking/terrace/outdoor_seating;
 * `suitable_for`: groups/kids/families/adults) — this reads those two
 * columns directly (not the full `collectLocationTagLabels()` merge, which
 * also pulls in free-text cuisine/product tags that aren't "facilities")
 * and maps only the recognized facility values to a real icon. Anything
 * else in those two columns, or "reservations" (no data), is simply not
 * shown — never a fabricated icon for data that doesn't exist.
 *
 * UXUI pack visual pass (Place mock "Practical"): the tab reads as plain
 * icon rows under bold section headings (Address / Opening hours /
 * Contact / Useful information) instead of boxed cards, with one outlined
 * "Plan route" button. The old "Directions" + "Open in Maps" pair both
 * opened the same Google Maps URL, so they're now the one button.
 */
import dynamic from 'next/dynamic';
import { formatStoreAddress } from '@/lib/storeAddress';
import { useState } from 'react';
import { motion } from 'motion/react';
import {
  MapPin, Copy, Check, Navigation2, Clock, Phone, Globe, Mail, ChevronRight,
  Accessibility, PawPrint, Users, Baby, ParkingCircle, TreePine, Armchair,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { DAY_LABEL_KEYS } from './placeConstants';
import { getWeeklyPeriods } from '@/lib/openingStatus';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

const PlaceLocationMap = dynamic(() => import('@/components/discover/PlaceLocationMap'), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full rounded-2xl" />,
});

const DAY_ORDER = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

// Raw column value -> {icon, labelKey, fallback}. Only values with a real,
// recognizable "facility" meaning get an entry — everything else in
// `features`/`suitable_for` is just skipped here (still shown elsewhere,
// e.g. Overview's key facts, as a plain tag — not lost, just not treated
// as a facility icon).
const FACILITY_MAP = {
  wheelchair_accessible: { icon: Accessibility, labelKey: 'place.practical.facility.wheelchair', fallback: 'Wheelchair accessible' },
  pet_friendly: { icon: PawPrint, labelKey: 'place.practical.facility.pets', fallback: 'Pets allowed' },
  groups: { icon: Users, labelKey: 'place.practical.facility.groups', fallback: 'Good for groups' },
  kids: { icon: Baby, labelKey: 'place.practical.facility.kids', fallback: 'Children welcome' },
  families: { icon: Baby, labelKey: 'place.practical.facility.families', fallback: 'Family friendly' },
  parking: { icon: ParkingCircle, labelKey: 'place.practical.facility.parking', fallback: 'Parking available' },
  outdoor_seating: { icon: TreePine, labelKey: 'place.practical.facility.outdoor', fallback: 'Outdoor seating' },
  terrace: { icon: Armchair, labelKey: 'place.practical.facility.terrace', fallback: 'Terrace' },
};

export function collectFacilities(place) {
  const raw = [...(place?.features ?? []), ...(place?.suitable_for ?? [])];
  const seen = new Set();
  const facilities = [];
  for (const value of raw) {
    const entry = FACILITY_MAP[value];
    if (entry && !seen.has(value)) {
      seen.add(value);
      facilities.push(entry);
    }
  }
  return facilities;
}

const formatPeriods = (periods) => periods.map((p) => `${p.open}–${p.close}`).join(', ');

function formatExceptionDate(dateStr, locale) {
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${dateStr}T00:00:00Z`));
}

// A4: upcoming dated exceptions, shown next to the weekly hours, which stay visible. The note is the business's own text.
export function SpecialHours({ exceptions, className = 'ml-8 mt-2' }) {
  const { t, locale } = useLocalization();
  if (!exceptions?.length) return null;
  return (
    <div className={`${className} rounded-xl border border-amber-200 bg-amber-50/70 p-3`} data-testid="public-special-hours">
      <p className="text-[13px] font-bold text-navy">{t('A4.hours.exceptions', 'Special opening hours')}</p>
      <ul className="mt-1 space-y-1 text-[13px]">
        {exceptions.map((e) => {
          const periods = e.closed ? [] : (e.periods?.length ? e.periods : (e.open_time ? [{ open: e.open_time.slice(0, 5), close: e.close_time.slice(0, 5) }] : []));
          const dates = e.end_date ? `${formatExceptionDate(e.date, locale)} – ${formatExceptionDate(e.end_date, locale)}` : formatExceptionDate(e.date, locale);
          return (
            <li key={e.id ?? e.date} className="flex justify-between gap-3">
              <span className="text-navy/80">{dates}{e.note ? ` · ${e.note}` : ''}</span>
              <span className="shrink-0 text-right font-semibold text-navy">{periods.length ? formatPeriods(periods) : t('A4.hours.closed', 'Closed')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// `readOnly` (A3 Store Page preview only): contact details are plain text and the copy button is gone. Without it nothing here changes.
export function PlacePracticalTab({ place, mapLat, mapLng, mapsHref, readOnly = false }) {
  const { t } = useLocalization();
  const weekly = getWeeklyPeriods(place);
  const [copied, setCopied] = useState(false);
  const hasContact = place.contact?.phone || place.website || place.contact?.email;
  const facilities = collectFacilities(place);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formatStoreAddress(place.address, place.city?.name));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard permission denied or unavailable — no worse off than before, just no "Copied" feedback.
    }
  }

  return (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-4 lg:space-y-6">
      {place.address && (
        <motion.div variants={fadeUp} className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
            <div>
              <p className="text-[15px] font-bold text-navy">{t('place.practical.address', 'Address')}</p>
              <p className="text-sm text-navy/80" data-testid="place-address">{formatStoreAddress(place.address, place.city?.name)}</p>
            </div>
          </div>
          {!readOnly && (
            <button type="button" onClick={handleCopy} aria-label={t('place.practical.copy_address', 'Copy address')} className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted">
              {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
            </button>
          )}
        </motion.div>
      )}

      {mapsHref && (
        <motion.div variants={fadeUp}>
          <motion.a whileTap={{ scale: 0.98 }} href={mapsHref} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background py-3.5 text-[15px] font-semibold text-navy shadow-sm transition-colors hover:bg-muted">
            <Navigation2 className="size-5 text-primary" aria-hidden="true" /> {t('place.practical.directions', 'Directions')}
          </motion.a>
        </motion.div>
      )}

      {mapLat != null && mapLng != null && (
        <motion.div variants={fadeUp}>
          <PlaceLocationMap lat={mapLat} lng={mapLng} />
        </motion.div>
      )}

      {(place.weekly_hours || (place.opening_hours && Object.keys(place.opening_hours).length > 0)) && (
        <motion.div variants={fadeUp} id="place-opening-hours" className="scroll-mt-28 space-y-2">
          <h3 className="flex items-center gap-3 text-[15px] font-bold text-navy">
            <Clock className="size-5" aria-hidden="true" /> {t('place.practical.opening_hours', 'Opening hours')}
          </h3>
          <div className="space-y-0.5 pl-8 text-[13px]">
            {DAY_ORDER.map((day) => {
              const periods = weekly[day];
              if (periods.length === 0 && readOnly) return null;
              return (
                <div key={day} className="flex justify-between gap-3 text-[13px]" data-testid={`public-hours-${day}`}>
                  <span className="text-navy/80">{t(DAY_LABEL_KEYS[day], day)}</span>
                  <span className={periods.length ? 'text-right text-navy' : 'text-muted-foreground'}>
                    {periods.length ? formatPeriods(periods) : t('A4.hours.closed', 'Closed')}
                  </span>
                </div>
              );
            })}
          </div>
          {!readOnly && <SpecialHours exceptions={place.special_dates} />}
        </motion.div>
      )}

      {hasContact && (
        <motion.div variants={fadeUp} className="space-y-3">
          <h3 className="text-[15px] font-bold text-navy">{t('place.practical.contact', 'Contact')}</h3>
          {readOnly ? (
            <div className="divide-y divide-border">
              {[[Phone, place.contact?.phone], [Globe, place.website], [Mail, place.contact?.email]].filter(([, value]) => value).map(([Icon, value]) => (
                <p key={value} className="flex items-center gap-3 py-2.5 text-sm text-navy">
                  <Icon className="size-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 flex-1 break-words">{value}</span>
                </p>
              ))}
            </div>
          ) : (
          <div className="divide-y divide-border">
            {place.contact?.phone && (
              <a href={`tel:${place.contact.phone.replace(/[^0-9+]/g, '')}`} className="flex items-center gap-3 py-2.5 text-sm text-navy transition-colors hover:text-primary">
                <Phone className="size-5 shrink-0" aria-hidden="true" /> <span className="flex-1">{place.contact.phone}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </a>
            )}
            {place.website && (
              <a href={place.website} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2.5 text-sm text-navy transition-colors hover:text-primary">
                <Globe className="size-5 shrink-0" aria-hidden="true" /> <span className="flex-1 truncate">{place.website}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </a>
            )}
            {place.contact?.email && (
              <a href={`mailto:${place.contact.email}`} className="flex items-center gap-3 py-2.5 text-sm text-navy transition-colors hover:text-primary">
                <Mail className="size-5 shrink-0" aria-hidden="true" /> <span className="flex-1 truncate">{place.contact.email}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </a>
            )}
          </div>
          )}
        </motion.div>
      )}

      {facilities.length > 0 && (
        <motion.div variants={fadeUp} className="space-y-3">
          <h3 className="text-lg font-extrabold text-navy">{t('place.practical.useful_info', 'Useful information')}</h3>
          <div className="space-y-3">
            {facilities.map(({ icon: Icon, labelKey, fallback }) => (
              <div key={labelKey} className="flex items-center gap-3">
                <Icon className="size-5 shrink-0 text-navy" aria-hidden="true" />
                <span className="text-sm text-navy">{t(labelKey, fallback)}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

    </motion.div>
  );
}
