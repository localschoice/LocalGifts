import React, { useState, useEffect, useLayoutEffect } from 'react';
import { Star, Unlock, Clock, MapPin, Navigation, ShoppingBag, ShoppingCart, Calendar, Globe, Heart, Zap, HelpCircle, QrCode, Crown, Phone, Mail, ChevronDown, CalendarOff } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/Home.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useLocationBySlug } from '../hooks/useLocations';
import { useLocationOffers } from '../hooks/useOffers';
import { useCart, useAddCartItem, useUpdateCartItem } from '../hooks/useCart';
import { resolveOptionNames, findMatchingCartItem } from '../utils/cartMatch';
import UnreadBadge from '../components/UnreadBadge';
import { useMe, useCustomerPass } from '../hooks/useAuth';
import { usePassByToken } from '../hooks/usePasses';
import { useClaimLocation } from '../hooks/useClaim';
import { useAuthModal } from '../context/AuthContext';
import { useLikedIds, useToggleLike } from '../hooks/useLikes';
import LocationMap from '../components/LocationMap';
import BenefitImage from '../components/BenefitImage';
import OrderBookModal from '../components/OrderBookModal';
import CtaWarningModal from '../components/CtaWarningModal';
import OfferItemModal from '../components/OfferItemModal';
import { getDistanceKm, formatDistance } from '../utils/distance';
import { formatPrice } from '../utils/formatPrice';
import { useUserLocation } from '../hooks/useUserLocation';
import { safeGet } from '../lib/safeStorage';

const PENDING_CTA_KEY = 'lc_pending_cta';
const PASS_TOKEN_KEY  = 'lc_pass_token';

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// True if "now" (Europe/Amsterdam-agnostic — uses local browser time, same as the rest of this page)
// falls within the deal's configured valid_days / valid_time window. No window configured = always valid.
function isWithinValidWindow(deal) {
  const now = new Date();
  const days = Array.isArray(deal.valid_days) ? deal.valid_days.map((d) => String(d).toLowerCase()) : [];
  if (days.length > 0 && !days.includes(DAY_NAMES[now.getDay()])) return false;

  const start = deal.valid_time_start, end = deal.valid_time_end;
  if (start && end) {
    const [sh, sm] = String(start).split(':').map(Number);
    const [eh, em] = String(end).split(':').map(Number);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) endMins += 24 * 60; // past-midnight window
    const adjustedNow = nowMins < startMins ? nowMins + 24 * 60 : nowMins;
    if (!(adjustedNow >= startMins && adjustedNow <= endMins)) return false;
  }
  return true;
}

// Today's closing time (HH:mm), parsed from whatever hours text applies to today —
// the recurring opening_hours day, or a special_dates override if today has one.
// `open` itself is no longer computed client-side: the API now resolves it server-side
// (special-date override wins over the recurring schedule, Europe/Amsterdam time) and
// hands it back as location.is_open_now — that's the single source of truth, so the
// client just parses text for display and defers to the server for the boolean.
function parseCloseTime(hoursText) {
  if (!hoursText) return null;
  const match = String(hoursText).match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  return match ? `${match[3].padStart(2, '0')}:${match[4]}` : null;
}

// Picks the active-locale variant of an _nl/_en field pair, falling back to whichever
// language actually has content — mirrors the fallback chain the backend already applies
// server-side, so client-side locale switches never render blank when only one language
// was filled in by an admin. `resolved` is the (possibly stale, from a prior locale fetch)
// single-string field the API also still returns — used only as a last-resort fallback.
function pickLocaleText(nl, en, locale, resolved) {
  const picked = locale === 'en' ? (en || nl) : (nl || en);
  return picked || resolved || null;
}

function googleMapsUrl(location) {
  if (location.coordinates?.lat != null && location.coordinates?.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${location.coordinates.lat},${location.coordinates.lng}`;
  }
  if (location.address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.address)}`;
  }
  return null;
}

const LockIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

function handleShare(name) {
  const url = window.location.href;
  if (navigator.share) {
    navigator.share({ title: name, url }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(url).catch(() => {});
  }
}

const MenuModal = ({ images, startIndex, onClose }) => {
  const [idx, setIdx] = useState(startIndex);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIdx(i => (i + 1) % images.length);
      if (e.key === 'ArrowLeft')  setIdx(i => (i - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, onClose]);

  return (
    <div className="lc-menu-modal-backdrop" onClick={onClose}>
      <div className="lc-menu-modal" onClick={e => e.stopPropagation()}>
        <button className="lc-menu-modal-close" onClick={onClose} aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        {images.length > 1 && (
          <button className="lc-menu-modal-nav lc-menu-modal-nav--prev" onClick={() => setIdx(i => (i - 1 + images.length) % images.length)} aria-label="Previous">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
        )}

        <img src={images[idx]} alt={`Menu ${idx + 1}`} className="lc-menu-modal-img" />

        {images.length > 1 && (
          <button className="lc-menu-modal-nav lc-menu-modal-nav--next" onClick={() => setIdx(i => (i + 1) % images.length)} aria-label="Next">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        )}

        {images.length > 1 && (
          <div className="lc-menu-modal-dots">
            {images.map((_, i) => (
              <button key={i} className={`lc-menu-modal-dot${i === idx ? ' lc-menu-modal-dot--active' : ''}`} onClick={() => setIdx(i)} aria-label={`Image ${i + 1}`} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const DAY_ORDER = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_ABBR_EN = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };
const DAY_ABBR_NL = { monday: 'Ma',  tuesday: 'Di',  wednesday: 'Wo',  thursday: 'Do',  friday: 'Vr',  saturday: 'Za',  sunday: 'Zo' };
const DAY_FULL_EN = { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday' };
const DAY_FULL_NL = { monday: 'Maandag', tuesday: 'Dinsdag', wednesday: 'Woensdag', thursday: 'Donderdag', friday: 'Vrijdag', saturday: 'Zaterdag', sunday: 'Zondag' };

// This calendar week's Monday (local time), used to resolve each row in the "See full
// week" table to an actual date — that's what a special date's `date` field is matched
// against, since opening_hours itself is just a recurring per-weekday schedule with no
// date attached.
function getMondayOfThisWeek() {
  const now = new Date();
  const diffToMonday = (now.getDay() + 6) % 7; // Mon=0, Tue=1, ..., Sun=6
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
}

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Full Mon–Sun schedule (business hours set in Business OS Profile → Opening hours), for the
// "See full week" expansion below the single "Open today" row. `hoursStr` per day is the same
// raw "HH:MM-HH:MM" / "Closed" format as opening_hours itself — displayed as-is (dash normalized).
// Any `special_dates` entry (closures/adjusted hours) that falls within this calendar week
// overrides that day's normal recurring hours, since it's the more specific, date-scoped rule.
function getWeeklyHours(opening_hours, special_dates, locale) {
  if (!opening_hours || typeof opening_hours !== 'object') return [];
  const dayNames = locale === 'nl' ? DAY_FULL_NL : DAY_FULL_EN;
  const todayStr = toISODate(new Date());
  const monday = getMondayOfThisWeek();
  const specialByDate = new Map((special_dates ?? []).map((sd) => [sd.date, sd]));

  return DAY_ORDER.map((day, i) => {
    const dateObj = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dateStr = toISODate(dateObj);
    const special = specialByDate.get(dateStr);

    const raw = opening_hours[day];
    const closedByDefault = !raw || String(raw).toLowerCase().trim() === 'closed' || String(raw).trim() === '';
    let hoursText = closedByDefault ? null : String(raw).replace(/\s*[–-]\s*/, ' – ');

    if (special) {
      hoursText = special.closed
        ? null
        : (special.open_time && special.close_time)
          ? `${String(special.open_time).slice(0, 5)} – ${String(special.close_time).slice(0, 5)}`
          : hoursText;
    }

    return {
      day,
      label: dayNames[day],
      hoursText,
      isToday: dateStr === todayStr,
      isSpecial: !!special,
      specialNote: special?.note || null,
    };
  });
}

// Social platform display metadata — icon + human label per key in location.social_links.
const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', icon: '/icons/instagram-1-svgrepo-com.svg' },
  { key: 'facebook', label: 'Facebook', icon: '/icons/facebook-color-svgrepo-com.svg' },
  { key: 'tiktok', label: 'TikTok', icon: '/icons/tiktok-svgrepo-com.svg' },
];

function formatDealTime(t) {
  const m = String(t ?? '').match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function formatValidDays(days, locale) {
  if (!Array.isArray(days) || days.length === 0) return null;
  const abbr = locale === 'nl' ? DAY_ABBR_NL : DAY_ABBR_EN;
  const idxs = [...new Set(days.map(d => DAY_ORDER.indexOf(String(d).toLowerCase())))]
    .filter(i => i >= 0)
    .sort((a, b) => a - b);
  if (idxs.length === 0) return null;

  const runs = [];
  let start = idxs[0], prev = idxs[0];
  for (const i of idxs.slice(1)) {
    if (i === prev + 1) { prev = i; continue; }
    runs.push([start, prev]);
    start = prev = i;
  }
  runs.push([start, prev]);

  return runs
    .map(([s, e]) => e - s >= 2
      ? `${abbr[DAY_ORDER[s]]} – ${abbr[DAY_ORDER[e]]}`
      : DAY_ORDER.slice(s, e + 1).map(d => abbr[d]).join(', '))
    .join(', ');
}

function formatValidity(deal, locale) {
  if (deal.valid_when && String(deal.valid_when).trim()) return String(deal.valid_when).trim();
  const days  = formatValidDays(deal.valid_days, locale);
  const start = formatDealTime(deal.valid_time_start);
  const end   = formatDealTime(deal.valid_time_end);
  const time  = start && end ? `${start}–${end}` : null;
  return [days, time].filter(Boolean).join(' · ') || null;
}

function isDealLive(deal) {
  if (deal.active === false) return false;
  const now = new Date();
  if (deal.start_date && new Date(deal.start_date) > now) return false;
  if (deal.end_date && new Date(deal.end_date) < now) return false;
  return true;
}

// Classifies a deal into one of the 3 benefit types shown in the "Available
// Benefits" cards above, reusing the same green/blue/purple language and the
// same CMS keys (benefits.instant_label / loyalty_label / unlock_label) so the
// badge on the deal card and the legend above always show the same translation.
const DEAL_BADGE_FALLBACK = { instant: 'INSTANT', loyalty: 'LOYALTY', unlock: 'UNLOCK' };
function getDealBadge(deal) {
  const t = deal.deal_type;
  if (['Loyalty Reward', 'Loyalty Privilege', 'LOYALTY'].includes(t)) return { key: 'loyalty', variant: 'blue' };
  if (['Spend & Unlock', 'Unlock Reward', 'UNLOCK'].includes(t)) return { key: 'unlock', variant: 'purple' };
  return { key: 'instant', variant: 'green' };
}

function formatTierBig(tier) {
  if (tier.benefit_value != null && String(tier.benefit_value).trim() !== '') {
    const n = Number(tier.benefit_value);
    return tier.benefit_type === 'percent' ? `${n}%` : `€${n}`;
  }
  return tier.label ? String(tier.label).trim() : null;
}

const MINI_DEAL_CTA_ICON = { scan: QrCode, order: ShoppingBag, book: Calendar };

const BenefitDealCard = ({ deal, location, locale, accessLevel, lockLabel, onLockClick, cta, teaserCta, onNavigate }) => {
  const tLoc = useCmsPage('location');
  const tDeal = useCmsPage('deal');
  const img = deal.image || deal.image_url || null;
  const badge = getDealBadge(deal);
  const badgeLabel = tLoc(`benefits.${badge.key}_label`, DEAL_BADGE_FALLBACK[badge.key]);
  const title = pickLocaleText(deal.title_nl, deal.title_en, locale, deal.title)
    || tDeal('card.fallback_title', 'Benefit');
  const staticSubtitle = (deal.trigger_moment && String(deal.trigger_moment).trim())
    || pickLocaleText(deal.description_nl, deal.description_en, locale, deal.description);
  const dealEnd = formatDealTime(deal.valid_time_end);
  const timeText = dealEnd
    ? tDeal('card.valid_until_template', 'Valid until {time} today').replace('{time}', dealEnd)
    : (formatValidity(deal, locale) || tDeal('card.valid_today_label', 'Valid today'));

  const locked = accessLevel === 'locked';
  const teaser = accessLevel === 'teaser';
  const primaryCta = locked ? null : ((teaser ? teaserCta : cta) || [])[0];
  const CtaIcon = primaryCta ? MINI_DEAL_CTA_ICON[primaryCta.type] : null;

  // "Spend & Unlock" deals can have multiple spend tiers — cycle through them
  // automatically, same behavior as the old TieredDealCard.
  const tiers = (deal.checkpoints || []).filter(t => t.amount !== '' || t.benefit_value !== '' || t.label);
  const isMultiTier = tiers.length > 1;
  const [activeIdx, setActiveIdx] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!isMultiTier) return;
    const id = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setActiveIdx(prev => (prev + 1) % tiers.length);
        setVisible(true);
      }, 350);
    }, 10000);
    return () => clearInterval(id);
  }, [isMultiTier, tiers.length]);

  const goToTier = (e, i) => {
    e.stopPropagation();
    setVisible(false);
    setTimeout(() => { setActiveIdx(i); setVisible(true); }, 350);
  };

  const activeTier = tiers[activeIdx] || {};
  const tierBig  = formatTierBig(activeTier);
  const tierCond = activeTier.amount != null && String(activeTier.amount).trim() !== ''
    ? tDeal('card.spend_template', 'Spend €{amount}').replace('{amount}', activeTier.amount)
    : null;
  const tierText = [tierCond, tierBig].filter(Boolean).join(' → ');

  const goToBenefit = () => {
    if (locked) { onLockClick?.(); return; }
    onNavigate?.('benefit-details', null, { ...deal, locationSlug: location.slug });
  };

  return (
    <div className="lc-ld-mini-deal-card" role="button" tabIndex={0} onClick={goToBenefit}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') goToBenefit(); }}>
      <div className="lc-ld-mini-deal-img-wrap">
        <BenefitImage src={img} alt={title} className="lc-ld-mini-deal-img" iconSize={30} />
        <span className={`lc-ld-mini-deal-badge lc-ld-mini-deal-badge--${badge.variant}`}>{badgeLabel}</span>
      </div>
      <div className="lc-ld-mini-deal-body">
        <div className="lc-ld-mini-deal-title-row">
          <h3 className="lc-ld-mini-deal-title">{title}</h3>
          {isMultiTier && (
            <div className="lc-ld-mini-deal-tier-dots">
              {tiers.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Tier ${i + 1}`}
                  className={`lc-ld-mini-deal-tier-dot${i === activeIdx ? ' lc-ld-mini-deal-tier-dot--active' : ''}`}
                  onClick={(e) => goToTier(e, i)}
                />
              ))}
            </div>
          )}
        </div>
        {isMultiTier
          ? (tierText && (
              <p className={`lc-ld-mini-deal-subtitle lc-ld-mini-deal-tier-text${visible ? ' lc-ld-mini-deal-tier-text--in' : ''}`}>
                {tierText}
              </p>
            ))
          : (staticSubtitle && <p className="lc-ld-mini-deal-subtitle">{staticSubtitle}</p>)}
        <div className="lc-ld-mini-deal-bottom-row">
          <span className="lc-ld-mini-deal-time"><Clock size={13} strokeWidth={2} />{timeText}</span>
          {locked ? (
            <button type="button" className="lc-ld-mini-deal-cta" onClick={(e) => { e.stopPropagation(); onLockClick(); }}>
              <LockIcon /> {lockLabel}
            </button>
          ) : primaryCta ? (
            <button type="button" className="lc-ld-mini-deal-cta" onClick={(e) => { e.stopPropagation(); primaryCta.onClick(); }} disabled={primaryCta.disabled}>
              {CtaIcon && <CtaIcon size={14} strokeWidth={2} />} {primaryCta.label}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const ALL_TABS = [
  { key: 'benefits',  labelKey: 'tabs.benefits_label', labelFallback: 'Benefits' },
  { key: 'menu',      labelKey: 'tabs.menu_label',     labelFallback: 'Menu' },
  { key: 'gallery',   labelKey: 'tabs.gallery_label',  labelFallback: 'Gallery' },
  { key: 'why',       labelKey: 'tabs.info_label',     labelFallback: 'Info' },
  { key: 'map',       labelKey: 'tabs.route_label',    labelFallback: 'Route' },
];

const WHY_ICONS = {
  'local quality':          <path d="M12 2l2.4 4.9 5.6.8-4 3.9.9 5.5L12 14.8l-4.9 2.3.9-5.5L4 7.7l5.6-.8z" />,
  'good service':           <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
  'clear member benefit':   <><path d="M20 12v10H4V12"/><path d="M22 7H2v5h20V7z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></>,
  'strong local experience':<><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></>,
  'good atmosphere':        <><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></>,
  'popular local spot':     <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />,
  'unique offer':           <><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></>,
  'reliable partner':       <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  'good value':             <><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></>,
  'easy to visit':          <><circle cx="12" cy="12" r="10"/><polyline points="12 8 16 12 12 16"/><line x1="8" y1="12" x2="16" y2="12"/></>,
};

const WHY_ICON_GENERIC = <><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></>;

const WhyIcon = ({ reason }) => {
  const key = String(reason).toLowerCase().trim();
  const paths = Object.entries(WHY_ICONS).find(([k]) => key.includes(k))?.[1] ?? WHY_ICON_GENERIC;
  return (
    <div className="lc-ld-why-icon-circle">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--lc-dark-text-primary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {paths}
      </svg>
    </div>
  );
};

const LocationDetails = ({ slug, onNavigate }) => {
  const [menuModalIdx, setMenuModalIdx] = useState(null);
  const [activeTab, setActiveTab] = useState('benefits');
  const [ctaWarning, setCtaWarning] = useState(null);
  const [orderBookModal, setOrderBookModal] = useState(null); // { type: 'order'|'book', url, deal }
  const [activeMenuCategory, setActiveMenuCategory] = useState(null);
  const [selectedOffer, setSelectedOffer] = useState(null);
  const [hoursExpanded, setHoursExpanded] = useState(false);
  const { locale } = useLocale();
  const tLoc  = useCmsPage('location');
  const tDeal = useCmsPage('deal');

  const { data: location, isLoading, isError } = useLocationBySlug(slug, locale);
  const { data: offersData } = useLocationOffers(slug, { locale });
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { data: cart } = useCart(isLoggedIn ? slug : null, locale);
  const addCartItem = useAddCartItem(slug, locale);
  const updateCartItem = useUpdateCartItem(slug, locale);
  // useCustomerPass() only resolves a secure_token reference — the actual Active/Expired/
  // Invalid status has to be looked up via that token, same as MyPass.js does it.
  // The token itself stays valid on the backend independent of the session, so the lookup
  // must be gated on isLoggedIn — otherwise a leftover token keeps "active pass" true post-logout.
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === 'Active';
  const { open: openAuthModal } = useAuthModal();
  const { locationIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();

  // Coords are cached in sessionStorage by this hook — if the user already granted
  // permission (here or on the Locations list's "Nearest" sort), they show up
  // immediately with no re-prompt. handleUseMyLocation() is the only trigger for a prompt.
  const { coords: userCoords, request: handleUseMyLocation, locating: locatingUser, error: locationError } = useUserLocation();

  // Re-fetches the same location's deals via the claim endpoint, which — when
  // authenticated with an active pass — enriches each deal with claim_status
  // ('pending' | 'accepted' | null) so we can show a badge and block the CTA
  // before the user taps it, instead of only finding out from a failed POST.
  const { data: claimLocationData } = useClaimLocation(hasActivePass ? location?.scan_token : null);
  const claimStatusByDealId = {};
  for (const d of claimLocationData?.location?.deals ?? []) {
    if (d.claim_status) claimStatusByDealId[d.id] = d.claim_status;
  }

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  useEffect(() => {
    setActiveMenuCategory(null);
  }, [slug]);

  // Order direct / Book direct require login first — resume the pending link once login completes.
  useEffect(() => {
    if (!isLoggedIn) return;
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem(PENDING_CTA_KEY) || 'null'); } catch { pending = null; }
    if (!pending?.url) return;
    sessionStorage.removeItem(PENDING_CTA_KEY);
    window.open(pending.url, '_blank', 'noopener,noreferrer');
  }, [isLoggedIn]);

  if (isLoading) {
    return (
      <main className="lc-ld-page">
        <div className="lc-ld-inner" style={{ paddingTop: 80, paddingBottom: 80 }}>
          <div className="lc-ld-skeleton-hero" />
          <div className="lc-ld-skeleton-panel" />
        </div>
      </main>
    );
  }

  // Disabled/missing locations resolve with a 200 { error: "Location not found" }
  // body rather than a non-2xx status, so apiFetch never throws and `location`
  // comes back truthy but without any real location fields — check for that
  // explicitly instead of falling through into a page that renders on undefined data.
  if (isError || !location || location.error) {
    return (
      <main className="lc-ld-page">
        <div className="lc-ld-inner lc-ld-error-state">
          <p>{tLoc('errors.not_found', 'Location not found.')}</p>
          <button onClick={() => onNavigate('locations')}>
            {tLoc('errors.back_to_locations', 'Back to Locations')}
          </button>
        </div>
      </main>
    );
  }

  const isSaved = locationIds.has(location.id);
  const mainImage  = location.images?.[0] || '/images/10.png';
  const allImages  = location.images?.length > 0 ? location.images : ['/images/10.png', '/images/11.png', '/images/12.png', '/images/13.png'];
  const address    = [location.address, location.city].filter(Boolean).join(', ');
  // special_dates already comes pre-filtered to today-or-future entries by the API.
  const upcomingSpecialDates = location.special_dates ?? [];
  const weeklyHours = getWeeklyHours(location.opening_hours, upcomingSpecialDates, locale);
  const hasWeeklyHours = weeklyHours.some((d) => d.hoursText || d.isSpecial);
  const todayRow = weeklyHours.find((d) => d.isToday);
  const todayHours = todayRow?.hoursText || null;
  // `open` comes straight from the server (is_open_now already resolves special-date
  // overrides + Europe/Amsterdam time) — only closeTime still needs client-side parsing.
  const closingInfo = { open: !!location.is_open_now, closeTime: parseCloseTime(todayHours) };
  const phone      = location.contact?.phone || null;
  const email      = location.contact?.email || null;
  const mapsUrl    = googleMapsUrl(location);
  const description = pickLocaleText(location.description_nl, location.description_en, locale, location.description);
  const distanceKm = userCoords && location.coordinates?.lat != null && location.coordinates?.lng != null
    ? getDistanceKm(userCoords, location.coordinates)
    : null;

  const liveDeals = (location.deals ?? [])
    .filter(isDealLive)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((d) => ({ ...d, claim_status: claimStatusByDealId[d.id] ?? null }));
  const deals = liveDeals.slice(0, 3);
  // Which of the 3 benefit types (instant/loyalty/unlock) actually have at least one
  // active Benefit at this location — the "Available Benefits" legend only shows types
  // that are actually present, not all 3 unconditionally.
  const availableBenefitTypes = new Set(liveDeals.map((d) => getDealBadge(d).key));

  const offers = offersData ?? [];
  const hasOffers = offers.length > 0;
  const hasLegacyMenu = location.menu && (
    location.menu.images?.length > 0 ||
    location.menu.pdf_url ||
    location.menu.external_link
  );
  const hasMenu = hasOffers || hasLegacyMenu;

  // "Popular" pill only shows up when at least one offer is flagged featured —
  // otherwise the category list starts directly with the location's own categories.
  const featuredOffers = offers.filter((o) => o.featured);
  const offerCategoryMap = new Map();
  offers.forEach((o) => {
    if (o.category?.id && !offerCategoryMap.has(o.category.id)) {
      offerCategoryMap.set(o.category.id, o.category.name);
    }
  });
  const menuCategories = [
    ...(featuredOffers.length > 0 ? [{ id: '__popular', name: tLoc('menu.popular_label', 'Popular') }] : []),
    ...Array.from(offerCategoryMap, ([id, name]) => ({ id, name })),
  ];
  const currentMenuCategoryId = activeMenuCategory ?? menuCategories[0]?.id ?? null;
  const visibleOffers = currentMenuCategoryId === '__popular'
    ? featuredOffers
    : currentMenuCategoryId
      ? offers.filter((o) => o.category?.id === currentMenuCategoryId)
      : offers;

  const cartItems = cart?.items ?? [];
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = cart?.totals?.total_before_fulfilment ?? 0;

  const handleOfferTap = (offer) => {
    if (!isLoggedIn) { openAuthModal('login'); return; }
    setSelectedOffer(offer);
  };

  // A repeat "Add to cart" for the exact same offer + options + note folds into the
  // existing line's quantity instead of creating a duplicate row.
  const handleAddToCart = (body) => {
    const offer = offers.find((o) => o.id === body.offer_id);
    const resolvedOptions = resolveOptionNames(body.selected_options, offer?.option_groups);
    const existing = findMatchingCartItem(cartItems, body.offer_id, resolvedOptions, body.note);
    if (existing) {
      updateCartItem.mutate(
        { itemId: existing.id, quantity: existing.quantity + body.quantity },
        { onSuccess: () => setSelectedOffer(null) }
      );
    } else {
      addCartItem.mutate(body, { onSuccess: () => setSelectedOffer(null) });
    }
  };

  const whyIntro = pickLocaleText(location.why_selected_intro_nl, location.why_selected_intro_en, locale, location.why_selected_intro);
  // WhyIcon matches against the English keyword list (WHY_ICONS) — always pass the
  // English variant as the icon-matching key regardless of display locale, so the NL
  // translation of the same reason still resolves to the same icon instead of falling
  // back to the generic one.
  const whyReasonPairs = [
    [location.why_selected_reason_1_nl, location.why_selected_reason_1_en, location.why_selected_reason_1],
    [location.why_selected_reason_2_nl, location.why_selected_reason_2_en, location.why_selected_reason_2],
    [location.why_selected_reason_3_nl, location.why_selected_reason_3_en, location.why_selected_reason_3],
  ];
  const whyReasons = whyReasonPairs
    .map(([nl, en, resolved]) => ({
      text: pickLocaleText(nl, en, locale, resolved),
      iconKey: en || nl || resolved,
    }))
    .filter(r => r.text && String(r.text).trim());
  const hasWhySelected = !!(whyIntro && String(whyIntro).trim()) || whyReasons.length > 0;
  // Social links set in Business OS Profile → Social links — only platforms actually filled in.
  const socialEntries = SOCIAL_PLATFORMS
    .map((p) => ({ ...p, url: location.social_links?.[p.key] }))
    .filter((p) => p.url);
  const hasContactInfo = !!(
    address || phone || email || location.website || description ||
    socialEntries.length > 0 || hasWeeklyHours || upcomingSpecialDates.length > 0
  );
  const hasInfoTab = hasWhySelected || hasContactInfo;

  const TABS = hasInfoTab ? ALL_TABS : ALL_TABS.filter(t => t.key !== 'why');

  // ── Per-benefit visibility + CTA logic ──────────────────────────
  // visibility: 'public' (default) | 'login_required' | 'pass_required'.
  // Admin can only ever tighten this per-benefit — it can't grant more than the user's
  // actual state (visitor / logged-in / active pass) already allows. A logged-out visitor
  // never gets more than a value teaser, even on a 'public' benefit — conditions, valid
  // days and the CTA all still require logging in first.
  const getDealAccess = (deal) => {
    const visibility = deal.visibility || 'public';
    if (visibility === 'login_required' && !isLoggedIn) {
      return { level: 'locked', label: tDeal('cta.login_reveal_label', 'Log in to reveal'), onClick: () => openAuthModal('login') };
    }
    if (visibility === 'pass_required' && !hasActivePass) {
      return { level: 'locked', label: tDeal('cta.pass_reveal_label', 'Get pass to reveal'), onClick: () => onNavigate('passes') };
    }
    if (!isLoggedIn) {
      return { level: 'teaser' };
    }
    return { level: 'full' };
  };

  // Opens an Order/Book link — logging in first if needed, resuming the link after login completes.
  const openCtaLink = (url) => {
    if (!isLoggedIn) {
      try { sessionStorage.setItem(PENDING_CTA_KEY, JSON.stringify({ url })); } catch { /* noop */ }
      openAuthModal('login');
      return;
    }
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Runs a CTA action (order/book/scan), warning first if clicked outside the valid window —
  // a deal's own valid_days/valid_time if tied to one, otherwise the location's opening hours.
  // LOCALS CHOICE doesn't run a redemption check, the vendor's own channel handles availability.
  const runProtectedAction = (action, deal) => {
    if (location.active === false) return;
    const withinWindow = deal ? isWithinValidWindow(deal) : !!location.is_open_now;
    if (!withinWindow) {
      setCtaWarning({ proceed: action });
      return;
    }
    action();
  };

  const runCtaAction = (url, deal) => runProtectedAction(() => openCtaLink(url), deal);

  // Sends the user to the QR scanner instead of jumping straight to the claim link —
  // the actual scan_token/deal only comes from physically scanning the venue's QR code.
  const handleScanToUse = () => {
    if (!location.scan_token) return;
    onNavigate('qr-scanner');
  };

  const runScanAction = (deal) => runProtectedAction(() => handleScanToUse(deal), deal);

  // Basic CTA check for the location's general Order/Book channels: location active,
  // vendor active, channel toggled on, and a link is actually configured.
  const passesChannelCheck = (channel) => {
    if (location.active === false) return false;
    if (location.vendor_active === false) return false;
    if (channel === 'order') return !!location.order_active && !!location.order_link;
    if (channel === 'book') return !!location.book_active && !!location.book_link;
    return false;
  };

  const getDealCta = (deal) => {
    const actionType = deal.action_type || 'scan';

    if (actionType === 'order') {
      if (!passesChannelCheck('order')) return [];
      return [{ type: 'order', label: tDeal('cta.order_direct_label', 'Order direct'), onClick: () => setOrderBookModal({ type: 'order', url: location.order_link, deal }) }];
    }
    if (actionType === 'book') {
      if (!passesChannelCheck('book')) return [];
      return [{ type: 'book', label: tDeal('cta.book_direct_label', 'Book direct'), onClick: () => setOrderBookModal({ type: 'book', url: location.book_link, deal }) }];
    }

    // action_type === 'scan' — physical redemption via the QR claim flow. Only ever needs an
    // active pass when this specific benefit is marked pass_required (checked by getDealAccess
    // before we even get here) — a 'public'/'login_required' scan benefit is claimable by any
    // logged-in user, pass or not.
    if (!isLoggedIn) {
      return [{ type: 'login', label: tDeal('cta.login_reveal_label', 'Log in to reveal'), onClick: () => openAuthModal('login') }];
    }
    if (deal.visibility === 'pass_required' && !hasActivePass) {
      return [{ type: 'get_pass', label: tLoc('card.get_pass_label', 'Get Pass'), onClick: () => onNavigate('passes') }];
    }
    if (deal.claim_status === 'pending') {
      return [{ type: 'pending', label: tDeal('cta.pending_label', 'Pending confirmation'), onClick: () => {}, disabled: true }];
    }
    if (deal.claim_status === 'accepted') {
      const label = deal.usage_limit_type === 'per_day'
        ? tDeal('cta.used_today_label', 'Used today')
        : tDeal('cta.used_label', 'Already used');
      return [{ type: 'used', label, onClick: () => {}, disabled: true }];
    }
    return [{ type: 'scan', label: tDeal('cta.scan_to_use_label', 'Scan to use'), onClick: () => runScanAction(deal) }];
  };

  // Tabs that reveal real business detail (photos, exact map pin) are only for logged-in users —
  // a visitor sees the locked shell instead, per the access-tiering rules for this page.
  const TABS_VISIBLE = TABS.filter((t) => isLoggedIn || (t.key !== 'gallery' && t.key !== 'map'));

  return (
    <main className="lc-ld-page">
      <div className="lc-ld-inner">

        {/* Mobile hero — dark/gold redesign; replaces .lc-ld-content on mobile only */}
        <div className="lc-ld-hero">
          <div className="lc-ld-hero-media">
            <div className="lc-ld-hero-nav">
              <button className="lc-ld-hero-nav-btn" onClick={() => onNavigate('locations')} aria-label="Back">
                <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
              </button>
              <div className="lc-ld-hero-nav-actions">
                <button className="lc-ld-hero-nav-btn" aria-label="Share" onClick={() => handleShare(location.name)}>
                  <img src="/images/share-icon.png" alt="" className="lc-ld-hero-nav-icon-img" />
                </button>
                {isLoggedIn && (
                  <button
                    className={`lc-ld-hero-nav-btn${isSaved ? ' lc-ld-hero-nav-btn--active' : ''}`}
                    aria-label="Save"
                    onClick={() => toggleLike({ entityType: 'location', entityId: location.id, liked: isSaved })}
                  >
                    <Heart size={16} strokeWidth={2} fill={isSaved ? 'var(--lc-gold-bright)' : 'none'} color={isSaved ? 'var(--lc-gold-bright)' : '#fff'} />
                  </button>
                )}
              </div>
            </div>
            <img
              src={mainImage}
              alt={isLoggedIn ? location.name : ''}
              className={`lc-ld-hero-img${!isLoggedIn ? ' lc-ld-hero-img--blurred' : ''}`}
            />
            {!isLoggedIn && (
              <div className="lc-ld-hero-mystery-overlay">
                <span className="lc-ld-hero-mystery-lock"><LockIcon /></span>
                <span>{tLoc('card.mystery_hint_label', 'Log in to reveal')}</span>
              </div>
            )}
            {allImages.length > 1 && (
              <span className="lc-ld-hero-counter">1 / {allImages.length}</span>
            )}
          </div>

          <div className="lc-ld-hero-info">
            <div className="lc-ld-hero-info-text">
              <h1 className={`lc-ld-hero-name${!isLoggedIn ? ' lc-ld-hero-name--blurred' : ''}`}>{location.name}</h1>
              <p className="lc-ld-hero-meta-line">
                {[location.primary_label?.name ?? location.category, tLoc('hero.dine_in_label', 'Dine in'), isLoggedIn ? location.city : null].filter(Boolean).join(' · ')}
              </p>

              <div className="lc-ld-hero-stats-row">
                {location.rating != null && location.rating > 0 && (
                  <span className="lc-ld-hero-stat">
                    <Star size={14} strokeWidth={0} fill="var(--lc-gold-bright)" />
                    {Number(location.rating).toFixed(1)} ({location.rating_count ?? 0})
                  </span>
                )}
                {closingInfo?.open && closingInfo.closeTime && (
                  <span className="lc-ld-hero-stat lc-ld-hero-stat--open">
                    <Clock size={14} strokeWidth={2} /> {tLoc('hero.open_until_label', 'Open until')} {closingInfo.closeTime}
                  </span>
                )}
                {distanceKm != null ? (
                  <span className="lc-ld-hero-stat">
                    <Navigation size={14} strokeWidth={2} /> {formatDistance(distanceKm, locale)}
                  </span>
                ) : location.coordinates?.lat != null && (
                  <button type="button" className="lc-ld-hero-stat lc-ld-hero-stat--action" onClick={handleUseMyLocation}>
                    <Navigation size={14} strokeWidth={2} />
                    {locatingUser
                      ? tLoc('hero.locating_label', 'Locating…')
                      : tLoc('hero.use_my_location_label', 'Use my location')}
                  </button>
                )}
              </div>
              {locationError && (
                <p className="lc-ld-location-error">
                  {locationError === 'denied'
                    ? tLoc('hero.location_denied', "Location access was denied — enable it in your browser settings to see the distance.")
                    : locationError === 'timeout'
                      ? tLoc('hero.location_timeout', "Location request timed out — try again.")
                      : locationError === 'unavailable'
                        ? tLoc('hero.location_unavailable', "Couldn't determine your location — check your device's location settings and try again.")
                        : tLoc('hero.location_unsupported', "Your browser doesn't support location services.")}
                </p>
              )}

              <div className="lc-ld-hero-region-pill">
                <MapPin size={13} strokeWidth={2} />
                {tLoc('hero.discovering_label', "You're discovering")} <span className="lc-ld-hero-region-highlight">{tLoc('hero.region_name', 'Haarlem & Coast')}</span>
              </div>

              <p className="lc-ld-hero-tagline">{tLoc('hero.tagline', 'Selected for character, quality and local appreciation.')}</p>
            </div>

            {isLoggedIn ? (
              <div className="lc-ld-hero-cta-row">
                {mapsUrl && (
                  <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="lc-ld-hero-cta">
                    <Navigation size={18} strokeWidth={1.8} />
                    <span>{tLoc('card.route_label', 'Route')}</span>
                  </a>
                )}
                {passesChannelCheck('order') && (
                  <button type="button" className="lc-ld-hero-cta" onClick={() => setOrderBookModal({ type: 'order', url: location.order_link })}>
                    <ShoppingBag size={18} strokeWidth={1.8} />
                    <span>{tLoc('hero.order_direct_label', 'Order Direct')}</span>
                  </button>
                )}
                {passesChannelCheck('book') && (
                  <button type="button" className="lc-ld-hero-cta" onClick={() => setOrderBookModal({ type: 'book', url: location.book_link })}>
                    <Calendar size={18} strokeWidth={1.8} />
                    <span>{tLoc('hero.book_direct_label', 'Book Direct')}</span>
                  </button>
                )}
                {location.website && (
                  <a href={location.website} target="_blank" rel="noopener noreferrer" className="lc-ld-hero-cta">
                    <Globe size={18} strokeWidth={1.8} />
                    <span>{tLoc('hero.website_label', 'Website')}</span>
                  </a>
                )}
              </div>
            ) : (
              <button className="lc-ld-hero-login-btn" onClick={() => openAuthModal('login')}>
                {tLoc('card.login_to_view_label', 'Log in to view')}
              </button>
            )}
          </div>
        </div>

        {/* Tab navigation */}
        <div className="lc-ld-tabs">
          <div className="lc-ld-tabs-scroll">
            {TABS_VISIBLE.map(tab => (
              <button
                key={tab.key}
                className={`lc-ld-tab${activeTab === tab.key ? ' lc-ld-tab--active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tLoc(tab.labelKey, tab.labelFallback)}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content */}
        <div className="lc-ld-tab-content">

          {/* ── Benefits tab ── */}
          {activeTab === 'benefits' && (
            <div className="lc-ld-tab-pane">
              {/* Available Benefits — sits directly below the tab nav; only shows the
                  benefit-type cards that actually have a live Benefit at this location. */}
              {availableBenefitTypes.size > 0 && (
                <div className="lc-ld-benefits-avail">
                  <div className="lc-ld-benefits-avail-header">
                    <h3 className="lc-ld-benefits-section-title">{tLoc('benefits.title', 'Available Benefits')}</h3>
                    <HelpCircle size={16} strokeWidth={2} className="lc-ld-benefits-avail-help" />
                  </div>
                  <div className="lc-ld-benefit-type-cards">
                    {availableBenefitTypes.has('instant') && (
                      <div className="lc-ld-benefit-type-card lc-ld-benefit-type-card--green">
                        <div className="lc-ld-benefit-type-top">
                          <span className="lc-ld-benefit-type-icon"><Zap size={16} strokeWidth={2} /></span>
                          <span className="lc-ld-benefit-type-label">{tLoc('benefits.instant_label', 'INSTANT')}</span>
                        </div>
                        <p className="lc-ld-benefit-type-desc">{tLoc('benefits.instant_desc', 'Direct value during your visit')}</p>
                      </div>
                    )}
                    {availableBenefitTypes.has('loyalty') && (
                      <div className="lc-ld-benefit-type-card lc-ld-benefit-type-card--blue">
                        <div className="lc-ld-benefit-type-top">
                          <span className="lc-ld-benefit-type-icon"><Heart size={16} strokeWidth={2} /></span>
                          <span className="lc-ld-benefit-type-label">{tLoc('benefits.loyalty_label', 'LOYALTY')}</span>
                        </div>
                        <p className="lc-ld-benefit-type-desc">{tLoc('benefits.loyalty_desc', 'Value for supporting or returning')}</p>
                      </div>
                    )}
                    {availableBenefitTypes.has('unlock') && (
                      <div className="lc-ld-benefit-type-card lc-ld-benefit-type-card--purple">
                        <div className="lc-ld-benefit-type-top">
                          <span className="lc-ld-benefit-type-icon"><Unlock size={16} strokeWidth={2} /></span>
                          <span className="lc-ld-benefit-type-label">{tLoc('benefits.unlock_label', 'UNLOCK')}</span>
                        </div>
                        <p className="lc-ld-benefit-type-desc">{tLoc('benefits.unlock_desc', 'Unlock after a visit, spend or action')}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Deal cards */}
              {deals.length > 0 ? (
                <div className="lc-ld-deals-section">
                  <div className="lc-ld-deals-header lc-ld-deals-header--mini">
                    <h2 className="lc-ld-deals-title">{tLoc('benefits.deals_title', 'Benefits today')}</h2>
                    <span className="lc-ld-deals-count">{deals.length} {tLoc('benefits.count_suffix', 'available')}</span>
                  </div>
                  <div className="lc-ld-deals">
                    {deals.map((deal, i) => {
                      const da = getDealAccess(deal);
                      const cta = da.level === 'full' ? getDealCta(deal) : null;
                      const teaserCta = da.level === 'teaser'
                        ? [{ type: 'login', label: tDeal('cta.login_full_details_label', 'Log in for full details'), onClick: () => openAuthModal('login') }]
                        : null;
                      return (
                        <BenefitDealCard key={deal.position ?? i} deal={deal} location={location} locale={locale}
                          accessLevel={da.level} lockLabel={da.label} onLockClick={da.onClick} cta={cta} teaserCta={teaserCta} onNavigate={onNavigate} />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="lc-ld-no-deals"><p>{tLoc('benefits.no_deals', 'No active deals at this location right now.')}</p></div>
              )}

              {/* Membership pass prompt — anyone without an active pass */}
              {!hasActivePass && (
                <div className="lc-ld-pass-prompt-section">
                  <div className="lc-ld-pass-prompt">
                    <span className="lc-ld-pass-prompt-icon"><LockIcon /></span>
                    <div className="lc-ld-pass-prompt-body">
                      <p className="lc-ld-pass-prompt-title">{tLoc('benefits.pass_prompt_title', 'Membership Pass required')}</p>
                      <p className="lc-ld-pass-prompt-desc">{tLoc('benefits.pass_prompt_desc', 'These Benefits are available for members.')}</p>
                    </div>
                    <button type="button" className="lc-ld-pass-prompt-cta" onClick={() => onNavigate('passes')}>
                      <Crown size={14} strokeWidth={2} /> {tLoc('benefits.pass_prompt_cta', 'View pass')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Menu tab ── */}
          {activeTab === 'menu' && (
            <div className="lc-ld-tab-pane" style={{ paddingBottom: hasOffers && cartCount > 0 ? 88 : 0 }}>
              {hasOffers ? (
                <div className="lc-ld-menu-section" style={{ marginBottom: 0 }}>
                  <div className="lc-ld-menu-header">
                    <h2 className="lc-ld-menu-title">{tLoc('card.menu_label', 'Menu')}</h2>
                    <p className="lc-ld-menu-subtitle">{tLoc('menu.browse_subtitle', "Browse what's available and order directly.")}</p>
                  </div>

                  {menuCategories.length > 0 && (
                    <div className="lc-ld-menu-cat-pills">
                      {menuCategories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`lc-ld-menu-cat-pill${currentMenuCategoryId === cat.id ? ' lc-ld-menu-cat-pill--active' : ''}`}
                          onClick={() => setActiveMenuCategory(cat.id)}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="lc-ld-menu-items">
                    {visibleOffers.map((offer) => {
                      const inCartQty = cartItems
                        .filter((i) => i.offer_id === offer.id)
                        .reduce((sum, i) => sum + i.quantity, 0);
                      return (
                        <button
                          type="button"
                          key={offer.id}
                          className="lc-ld-menu-item"
                          onClick={() => handleOfferTap(offer)}
                        >
                          <div className="lc-ld-menu-item-body">
                            <h3 className="lc-ld-menu-item-name">{offer.name}</h3>
                            {offer.description && <p className="lc-ld-menu-item-desc">{offer.description}</p>}
                            <p className="lc-ld-menu-item-price">{formatPrice(offer.price)}</p>
                          </div>
                          <div className="lc-ld-menu-item-img-wrap">
                            <BenefitImage src={offer.images?.[0]} alt={offer.name} className="lc-ld-menu-item-img" iconSize={22} />
                          </div>
                          <span
                            className="lc-ld-menu-item-add"
                            role="button"
                            tabIndex={0}
                            aria-label={`Add ${offer.name}`}
                            onClick={(e) => { e.stopPropagation(); handleOfferTap(offer); }}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); handleOfferTap(offer); } }}
                          >
                            +
                            <UnreadBadge count={inCartQty} className="lc-ld-menu-item-add-badge" />
                          </span>
                        </button>
                      );
                    })}
                    {visibleOffers.length === 0 && (
                      <div className="lc-ld-no-deals"><p>{tLoc('menu.empty', 'No menu available for this location.')}</p></div>
                    )}
                  </div>
                </div>
              ) : hasLegacyMenu ? (
                <div className="lc-ld-menu-section" style={{ marginBottom: 0 }}>
                  <div className="lc-ld-menu-header">
                    <h2 className="lc-ld-menu-title">{tLoc('card.menu_label', 'Menu')}</h2>
                    <p className="lc-ld-menu-subtitle">{tLoc('card.menu_subtitle', "Browse what's on offer at this location.")}</p>
                  </div>

                  {location.menu.images?.length > 0 && (
                    <div className="lc-ld-menu-images-grid">
                      {location.menu.images.map((img, i) => (
                        <button key={i} className="lc-ld-menu-img-wrap" onClick={() => setMenuModalIdx(i)} aria-label={`View menu image ${i + 1}`}>
                          <img src={img} alt={`${location.name} menu ${i + 1}`} className="lc-ld-menu-img" />
                          <div className="lc-ld-menu-img-overlay">
                            <span className="lc-ld-menu-img-zoom">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {(location.menu.pdf_url || location.menu.external_link) && (
                    <div className="lc-ld-menu-links">
                      {location.menu.pdf_url && (
                        <a href={location.menu.pdf_url} target="_blank" rel="noopener noreferrer" className="lc-ld-menu-link-btn lc-ld-menu-link-btn--pdf">
                          <span className="lc-ld-menu-link-icon">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                          </span>
                          {tLoc('card.menu_pdf_label', 'Download PDF Menu')}
                        </a>
                      )}
                      {location.menu.external_link && (
                        <a href={location.menu.external_link} target="_blank" rel="noopener noreferrer" className="lc-ld-menu-link-btn lc-ld-menu-link-btn--link">
                          <span className="lc-ld-menu-link-icon">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                          </span>
                          {tLoc('card.menu_link_label', 'View Online Menu')}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="lc-ld-no-deals"><p>{tLoc('menu.empty', 'No menu available for this location.')}</p></div>
              )}
            </div>
          )}

          {/* ── Gallery tab ── */}
          {activeTab === 'gallery' && (
            <div className="lc-ld-tab-pane">
              <div className="lc-ld-images-section" style={{ marginBottom: 0 }}>
                <div className="lc-ld-images-title-row">
                  <p className="lc-ld-images-title">{tLoc('gallery.title', 'Location Gallery')}</p>
                </div>
                <div className="lc-ld-images-grid">
                  {allImages.map((img, i) => (
                    <img key={i} src={img} alt={`${location.name} ${i + 1}`} className="lc-ld-cafe-img" />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Info tab ── */}
          {activeTab === 'why' && hasInfoTab && (
            <div className="lc-ld-tab-pane">
              {hasWhySelected && (
                <div className="lc-ld-why-section">
                  <h2 className="lc-ld-why-title">{tLoc('info.why_title', 'Why selected?')}</h2>
                  {whyIntro && String(whyIntro).trim() && (
                    <p className="lc-ld-loc-desc" style={{ marginBottom: 24 }}>{String(whyIntro).trim()}</p>
                  )}
                  {whyReasons.length > 0 && (
                    <div className="lc-ld-why-reasons">
                      <p className="lc-ld-about-label" style={{ marginBottom: 16 }}>{tLoc('info.selected_for_label', 'Selected for:')}</p>
                      <div className="lc-ld-why-list">
                        {whyReasons.map((r, i) => (
                          <div key={i} className="lc-ld-why-item">
                            <WhyIcon reason={r.iconKey} />
                            <span className="lc-ld-why-item-text">{r.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isLoggedIn && hasContactInfo && (
                <div className="lc-ld-contact-section">
                  <h2 className="lc-ld-contact-title">{tLoc('info.contact_title', 'Contact & About')}</h2>
                  <div className="lc-ld-contact-list">
                    {address && (
                      <div className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><MapPin size={16} strokeWidth={2} /></span>
                        <span className="lc-ld-contact-text">{address}</span>
                        {mapsUrl && (
                          <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="lc-ld-contact-action">
                            {tLoc('card.route_label', 'Route')}
                          </a>
                        )}
                      </div>
                    )}
                    {phone && (
                      <div className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><Phone size={16} strokeWidth={2} /></span>
                        <span className="lc-ld-contact-text">{phone}</span>
                        <a href={`tel:${phone}`} className="lc-ld-contact-action">{tLoc('card.call_label', 'Call Me')}</a>
                      </div>
                    )}
                    {email && (
                      <div className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><Mail size={16} strokeWidth={2} /></span>
                        <span className="lc-ld-contact-text">{email}</span>
                        <a href={`mailto:${email}`} className="lc-ld-contact-action">{tLoc('info.email_label', 'Email')}</a>
                      </div>
                    )}
                    {location.website && (
                      <div className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><Globe size={16} strokeWidth={2} /></span>
                        <a href={location.website} target="_blank" rel="noopener noreferrer" className="lc-ld-contact-text lc-ld-contact-text--link">{location.website}</a>
                      </div>
                    )}
                    {todayHours && (
                      <div className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><Clock size={16} strokeWidth={2} /></span>
                        <span className="lc-ld-contact-text">{tLoc('info.open_today_template', 'Open today: {hours}').replace('{hours}', todayHours)}</span>
                        {location.is_open_now && (
                          <span className="lc-ld-contact-open-badge">{tLoc('info.open_now_label', 'Open now')}</span>
                        )}
                      </div>
                    )}
                    {hasWeeklyHours && (
                      <div className="lc-ld-hours-week">
                        <button
                          type="button"
                          className="lc-ld-hours-week-toggle"
                          onClick={() => setHoursExpanded((v) => !v)}
                          aria-expanded={hoursExpanded}
                        >
                          {hoursExpanded
                            ? tLoc('info.hide_hours_label', 'Hide full week')
                            : tLoc('info.see_hours_label', 'See full week')}
                          <ChevronDown size={14} strokeWidth={2} className={`lc-ld-hours-week-chevron${hoursExpanded ? ' lc-ld-hours-week-chevron--open' : ''}`} />
                        </button>
                        {hoursExpanded && (
                          <div className="lc-ld-hours-week-list">
                            {weeklyHours.map((d) => (
                              <div
                                key={d.day}
                                className={`lc-ld-hours-week-row${d.isToday ? ' lc-ld-hours-week-row--today' : ''}${d.isSpecial ? ' lc-ld-hours-week-row--special' : ''}`}
                              >
                                <span className="lc-ld-hours-week-day">{d.label}</span>
                                <span className="lc-ld-hours-week-time">
                                  {d.hoursText || tLoc('info.closed_label', 'Closed')}
                                  {d.isSpecial && (
                                    <span className="lc-ld-hours-week-special-tag">
                                      {d.specialNote || tLoc('info.special_hours_label', 'Special hours')}
                                    </span>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {upcomingSpecialDates.map((sd) => (
                      <div key={sd.id} className="lc-ld-contact-row">
                        <span className="lc-ld-contact-icon-box"><CalendarOff size={16} strokeWidth={2} /></span>
                        <span className="lc-ld-contact-text">
                          {sd.date}
                          {' · '}
                          {sd.closed
                            ? tLoc('info.closed_label', 'Closed')
                            : [sd.open_time, sd.close_time].filter(Boolean).join(' – ') || tLoc('info.hours_adjusted_label', 'Adjusted hours')}
                          {sd.note ? ` · ${sd.note}` : ''}
                        </span>
                      </div>
                    ))}
                    {socialEntries.length > 0 && (
                      <div className="lc-ld-social-row">
                        {socialEntries.map(({ key, label, icon, url }) => (
                          <a key={key} href={url} target="_blank" rel="noopener noreferrer" className="lc-ld-social-link">
                            <img src={icon} alt="" className="lc-ld-social-link-icon" /> {label}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  {description && (
                    <div className="lc-ld-about-block">
                      <p className="lc-ld-about-label">{tLoc('card.about_label', 'About the cafe')}</p>
                      <p className="lc-ld-loc-desc">{description}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Map tab ── */}
          {activeTab === 'map' && (
            <div className="lc-ld-tab-pane">
              {(location.coordinates || location.address) ? (
                <div className="lc-ld-map-section" style={{ marginBottom: 0 }}>
                  <div className="lc-ld-map-wrap" style={{ position: 'relative' }}>
                    <LocationMap coordinates={location.coordinates} address={location.address} />
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open in Google Maps"
                        style={{ position: 'absolute', inset: 0, zIndex: 1000, cursor: 'pointer' }}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="lc-ld-no-deals"><p>{tLoc('map.empty', 'No map available for this location.')}</p></div>
              )}
            </div>
          )}

        </div>
      </div>

      {activeTab === 'menu' && hasOffers && cartCount > 0 && (
        <div className="lc-ld-menu-cart-bar">
          <span className="lc-ld-menu-cart-icon-wrap">
            <ShoppingCart size={20} strokeWidth={2} />
            <span className="lc-ld-menu-cart-badge">{cartCount}</span>
          </span>
          <div className="lc-ld-menu-cart-info">
            <span className="lc-ld-menu-cart-count">{cartCount} {tLoc('menu.items_label', 'items')}</span>
            <span className="lc-ld-menu-cart-total">{formatPrice(cartTotal)}</span>
          </div>
          <button type="button" className="lc-ld-menu-cart-cta" onClick={() => onNavigate('location-cart', null, { slug: location.slug })}>
            {tLoc('menu.view_cart_label', 'View cart')}
          </button>
        </div>
      )}

      {selectedOffer && (
        <OfferItemModal
          offer={selectedOffer}
          onClose={() => setSelectedOffer(null)}
          onAddToCart={handleAddToCart}
          isSubmitting={addCartItem.isPending || updateCartItem.isPending}
          submitError={addCartItem.error?.message || updateCartItem.error?.message}
        />
      )}

      {menuModalIdx !== null && location.menu?.images?.length > 0 && (
        <MenuModal
          images={location.menu.images}
          startIndex={menuModalIdx}
          onClose={() => setMenuModalIdx(null)}
        />
      )}

      {ctaWarning && (
        <CtaWarningModal
          onClose={() => setCtaWarning(null)}
          onContinue={() => { ctaWarning.proceed(); setCtaWarning(null); }}
        />
      )}

      {orderBookModal && (
        <OrderBookModal
          type={orderBookModal.type}
          locationName={location.name}
          phone={phone}
          onClose={() => setOrderBookModal(null)}
          onConfirm={() => {
            const { url, deal } = orderBookModal;
            setOrderBookModal(null);
            runCtaAction(url, deal);
          }}
        />
      )}
    </main>
  );
};

export default LocationDetails;
