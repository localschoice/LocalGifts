import React, { useState } from 'react';
import {
  ShieldCheck,
  ArrowRight,
  Lock,
  Clock,
  Users,
  Star,
  MapPin,
  Search,
  Gift,
  Store,
  Check,
  Landmark,
  MoreHorizontal,
} from 'lucide-react';
import '../styles/AreaHaarlemCoast.css';
import { useCmsPage } from '../hooks/useCms';
import { useAreas } from '../hooks/useAreas';
import PlaceTipModal from '../components/PlaceTipModal';
import { LIVE_AREA_SLUG } from '../constants/areas';

// Same public roadmap fallback used elsewhere — shown when the API hasn't
// onboarded these areas yet, so the strip never looks empty.
const FUTURE_AREA_NAMES = [
  'Rotterdam Area',
  'The Hague & Coast',
  'Leiden & Dunes',
  'Groningen Area',
  'Maastricht Hills',
  'Brabant Area',
  'Eindhoven Area',
  'Twente Area',
  'Amsterdam Area',
  'Utrecht Area',
  'Alkmaar & North Coast',
];

const JOURNEY_AREAS_VISIBLE_COUNT = 4;

const AreaHaarlemCoast = ({ onNavigate }) => {
  const t = useCmsPage('area_haarlem_coast');
  const { data: apiAreas = [] } = useAreas();

  const journeyStatusLabel = t('journey.status_label', 'Coming soon');
  const upcomingApiAreaNames = new Set(
    apiAreas.filter((a) => a.slug !== LIVE_AREA_SLUG).map((a) => a.name),
  );
  const upcomingAreas = [
    ...apiAreas.filter((a) => a.slug !== LIVE_AREA_SLUG).map((a) => a.name),
    ...FUTURE_AREA_NAMES.filter((name) => !upcomingApiAreaNames.has(name)),
  ];
  const visibleUpcomingAreas = upcomingAreas.slice(0, JOURNEY_AREAS_VISIBLE_COUNT);
  const remainingAreasCount = Math.max(upcomingAreas.length - visibleUpcomingAreas.length, 0);

  const goToRoadmap = () => onNavigate && onNavigate('community');

  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    // No backend endpoint yet — just acknowledge locally until one exists.
    setSubmitted(true);
  };

  const mysteryCards = [
    {
      img: '/images/10.png',
      icon: <Lock size={18} strokeWidth={2} />,
      title: t('mystery.card1_title', 'A local favourite is coming'),
      meta: t('mystery.card1_meta', 'Haarlem · Restaurant'),
      status: t('mystery.card1_status', 'Selected'),
      caption: t('mystery.card1_caption', 'Reveal soon'),
    },
    {
      img: '/images/11.png',
      icon: <Lock size={18} strokeWidth={2} />,
      title: t('mystery.card2_title', 'Selected for explorers'),
      meta: t('mystery.card2_meta', 'Zandvoort · Coffee'),
      status: t('mystery.card2_status', 'Selected'),
      caption: t('mystery.card2_caption', 'Reveal soon'),
    },
    {
      img: '/images/12.png',
      icon: <Clock size={18} strokeWidth={2} />,
      variant: 'review',
      title: t('mystery.card3_title', 'A trusted local place'),
      meta: t('mystery.card3_meta', 'Heemstede · Wellness'),
      status: t('mystery.card3_status', 'Under review'),
      caption: t('mystery.card3_caption', 'More coming soon'),
    },
  ];

  const values = [
    {
      icon: <ShieldCheck size={26} strokeWidth={1.75} />,
      title: t('values.item1_title', 'Selected with care'),
      desc: t('values.item1_desc', 'We carefully review local places for quality, character, hospitality and reputation.'),
    },
    {
      icon: <Users size={26} strokeWidth={1.75} />,
      title: t('values.item2_title', 'Praised by locals'),
      desc: t('values.item2_desc', 'Recommendations from locals help us discover which places are truly appreciated.'),
    },
    {
      icon: <Star size={26} strokeWidth={1.75} />,
      title: t('values.item3_title', 'Loyalty gets more'),
      desc: t('values.item3_desc', 'Those who return and become loyal can receive increasingly more value.'),
    },
  ];

  const selectionStats = [
    {
      icon: <MapPin size={20} strokeWidth={1.75} />,
      value: t('selection_update.stat1_value', '36'),
      label: t('selection_update.stat1_label', 'Places visited'),
    },
    {
      icon: <Search size={20} strokeWidth={1.75} />,
      value: t('selection_update.stat2_value', '15'),
      label: t('selection_update.stat2_label', 'Under review'),
    },
    {
      icon: <Star size={20} strokeWidth={1.75} />,
      value: t('selection_update.stat3_value', '8'),
      label: t('selection_update.stat3_label', 'Selected'),
    },
    {
      icon: <Gift size={20} strokeWidth={1.75} />,
      value: t('selection_update.stat4_value', '19'),
      label: t('selection_update.stat4_label', 'Benefits prepared'),
    },
  ];

  const businessItems = [
    {
      title: t('business.item1_title', 'No commission'),
      desc: t('business.item1_desc', 'No commission on direct orders or bookings.'),
    },
    {
      title: t('business.item2_title', 'Your Benefit, your rules'),
      desc: t('business.item2_desc', 'You decide what you offer, for whom, when and under which conditions.'),
    },
    {
      title: t('business.item3_title', 'The right members'),
      desc: t('business.item3_desc', 'Reach suitable customers at moments when extra visits are truly valuable.'),
    },
  ];

  return (
    <main className="ahc-page">
      <section className="ahc-hero">
        <div className="ahc-hero-banner">
          <img
            src="/generated/harleem-hero-bg.png"
            alt={t('hero.title', 'Locals Choice is now live in Haarlem & Coast.')}
            className="ahc-hero-banner-img"
          />
          <div className="ahc-hero-banner-fade" aria-hidden="true" />

          <svg viewBox="0 0 200 200" className="ahc-seal" aria-hidden="true">
            <defs>
              <path id="ahcSealTopArc" d="M 24,100 A 76,76 0 0 1 176,100" />
              <path id="ahcSealBottomArc" d="M 176,104 A 76,76 0 0 1 24,104" />
            </defs>
            <circle cx="100" cy="100" r="94" className="ahc-seal-ring-outer" />
            <circle cx="100" cy="100" r="68" className="ahc-seal-ring-inner" />
            <text className="ahc-seal-arc-text">
              <textPath href="#ahcSealTopArc" startOffset="50%" textAnchor="middle">
                {t('hero.badge_seal_top', 'Selected on character')}
              </textPath>
            </text>
            <text className="ahc-seal-arc-text">
              <textPath href="#ahcSealBottomArc" startOffset="50%" textAnchor="middle">
                {t('hero.badge_seal_bottom', 'Praised by locals')}
              </textPath>
            </text>
            <text x="100" y="112" textAnchor="middle" className="ahc-seal-center">
              {t('hero.badge_seal_center', 'LC')}
            </text>
          </svg>

          <div className="ahc-hero-copy">
            <span className="ahc-hero-badge">{t('hero.badge', 'COMING SOON IN HAARLEM & COAST')}</span>
            <h1 className="ahc-hero-title">
              {t('hero.title', 'Locals Choice is now live in Haarlem & Coast.')}
            </h1>
            <p className="ahc-hero-subtitle">
              {t('hero.subtitle', 'We select local places for character, quality and genuine local appreciation.')}
            </p>

            <form className="ahc-hero-form" onSubmit={handleSubmit}>
              <input
                type="email"
                required
                className="ahc-hero-input"
                placeholder={t('hero.email_placeholder', 'Your email address')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="ahc-hero-submit">
                {submitted ? '✓' : t('hero.email_cta', 'Keep me updated')}
              </button>
            </form>

            <p className="ahc-hero-privacy">
              <ShieldCheck size={16} strokeWidth={2} />
              {t('hero.privacy_note', 'No spam. Only relevant updates about the selection and reveal.')}
            </p>

            <button
              type="button"
              className="ahc-hero-business-link"
              onClick={() => onNavigate && onNavigate('for-business')}
            >
              {t('hero.business_link', 'For businesses')}
              <ArrowRight size={16} strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="ahc-mystery-row">
          {mysteryCards.map((card, i) => (
            <div className="ahc-mystery-item" key={i}>
              <div className={`ahc-mystery-card${card.variant === 'review' ? ' ahc-mystery-card--review' : ''}`}>
                <img src={card.img} alt="" className="ahc-mystery-card-img" />
                <div className="ahc-mystery-card-overlay" />
                <div className="ahc-mystery-card-content">
                  <span className="ahc-mystery-card-icon">{card.icon}</span>
                  <h3 className="ahc-mystery-card-title">{card.title}</h3>
                  <span className="ahc-mystery-card-meta">{card.meta}</span>
                  <span className="ahc-mystery-card-status">{card.status}</span>
                </div>
              </div>
              <span className="ahc-mystery-caption">{card.caption}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="ahc-values">
        <div className="ahc-values-inner">
          <span className="ahc-values-eyebrow">
            {t('values.eyebrow', 'WHAT LOCALS CHOICE STANDS FOR')}
          </span>

          <div className="ahc-values-grid">
            {values.map((v, i) => (
              <div className="ahc-values-item" key={i}>
                <span className="ahc-values-icon">{v.icon}</span>
                <h3 className="ahc-values-title">{v.title}</h3>
                <p className="ahc-values-desc">{v.desc}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="ahc-values-cta"
            onClick={() => onNavigate && onNavigate('about')}
          >
            {t('values.cta', 'View our principles')}
            <ArrowRight size={16} strokeWidth={2} />
          </button>
        </div>
      </section>

      <section className="ahc-selection-update">
        <div className="ahc-su-inner">
          <div className="ahc-su-card">
            <div className="ahc-su-left">
              <div className="ahc-su-eyebrow">
                <span>{t('selection_update.badge_line1', 'SELECTION UPDATE')}</span>
                <span>{t('selection_update.badge_line2', 'THE LAST 30 DAYS')}</span>
              </div>
              <div className="ahc-su-stats">
                {selectionStats.map((s, i) => (
                  <div className="ahc-su-stat" key={i}>
                    <span className="ahc-su-stat-icon">{s.icon}</span>
                    <span className="ahc-su-stat-value">{s.value}</span>
                    <span className="ahc-su-stat-label">{s.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="ahc-su-right">
              <p className="ahc-su-copy">
                {t('selection_update.copy', 'Not every place we visit makes the selection. We only choose Locations we would recommend ourselves.')}
              </p>
              <PlaceTipModal
                triggerClassName="ahc-su-cta"
                triggerLabel={(
                  <>
                    {t('selection_update.cta', 'Tip a local favourite')}
                    <ArrowRight size={16} strokeWidth={2} />
                  </>
                )}
              />
              <p className="ahc-su-disclaimer">
                {t('selection_update.disclaimer', 'A recommendation is a valuable local signal. Every submitted place is reviewed independently.')}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="ahc-business">
        <div className="ahc-business-inner">
          <div className="ahc-business-header">
            <span className="ahc-business-icon-wrap">
              <Store size={26} strokeWidth={1.75} />
            </span>
            <div>
              <span className="ahc-business-eyebrow">{t('business.eyebrow', 'FOR BUSINESSES')}</span>
              <h2 className="ahc-business-title">
                {t('business.title', 'A fairer model for local growth.')}
              </h2>
            </div>
          </div>

          <div className="ahc-business-grid">
            {businessItems.map((item, i) => (
              <div className="ahc-business-item" key={i}>
                <span className="ahc-business-item-icon">
                  <Check size={14} strokeWidth={3} />
                </span>
                <div className="ahc-business-item-body">
                  <h3 className="ahc-business-item-title">{item.title}</h3>
                  <p className="ahc-business-item-desc">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="ahc-business-cta"
            onClick={() => onNavigate && onNavigate('for-business')}
          >
            {t('business.cta', 'Discover LOCALS CHOICE for businesses')}
            <ArrowRight size={16} strokeWidth={2} />
          </button>
        </div>
      </section>

      <section className="ahc-journey">
        <div className="ahc-journey-inner">
          <div className="ahc-journey-strip">
            <div className="ahc-journey-featured">
              <span className="ahc-journey-kicker">{t('journey.kicker', 'Our journey starts here')}</span>
              <span className="ahc-journey-badge">{t('journey.featured_badge', 'First launch area')}</span>
              <h2 className="ahc-journey-area">{t('journey.featured_area', 'Haarlem & Coast')}</h2>
              <p className="ahc-journey-tagline">{t('journey.featured_tagline', 'Where it begins.')}</p>
              <button type="button" className="ahc-journey-cta" onClick={goToRoadmap}>
                {t('journey.featured_cta', 'View the roadmap')}
                <ArrowRight size={15} strokeWidth={2} />
              </button>

              <svg viewBox="0 0 220 140" className="ahc-journey-illustration" aria-hidden="true">
                <rect x="6" y="70" width="34" height="60" />
                <path d="M6 70 L23 52 L40 70" />
                <rect x="44" y="86" width="30" height="44" />
                <path d="M44 86 L59 70 L74 86" />
                <rect x="78" y="60" width="26" height="70" />
                <path d="M78 60 L91 44 L104 60" />
                <line x1="130" y1="18" x2="130" y2="130" />
                <circle cx="130" cy="18" r="4" />
                <line x1="130" y1="18" x2="152" y2="8" />
                <line x1="130" y1="18" x2="150" y2="30" />
                <line x1="130" y1="18" x2="112" y2="30" />
                <line x1="130" y1="18" x2="110" y2="8" />
                <rect x="150" y="94" width="30" height="36" />
                <path d="M150 94 L165 78 L180 94" />
                <rect x="184" y="78" width="30" height="52" />
                <path d="M184 78 L199 60 L214 78" />
              </svg>
            </div>

            {visibleUpcomingAreas.map((name) => (
              <button type="button" className="ahc-journey-chip" key={name} onClick={goToRoadmap}>
                <Landmark size={26} strokeWidth={1.5} className="ahc-journey-chip-icon" />
                <span className="ahc-journey-chip-name">{name}</span>
                <span className="ahc-journey-chip-status">{journeyStatusLabel}</span>
              </button>
            ))}

            {remainingAreasCount > 0 && (
              <button type="button" className="ahc-journey-chip" onClick={goToRoadmap}>
                <MoreHorizontal size={26} strokeWidth={1.5} className="ahc-journey-chip-icon" />
                <span className="ahc-journey-chip-name">{t('journey.more_label', 'More Areas')}</span>
                <span className="ahc-journey-chip-status">{t('journey.more_status', 'to follow')}</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};

export default AreaHaarlemCoast;
