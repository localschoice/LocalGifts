import React, { useState, useLayoutEffect } from 'react';
import { Heart, Utensils, Star, Clock, QrCode, Gift, MapPin, Info, HelpCircle, ChevronRight, CheckCircle2, Lock } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/BenefitDetails.css';
import { useBenefit } from '../hooks/useBenefits';
import { useMe, useCustomerPass } from '../hooks/useAuth';
import { usePassByToken } from '../hooks/usePasses';
import { useAuthModal } from '../context/AuthContext';
import { useLikedIds, useToggleLike } from '../hooks/useLikes';
import BenefitImage from '../components/BenefitImage';
import LocationMap from '../components/LocationMap';
import OrderBookModal from '../components/OrderBookModal';
import CtaWarningModal from '../components/CtaWarningModal';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { safeGet } from '../lib/safeStorage';

const PASS_TOKEN_KEY = 'lc_pass_token';
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// Same window check as LocationDetails.js — kept local since it isn't exported from there.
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

function googleMapsUrl(location) {
  if (location.coordinates?.lat != null && location.coordinates?.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${location.coordinates.lat},${location.coordinates.lng}`;
  }
  if (location.address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.address)}`;
  }
  return null;
}

const InfoCard = ({ icon, title, children }) => (
  <div className="lc-bd-card">
    <div className="lc-bd-card-header">
      <span className="lc-bd-card-icon">{icon}</span>
      <h3 className="lc-bd-card-title">{title}</h3>
    </div>
    <div className="lc-bd-card-body">{children}</div>
  </div>
);

// Same 3-way classification used by the mini deal cards on Locations/LocationDetails —
// kept local since it isn't exported from either of those files.
function getDealBadge(deal, t) {
  const dealType = deal.deal_type;
  if (['Loyalty Reward', 'Loyalty Privilege', 'LOYALTY'].includes(dealType)) {
    return { label: t('badge_loyalty', 'LOYALTY'), variant: 'blue' };
  }
  if (['Spend & Unlock', 'Unlock Reward', 'UNLOCK'].includes(dealType)) {
    return { label: t('badge_unlock', 'UNLOCK'), variant: 'purple' };
  }
  return { label: t('badge_instant', 'INSTANT'), variant: 'green' };
}

function formatDealTime(t) {
  const m = String(t ?? '').match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function handleShare(title) {
  const url = window.location.href;
  if (navigator.share) {
    navigator.share({ title, url }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(url).catch(() => {});
  }
}

const BenefitDetails = ({ locationSlug, dealId, onNavigate }) => {
  const t = useCmsPage('benefit_details');
  const { locale } = useLocale();
  const [showOrderBookModal, setShowOrderBookModal] = useState(false);
  const [ctaWarning, setCtaWarning] = useState(null);
  const { data, isLoading, isError } = useBenefit(locationSlug, dealId, locale);

  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === 'Active';
  const { open: openAuthModal } = useAuthModal();
  const { dealIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  if (isLoading) {
    return (
      <main className="lc-bd-page">
        <div className="lc-ld-inner" style={{ paddingTop: 80, paddingBottom: 80 }}>
          <div className="lc-ld-skeleton-hero" />
          <div className="lc-ld-skeleton-panel" />
        </div>
      </main>
    );
  }

  if (isError || !data) {
    return (
      <main className="lc-bd-page">
        <div className="lc-ld-inner" style={{ paddingTop: 80, paddingBottom: 80 }}>
          <p style={{ color: '#535862', fontSize: 16 }}>{t('not_found_text', 'Benefit not found.')}</p>
          <button
            onClick={() => onNavigate('locations')}
            style={{ marginTop: 16, cursor: 'pointer', color: '#C9A96A', background: 'none', border: 'none', fontSize: 16, textDecoration: 'underline' }}
          >
            {t('back_to_locations', 'Back to Locations')}
          </button>
        </div>
      </main>
    );
  }

  const { location, deal } = data;
  const isSaved = dealIds.has(deal.id);
  const title = deal.title || t('default_title', 'Benefit');
  const badge = getDealBadge(deal, t);
  // Deals don't have their own image field from the API yet — BenefitImage falls back
  // to a placeholder icon instead of the location's photo when this resolves to null.
  const dealImage = deal.image || deal.image_url || null;

  const dealEnd = formatDealTime(deal.valid_time_end);
  const timeText = dealEnd
    ? `${t('valid_today_until_prefix', 'Valid today until')} ${dealEnd}`
    : t('valid_today', 'Valid today');
  const subtitle = deal.trigger_moment || deal.description || null;

  const passRequired = deal.visibility === 'pass_required';
  const isScan = (deal.action_type || 'scan') === 'scan';
  // Same mystery rule as the location/benefit cards: locked for any logged-out visitor,
  // and still locked post-login when the benefit is pass_required without an active pass.
  const locked = !isLoggedIn || (passRequired && !hasActivePass);
  const lockLabel = !isLoggedIn ? t('cta_login', 'Log in to reveal') : t('cta_pass_reveal', 'Get pass to reveal');

  const ctaLabel = !isLoggedIn
    ? t('cta_login', 'Log in to reveal')
    : passRequired && !hasActivePass
      ? t('cta_get_pass', 'Get Pass')
      : deal.action_type === 'order'
        ? t('cta_order_direct', 'Order direct')
        : deal.action_type === 'book'
          ? t('cta_book_direct', 'Book direct')
          : t('cta_scan_qr', 'Scan QR');

  const handleCta = () => {
    if (!isLoggedIn) { openAuthModal('login'); return; }
    if (passRequired && !hasActivePass) { onNavigate('passes'); return; }
    if (deal.action_type === 'order' || deal.action_type === 'book') { setShowOrderBookModal(true); return; }
    // Scope the scan to this one benefit — see QRScanPage.js/ClaimPage.js's deal_id handling.
    onNavigate('qr-scanner', null, { dealId: deal.id });
  };

  // Runs the actual redirect after the OrderBookModal is confirmed — warning first
  // if outside the deal's valid window, same behavior as LocationDetails.js's CTAs.
  const handleConfirmOrderBook = () => {
    setShowOrderBookModal(false);
    const url = deal.action_type === 'order' ? location.order_link : location.book_link;
    const openLink = () => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); };
    if (location.active === false) return;
    if (!isWithinValidWindow(deal)) { setCtaWarning({ proceed: openLink }); return; }
    openLink();
  };

  const mainCondition = deal.trigger_moment || null;
  const mapsUrl = googleMapsUrl(location);
  const waitStep = t('step_wait_confirmation', 'Wait for confirmation from the business.');
  const howToSteps = isScan
    ? [t('step_scan_1', "Open the Benefit and tap 'Scan QR'."), t('step_scan_2', 'Scan the QR code at the place.'), waitStep]
    : deal.action_type === 'order'
      ? [t('step_order_1', "Open the Benefit and tap 'Order direct'."), t('step_order_2', 'Place your order — the discount is applied at checkout.'), waitStep]
      : [t('step_book_1', "Open the Benefit and tap 'Book direct'."), t('step_book_2', 'Complete your booking with the business.'), waitStep];
  const extraConditions = [
    t('condition_1', 'Valid at the location only.'),
    t('condition_2', 'Not valid in combination with other offers.'),
    t('condition_3', 'Maximum 1 Benefit per person.'),
    t('condition_4', 'Availability may depend on busy moments or stock.'),
    t('condition_5', 'The business confirms the request at the location.'),
  ];

  return (
    <main className="lc-bd-page">
      <div className="lc-ld-hero-media">
        <div className="lc-ld-hero-nav">
          <button className="lc-ld-hero-nav-btn" onClick={() => onNavigate('location-details', null, location)} aria-label="Back">
            <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
          </button>
          <div className="lc-ld-hero-nav-actions">
            <button className="lc-ld-hero-nav-btn" aria-label="Share" onClick={() => handleShare(title)}>
              <img src="/images/share-icon.png" alt="" className="lc-ld-hero-nav-icon-img" />
            </button>
            {isLoggedIn && (
              <button
                className={`lc-ld-hero-nav-btn${isSaved ? ' lc-ld-hero-nav-btn--active' : ''}`}
                aria-label="Save"
                onClick={() => toggleLike({ entityType: 'deal', entityId: deal.id, liked: isSaved })}
              >
                <Heart size={16} strokeWidth={2} fill={isSaved ? 'var(--lc-gold-bright)' : 'none'} color={isSaved ? 'var(--lc-gold-bright)' : '#fff'} />
              </button>
            )}
          </div>
        </div>
        <BenefitImage
          src={locked ? null : dealImage}
          alt={locked ? '' : title}
          className={`lc-ld-hero-img${locked ? ' lc-ld-hero-img--blurred' : ''}`}
          iconSize={56}
        />
        {locked && (
          <div className="lc-ld-hero-mystery-overlay">
            <span className="lc-ld-hero-mystery-lock"><Lock size={14} strokeWidth={2} color="#fff" /></span>
            <span>{lockLabel}</span>
          </div>
        )}
      </div>

      <div className="lc-bd-hero-body">
        <h1 className={`lc-bd-title${locked ? ' lc-ld-hero-name--blurred' : ''}`}>{title}</h1>
        <div className="lc-bd-badge-row">
          <span className={`lc-bd-badge lc-bd-badge--${badge.variant}`}>{badge.label}</span>
        </div>

        <div className="lc-bd-location-row">
          <span className="lc-bd-location-icon"><Utensils size={16} strokeWidth={2} /></span>
          <div className="lc-bd-location-info">
            <span className="lc-bd-location-name">{location.name}</span>
            <span className="lc-bd-location-meta">
              {[location.primary_label?.name ?? location.category, location.city].filter(Boolean).join(' · ')}
            </span>
          </div>
          {location.rating != null && location.rating > 0 && (
            <span className="lc-bd-location-rating">
              <Star size={13} strokeWidth={0} fill="var(--lc-gold-bright)" />
              {Number(location.rating).toFixed(1)} ({location.rating_count ?? 0})
            </span>
          )}
        </div>

        <div className="lc-bd-divider" />

        <div className="lc-bd-validity-row">
          <Clock size={20} strokeWidth={2} color="var(--lc-gold-bright)" />
          <div className="lc-bd-validity-text">
            <span className="lc-bd-validity-time">{timeText}</span>
            {subtitle && <span className="lc-bd-validity-sub">{subtitle}</span>}
          </div>
        </div>

        <button type="button" className="lc-bd-cta" onClick={handleCta}>
          {isScan && <QrCode size={20} strokeWidth={2} />}
          {ctaLabel}
        </button>
        <p className="lc-bd-cta-caption">{t('validity_caption', 'Your validity period starts with your first valid scan.')}</p>

        <div className="lc-bd-sections">
          <InfoCard icon={<Gift size={18} strokeWidth={2} />} title={t('section_what_you_get', 'What you get')}>
            <p>{deal.description || title}</p>
          </InfoCard>

          {mainCondition && (
            <InfoCard icon={<Utensils size={18} strokeWidth={2} />} title={t('section_main_condition', 'Main condition')}>
              <p>{mainCondition}</p>
            </InfoCard>
          )}

          <InfoCard icon={<Clock size={18} strokeWidth={2} />} title={t('section_valid_time', 'Valid time')}>
            <p>{timeText}.</p>
          </InfoCard>

          <InfoCard icon={<Clock size={18} strokeWidth={2} />} title={t('section_extra_conditions', 'Extra conditions & exceptions')}>
            <ul className="lc-bd-condition-list">
              {extraConditions.map((c, i) => (
                <li key={i}>
                  <CheckCircle2 size={15} strokeWidth={2} color="var(--lc-gold-bright)" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </InfoCard>

          <InfoCard icon={<MapPin size={18} strokeWidth={2} />} title={t('section_where_to_use', 'Where to use')}>
            {locked ? (
              <p>{lockLabel}</p>
            ) : (
              <div className="lc-bd-map-card">
                <div className="lc-bd-map-thumb">
                  <LocationMap coordinates={location.coordinates} address={location.address} />
                  {mapsUrl && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" aria-label="Open in Google Maps" className="lc-bd-map-thumb-link" />
                  )}
                </div>
                <div className="lc-bd-map-address">
                  <span className="lc-bd-map-name">{location.name}</span>
                  {location.address && <span>{location.address}</span>}
                  {location.city && <span>{location.city}</span>}
                  <span className="lc-bd-map-region">{t('map_region_label', 'Haarlem & Coast')}</span>
                </div>
              </div>
            )}
          </InfoCard>

          <InfoCard icon={<Info size={18} strokeWidth={2} />} title={t('section_how_to_use', 'How to use this Benefit')}>
            <ol className="lc-bd-steps-list">
              {howToSteps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
            <p className="lc-bd-steps-warning">{t('steps_warning', 'Only after confirmation does the Benefit count as used.')}</p>
          </InfoCard>

          <button type="button" className="lc-bd-faq-row" onClick={() => onNavigate('faq')}>
            <HelpCircle size={18} strokeWidth={2} />
            <span>{t('faq_link_label', 'Frequently asked questions')}</span>
            <ChevronRight size={18} strokeWidth={2} />
          </button>
        </div>
      </div>

      {showOrderBookModal && (
        <OrderBookModal
          type={deal.action_type}
          locationName={location.name}
          phone={location.contact?.phone}
          onClose={() => setShowOrderBookModal(false)}
          onConfirm={handleConfirmOrderBook}
        />
      )}

      {ctaWarning && (
        <CtaWarningModal
          onClose={() => setCtaWarning(null)}
          onContinue={() => { ctaWarning.proceed(); setCtaWarning(null); }}
        />
      )}
    </main>
  );
};

export default BenefitDetails;
