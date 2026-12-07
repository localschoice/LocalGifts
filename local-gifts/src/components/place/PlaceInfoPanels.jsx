'use client';

/**
 * Store Page - the four independently expandable information sections (ONE MASTER 13 Nov 2026 §08 / V3-V4): Wat je hier kunt vinden,
 * Praktische informatie (address, copy, map, Route), Openingstijden (today in red, special dates) and Contact. All closed by default;
 * several may be open; the quick-info tiles open their panel. A panel without real published data is not rendered at all (no fake
 * clickable rows); unknown hours are never shown as "Gesloten".
 */
import dynamic from 'next/dynamic';
import { formatStoreAddress } from '@/lib/storeAddress';
import { useState } from 'react';
import { Utensils, MapPin, Clock, Phone, Mail, Globe, Copy, Check, Navigation2, Leaf, Store, ShoppingBag, Ticket, Flower2 } from 'lucide-react';
import { categoryColor } from '@/lib/categoryColors';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoPanel } from '@/components/shared/InfoPanel';
import { useLocalization } from '@/providers/LocalizationProvider';
import { getWeeklyPeriods, getLocalNow, resolveDayHours } from '@/lib/openingStatus';
import { DAY_LABEL_KEYS } from './placeConstants';
import { SpecialHours } from './PlacePracticalTab';
import { GooglePlaceMap } from './GooglePlaceMap';
import { StoreLinks } from './StoreLinks';

const PlaceLocationMap = dynamic(() => import('@/components/discover/PlaceLocationMap'), {
  ssr: false,
  loading: () => <Skeleton className="h-40 w-full rounded-xl" />,
});

const DAY_ORDER = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const formatPeriods = (periods) => periods.map((p) => `${p.open} – ${p.close}`).join(', ');

/** Today's weekday in the business's own timezone (not the viewer's). */
function todayKey(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: timeZone || 'Europe/Amsterdam' }).format(new Date()).toLowerCase();
  } catch {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Europe/Amsterdam' }).format(new Date()).toLowerCase();
  }
}

/** { monday: 'YYYY-MM-DD', ... }: the date of each weekday in the seven days from `today`. */
function weekDates(today) {
  const out = {};
  for (let i = 0; i < 7; i += 1) {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
    out[DAY_ORDER[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]] = date;
  }
  return out;
}

// the business category's own icon for the "Aanbod" row (the same icons Discover and the brand pages use)
const CATEGORY_ROW_ICON = { shops: ShoppingBag, eat_drink: Utensils, experiences: Ticket, services_care: Flower2 };

export const PLACE_PANELS = ['find', 'practical', 'hours', 'contact'];

// The card itself lives in components/shared/InfoPanel.jsx (shared with the Gift page); same markup and test ids as before.
const Panel = InfoPanel;

function Row({ icon, label, children, iconClass = 'text-primary', testId }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[13px]" data-testid={testId}>
      <span className={`mt-0.5 shrink-0 ${iconClass}`}>{icon}</span>
      <span className="w-28 shrink-0 font-bold text-navy">{label}</span>
      <span className="min-w-0 flex-1 text-navy/80 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

export function PlaceInfoPanels({ place, mapLat, mapLng, mapsHref, open, onToggle, readOnly = false }) {
  const { t, locale } = useLocalization();
  const [copied, setCopied] = useState(false);
  const label = (x) => (locale === 'nl' ? x.label_nl : x.label_en) ?? x.label_en ?? x.label_nl;

  // Store Page refinement V2 (client 25 Nov 2026): three business-level rows from `store_facts` (never the Gifts' own attributes); an empty
  // row is hidden and so is the whole section when none is left. Row icons use the business's own category colour.
  const facts = place.store_facts ?? { offer: [], features: [], options: [] };
  const factIconClass = categoryColor(facts.category_key).icon;
  // the section's own header tile too: the category's soft tint + its icon in the category colour (default red when unknown)
  const factTileClass = facts.category_key ? `${categoryColor(facts.category_key).tint.split(' ')[0]} ${factIconClass}` : undefined;
  const OfferIcon = CATEGORY_ROW_ICON[facts.category_key] ?? Utensils;
  const hasFind = (facts.offer?.length ?? 0) + (facts.features?.length ?? 0) + (facts.options?.length ?? 0) > 0;
  const hasPractical = !!place.address || (mapLat != null && mapLng != null);
  const weekly = getWeeklyPeriods(place);
  const hasHours = !!place.weekly_hours || (place.opening_hours && Object.keys(place.opening_hours).length > 0);
  const phone = place.contact?.phone; const email = place.contact?.email; const website = place.website;
  const hasContact = !!(phone || email || website);
  const today = todayKey(place.timezone);
  // Google hours (27 Nov 2026): each weekday row shows that day in the coming seven days, so holiday hours and closures appear in it.
  const fromGoogle = !!place.hours_from_google;
  const googleDays = fromGoogle && place.special_dates?.length ? weekDates(getLocalNow(place.timezone).date) : null;

  async function copyAddress() {
    try { await navigator.clipboard.writeText(formatStoreAddress(place.address, place.city?.name)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  }

  return (
    <div className="space-y-2.5" data-testid="place-panels">
      {hasFind && (
        <Panel id="find" icon={OfferIcon} tileClass={factTileClass} title={t('sp.find.title', 'What you’ll find here')} sub={t('sp.find.sub', 'What’s on offer, features and available options.')} open={open.has('find')} onToggle={onToggle}>
          {facts.offer?.length > 0 && (
            <Row icon={<OfferIcon className="size-4" aria-hidden="true" />} iconClass={factIconClass} label={t('sp.find.offer', 'What’s on offer')} testId="place-find-offer">
              {facts.offer.map(label).join(' · ')}
            </Row>
          )}
          {facts.features?.length > 0 && (
            <Row icon={<Leaf className="size-4" aria-hidden="true" />} iconClass={factIconClass} label={t('sp.find.features', 'Features & facilities')} testId="place-find-features">
              {facts.features.map(label).join(' · ')}
            </Row>
          )}
          {facts.options?.length > 0 && (
            <>
              <Row icon={<Store className="size-4" aria-hidden="true" />} iconClass={factIconClass} label={t('sp.find.options', 'Available options')} testId="place-find-options">
                {facts.options.map((k) => t(`sp.option.${k}`, k)).join(' · ')}
              </Row>
              <p className="px-1 text-xs text-muted-foreground" data-testid="place-find-options-note">{t('sp.find.options_note', 'Check each Gift for available options.')}</p>
            </>
          )}
        </Panel>
      )}

      {hasPractical && (
        <Panel id="practical" icon={MapPin} title={t('place.panel.practical_title', 'Practical information')} sub={t('place.panel.practical_sub', 'Address, map and directions.')} open={open.has('practical')} onToggle={onToggle}>
          <div className="grid gap-3 sm:grid-cols-[1fr_1.3fr]">
            <div className="space-y-2">
              {place.address && (
                <div>
                  <p className="text-[13px] font-bold text-navy">{t('place.panel.address', 'Address')}</p>
                  <p className="flex items-start gap-1.5 text-[13px] text-navy/80">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" data-testid="place-address">{formatStoreAddress(place.address, place.city?.name)}</span>
                    {!readOnly && (
                      <button type="button" onClick={copyAddress} aria-label={t('place.practical.copy_address', 'Copy address')} className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted" data-testid="place-copy-address">
                        {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                      </button>
                    )}
                  </p>
                </div>
              )}
              {mapsHref && !readOnly && (
                <a href={mapsHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[13px] font-bold text-navy shadow-xs hover:bg-muted" data-testid="place-route">
                  <Navigation2 className="size-4 text-primary" aria-hidden="true" /> {t('place.panel.route', 'Directions')}
                </a>
              )}
            </div>
            {mapLat != null && mapLng != null && <div className="overflow-hidden rounded-xl">{readOnly ? <PlaceLocationMap lat={mapLat} lng={mapLng} /> : <GooglePlaceMap lat={mapLat} lng={mapLng} placeId={place.google_place_id} name={place.name} />}</div>}
          </div>
        </Panel>
      )}

      {hasHours && (
        <Panel id="hours" icon={Clock} title={t('place.panel.hours_title', 'Opening hours')} sub={t('place.panel.hours_sub', 'See the current opening hours.')} open={open.has('hours')} onToggle={onToggle}>
          <div className="divide-y divide-border/60 overflow-hidden rounded-lg" id="place-opening-hours">
            {DAY_ORDER.map((day) => {
              const dated = googleDays ? resolveDayHours(place, googleDays[day]) : null;
              const periods = dated ? dated.periods : weekly[day];
              const special = !!dated?.exception?.google_special;
              const isToday = day === today;
              return (
                <div key={day} className={`flex justify-between gap-3 px-3 py-1.5 text-[13px] ${isToday ? 'bg-accent font-bold text-primary' : 'bg-muted/40 text-navy'}`} data-testid={`public-hours-${day}`} data-today={isToday ? 'true' : undefined} data-special={special ? 'true' : undefined}>
                  <span>{t(DAY_LABEL_KEYS[day], day)}{isToday ? ` · ${t('place.panel.today', 'today')}` : ''}{special ? ` · ${t('sp.hours.special', 'adjusted hours')}` : ''}</span>
                  <span className="text-right">{periods.length ? formatPeriods(periods) : t('A4.hours.closed', 'Closed')}</span>
                </div>
              );
            })}
          </div>
          {/* Google's current hours already contain the exceptions; the LocalGifts list is only for the saved hours */}
          {!readOnly && !fromGoogle && <SpecialHours exceptions={place.special_dates} className="mt-2" />}
          {fromGoogle && <p className="mt-1.5 px-1 text-[11px] text-muted-foreground" data-testid="place-hours-source">{t('sp.hours.source_google', 'Opening hours from Google')}</p>}
        </Panel>
      )}

      {hasContact && (
        <Panel id="contact" icon={Phone} title={t('place.panel.contact_title', 'Contact')} sub={t('place.panel.contact_sub', 'Phone, email and more.')} open={open.has('contact')} onToggle={onToggle}>
          {phone && (
            <Row icon={<Phone className="size-4" aria-hidden="true" />} label={t('place.panel.phone', 'Phone')}>
              {readOnly ? phone : <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className="hover:text-primary">{phone}</a>}
            </Row>
          )}
          {email && (
            <Row icon={<Mail className="size-4" aria-hidden="true" />} label={t('place.panel.email', 'Email')}>
              {readOnly ? email : <a href={`mailto:${email}`} className="hover:text-primary">{email}</a>}
            </Row>
          )}
          {website && (
            <Row icon={<Globe className="size-4" aria-hidden="true" />} label={t('place.panel.website', 'Website')}>
              {readOnly ? website : <a href={website} target="_blank" rel="noreferrer" className="hover:text-primary">{website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>}
            </Row>
          )}
        </Panel>
      )}

      {/* Social & Website Links V1.1 (7 Dec 2026): "Meer over deze zaak" directly below Contact, the same links as the quick-info tile */}
      <StoreLinks links={place.store_links} variant="labelled" name={place.name} readOnly={readOnly} />
    </div>
  );
}
