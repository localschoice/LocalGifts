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
import { ChevronDown, Utensils, MapPin, Clock, Phone, Mail, Globe, Copy, Check, Navigation2, Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiveTaxonomyIcon } from '@/lib/giveIcons';
import { getWeeklyPeriods } from '@/lib/openingStatus';
import { DAY_LABEL_KEYS } from './placeConstants';
import { collectFacilities, SpecialHours } from './PlacePracticalTab';
import { GooglePlaceMap } from './GooglePlaceMap';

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

export const PLACE_PANELS = ['find', 'practical', 'hours', 'contact'];

function Panel({ id, icon: Icon, title, sub, open, onToggle, children }) {
  return (
    <section id={`place-panel-${id}`} className="scroll-mt-28 overflow-hidden rounded-2xl border border-border bg-card shadow-xs" data-testid={`place-panel-${id}`}>
      <h3>
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={open}
          aria-controls={`place-panel-${id}-body`}
          className="flex w-full items-center gap-3 px-3.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Icon className="size-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold leading-tight text-navy">{title}</span>
            <span className="block text-xs text-muted-foreground">{sub}</span>
          </span>
          <ChevronDown className={`size-5 shrink-0 text-navy transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      {open && <div id={`place-panel-${id}-body`} className="space-y-1.5 px-3.5 pb-3.5" data-testid={`place-panel-${id}-body`}>{children}</div>}
    </section>
  );
}

function Row({ icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[13px]">
      <span className="mt-0.5 shrink-0 text-primary">{icon}</span>
      <span className="w-28 shrink-0 font-bold text-navy">{label}</span>
      <span className="min-w-0 flex-1 text-navy/80 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

export function PlaceInfoPanels({ place, mapLat, mapLng, mapsHref, open, onToggle, readOnly = false }) {
  const { t, locale } = useLocalization();
  const [copied, setCopied] = useState(false);
  const label = (x) => (locale === 'nl' ? x.label_nl : x.label_en) ?? x.label_en ?? x.label_nl;

  const groups = (place.attributes ?? []).filter((g) => g.attributes?.length);
  const facilities = collectFacilities(place);
  const hasFind = groups.length > 0 || facilities.length > 0;
  const hasPractical = !!place.address || (mapLat != null && mapLng != null);
  const weekly = getWeeklyPeriods(place);
  const hasHours = !!place.weekly_hours || (place.opening_hours && Object.keys(place.opening_hours).length > 0);
  const phone = place.contact?.phone; const email = place.contact?.email; const website = place.website;
  const hasContact = !!(phone || email || website);
  const today = todayKey(place.timezone);

  async function copyAddress() {
    try { await navigator.clipboard.writeText(formatStoreAddress(place.address, place.city?.name)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  }

  return (
    <div className="space-y-2.5" data-testid="place-panels">
      {hasFind && (
        <Panel id="find" icon={Utensils} title={t('place.panel.find_title', 'What you can find here')} sub={t('place.panel.find_sub', 'Offers, cuisine, diet and facilities.')} open={open.has('find')} onToggle={onToggle}>
          {groups.map((g) => (
            <Row key={g.id} icon={<GiveTaxonomyIcon iconKey={g.icon_key} className="size-4" aria-hidden="true" />} label={label(g)}>
              {g.attributes.map(label).join(' · ')}
            </Row>
          ))}
          {facilities.length > 0 && (
            <Row icon={<Sparkles className="size-4" aria-hidden="true" />} label={t('place.panel.facilities', 'Facilities')}>
              {facilities.map((f) => t(f.labelKey, f.fallback)).join(' · ')}
            </Row>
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
              const periods = weekly[day];
              const isToday = day === today;
              return (
                <div key={day} className={`flex justify-between gap-3 px-3 py-1.5 text-[13px] ${isToday ? 'bg-accent font-bold text-primary' : 'bg-muted/40 text-navy'}`} data-testid={`public-hours-${day}`} data-today={isToday ? 'true' : undefined}>
                  <span>{t(DAY_LABEL_KEYS[day], day)}{isToday ? ` · ${t('place.panel.today', 'today')}` : ''}</span>
                  <span className="text-right">{periods.length ? formatPeriods(periods) : t('A4.hours.closed', 'Closed')}</span>
                </div>
              );
            })}
          </div>
          {!readOnly && <SpecialHours exceptions={place.special_dates} className="mt-2" />}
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
    </div>
  );
}
