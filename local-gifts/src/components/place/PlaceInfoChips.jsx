'use client';

/**
 * Store Page quick information - strict 2 x 2 (ONE MASTER 13 Nov 2026 §08):
 *   1. Openingstijden: truthful open/closed/next-open state -> opens the Openingstijden panel (hidden when hours are unknown).
 *   2. Locatie: verified area + city; there is no verified neighbourhood field, so the city alone -> opens Praktische informatie.
 *   3. Categorie: the approved primary category; informational, not clickable. Social & Website Links V1.1 (7 Dec 2026): replaced by the
 *      Instagram / Facebook / Website (or Google Maps) icon row whenever the business has a valid link (StoreLinks.jsx, compact).
 *   4. Hier kom je voor: 1-3 Admin-chosen offerings, in the Admin's order -> opens Wat je hier kunt vinden; hidden when none.
 * No Route tile: directions live inside Praktische informatie. `readOnly` = the business's own preview (nothing is clickable).
 */
import { Clock, MapPin, Utensils, ShoppingBag, Ticket, Scissors, Sparkles, Tag, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { OpeningStatusBadge } from './OpeningStatusBadge';
import { StoreLinks, hasStoreLinks } from './StoreLinks';

const tile = 'flex min-h-[52px] min-w-0 items-center gap-2 rounded-xl bg-muted/60 px-2.5 py-2 text-left';
const clickable = 'transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function CategoryIcon({ category }) {
  const c = (category ?? '').toLowerCase();
  const cls = 'size-4 shrink-0 text-primary';
  if (/eat|drink|eten|food/.test(c)) return <Utensils className={cls} aria-hidden="true" />;
  if (/shop|winkel/.test(c)) return <ShoppingBag className={cls} aria-hidden="true" />;
  if (/experien|beleving/.test(c)) return <Ticket className={cls} aria-hidden="true" />;
  if (/service|dienst/.test(c)) return <Scissors className={cls} aria-hidden="true" />;
  return <Tag className={cls} aria-hidden="true" />;
}

function Tile({ onClick, readOnly, children, testId }) {
  if (readOnly || !onClick) return <div className={tile} data-testid={testId}>{children}</div>;
  return (
    <button type="button" onClick={onClick} className={`${tile} ${clickable}`} data-testid={testId}>
      {children}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

export function PlaceInfoChips({ place, onShowHours, onShowLocation, onShowFindHere, readOnly = false }) {
  const { t, locale } = useLocalization();
  const categoryLabel = locale === 'nl' ? (place.category_nl ?? place.category) : place.category;
  const findHere = (place.find_here ?? []).slice(0, 3).map((f) => (locale === 'nl' ? f.label_nl : f.label_en) ?? f.label_en).filter(Boolean);
  const hasHours = place.weekly_hours || (place.opening_hours && Object.keys(place.opening_hours).length > 0);
  const city = place.city?.name;
  const hasLinks = hasStoreLinks(place.store_links);

  return (
    <div className="grid grid-cols-2 gap-1.5 text-[12px] text-navy lg:gap-2 lg:text-[13px]" data-testid="place-tiles">
      {hasHours && (
        <Tile onClick={onShowHours} readOnly={readOnly} testId="place-tile-hours">
          <Clock className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1 leading-tight"><OpeningStatusBadge place={place} /></span>
        </Tile>
      )}
      {city && (
        <Tile onClick={onShowLocation} readOnly={readOnly} testId="place-tile-location">
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate font-semibold leading-tight">{city}</span>
        </Tile>
      )}
      {/* Social & Website Links V1.1: the links take the category tile's place; no valid link (not even Google Maps) = the category tile */}
      {hasLinks ? (
        <StoreLinks links={place.store_links} variant="compact" name={place.name} readOnly={readOnly} />
      ) : categoryLabel && (
        <div className={tile} data-testid="place-tile-category">
          <CategoryIcon category={place.category} />
          <span className="min-w-0 flex-1 font-semibold leading-tight">{categoryLabel}</span>
        </div>
      )}
      {findHere.length > 0 && (
        <Tile onClick={onShowFindHere} readOnly={readOnly} testId="place-find-here">
          <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[11px] font-bold text-navy">{t('place.chips.find_here', "What you'll find")}</span>
            <span className="block text-[11px] text-navy/80">{findHere.join(' · ')}</span>
          </span>
        </Tile>
      )}
    </div>
  );
}
