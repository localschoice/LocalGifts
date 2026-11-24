import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Lock,
  ShieldCheck,
  Gift,
  Star,
  MapPin,
  Percent,
  SlidersHorizontal,
  TrendingUp,
  Users,
  Mail,
  CheckCircle2,
} from 'lucide-react';
import '../styles/ComingSoon.css';
import { useCmsPage } from '../hooks/useCms';
import { useTheme } from '../context/ThemeContext';
import { useContactModal } from '../context/ContactModalContext';
import PlaceTipModal from '../components/PlaceTipModal';
import { safeGet } from '../lib/safeStorage';

const scrollToId = (id) => {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
};

// Compact expansion route shown below the "First launch area" card — a plain
// list, not large "Coming Soon" tiles, per the reviewed spec. Names are never
// abbreviated so they can't get cut off in the UI.
const EXPANSION_AREA_KEYS = [
  ['journey.area_rotterdam', 'Rotterdam Area'],
  ['journey.area_the_hague', 'The Hague & Coast'],
  ['journey.area_leiden', 'Leiden & Dunes'],
  ['journey.area_groningen', 'Groningen Area'],
  ['journey.area_maastricht', 'Maastricht Hills'],
];

const ComingSoon = ({ onNavigate }) => {
  const t = useCmsPage('coming_soon');
  const { setTheme } = useTheme();
  const { open: openContactModal } = useContactModal();

  // Coming Soon is always light, regardless of the rest of the app's theme
  // toggle — force it on mount and restore the user's real preference on
  // unmount so other pages aren't stranded in light mode.
  const previousThemeRef = useRef(null);
  useEffect(() => {
    previousThemeRef.current = safeGet('lc_theme');
    setTheme('light');
    return () => {
      const prev = previousThemeRef.current;
      if (prev === 'dark' || prev === 'light') {
        setTheme(prev);
      } else {
        setTheme(window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
      }
    };
  }, [setTheme]);

  const forBusinessesLabel = t('shared.for_businesses_label', 'For businesses');

  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleEarlyAccessSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
  };

  const goToHaarlemCoast = () => onNavigate && onNavigate('area-haarlem-coast');
  const goToRoadmap = () => onNavigate && onNavigate('community');
  const goToTenPrinciples = () => onNavigate && onNavigate('ten-principles');

  const mysteryCards = [
    {
      img: '/images/10.png',
      tagline: t('mystery.card1_tagline', 'A local favourite is coming'),
      meta: t('mystery.card1_meta', 'Haarlem · Restaurant'),
      status: t('mystery.card1_status', 'Selected'),
    },
    {
      img: '/images/11.png',
      tagline: t('mystery.card2_tagline', 'Selected for explorers'),
      meta: t('mystery.card2_meta', 'Zandvoort · Coffee'),
      status: t('mystery.card2_status', 'Recommended by locals'),
    },
    {
      img: '/images/12.png',
      tagline: t('mystery.card3_tagline', 'A trusted local place'),
      meta: t('mystery.card3_meta', 'Heemstede · Wellness'),
      status: t('mystery.card3_status', 'Selected'),
    },
    {
      img: '/images/10.png',
      tagline: t('mystery.card4_tagline', 'A polished local choice'),
      meta: t('mystery.card4_meta', 'Haarlem · Hair salon'),
      status: t('mystery.card4_status', 'Selected'),
    },
    {
      img: '/images/11.png',
      tagline: t('mystery.card5_tagline', 'A refreshing coastal favourite'),
      meta: t('mystery.card5_meta', 'Bloemendaal · Lunch'),
      status: t('mystery.card5_status', 'Tipped by locals'),
    },
  ];

  const promises = [
    {
      icon: <ShieldCheck size={22} strokeWidth={2} />,
      title: t('promises.item1_title', 'Selected with care'),
      desc: t('promises.item1_desc', 'Local places are carefully reviewed for quality, character, hospitality and reputation.'),
    },
    {
      icon: <Gift size={22} strokeWidth={2} />,
      title: t('promises.item2_title', 'Loyalty pays off'),
      desc: t('promises.item2_desc', 'Members can receive more value as they return and become more loyal.'),
    },
    {
      icon: <Star size={22} strokeWidth={2} />,
      title: t('promises.item3_title', 'Better matched moments'),
      desc: t('promises.item3_desc', 'Benefits connect the right member with the right business at moments that suit both sides.'),
    },
  ];

  const firstSelectionCards = [
    {
      tagline: t('first_selection.card1_tagline', 'A characterful local taste'),
      meta: t('first_selection.card1_meta', 'Haarlem · Bakery'),
      status1: t('first_selection.card1_status1', 'Selected'),
      status2: t('first_selection.card1_status2', 'Reveal coming soon'),
    },
    {
      tagline: t('first_selection.card2_tagline', 'A local stop by the coast'),
      meta: t('first_selection.card2_meta', 'Zandvoort · Lunch'),
      status1: t('first_selection.card2_status1', 'Recommended by locals'),
      status2: t('first_selection.card2_status2', 'Under review'),
    },
    {
      tagline: t('first_selection.card3_tagline', 'A moment to recharge'),
      meta: t('first_selection.card3_meta', 'Bloemendaal · Experience'),
      status1: t('first_selection.card3_status1', 'Selected'),
      status2: t('first_selection.card3_status2', 'Reveal coming soon'),
    },
  ];

  const selectionStats = [
    { value: t('first_selection.stat1_value', '31'), label: t('first_selection.stat1_label', 'places visited') },
    { value: t('first_selection.stat2_value', '8'), label: t('first_selection.stat2_label', 'tipped by locals') },
    { value: t('first_selection.stat3_value', '12'), label: t('first_selection.stat3_label', 'definitively selected') },
    { value: t('first_selection.stat4_value', '29'), label: t('first_selection.stat4_label', 'Benefits prepared') },
  ];

  const businessItems = [
    {
      icon: <Percent size={20} strokeWidth={2} />,
      title: t('business.item1_title', 'No platform commission'),
      desc: t('business.item1_desc', 'Revenue from direct transactions remains with your business.'),
    },
    {
      icon: <SlidersHorizontal size={20} strokeWidth={2} />,
      title: t('business.item2_title', 'Your Benefit. Your terms.'),
      desc: t('business.item2_desc', 'You decide what you offer, when it is active and under which conditions.'),
    },
    {
      icon: <TrendingUp size={20} strokeWidth={2} />,
      title: t('business.item3_title', 'Valuable moments'),
      desc: t('business.item3_desc', 'Use Benefits to generate additional visits, higher spending, introductions or loyalty.'),
    },
    {
      icon: <Users size={20} strokeWidth={2} />,
      title: t('business.item4_title', 'Grow with us'),
      desc: t('business.item4_desc', 'Earn from memberships that can be directly attributed to your business.'),
    },
  ];

  return (
    <main className="cs-page">
      <section className="cs-hero">
        <div className="cs-hero-inner">
          <div className="cs-hero-copy">
            <div className="cs-hero-badge">
              <span className="cs-hero-badge-label">{t('hero.badge', 'LAUNCHING IN')}</span>
              <span className="cs-hero-badge-area">{t('hero.area', 'Haarlem & Coast')}</span>
            </div>

            <h1 className="cs-hero-title">
              {t('hero.title', 'Something new is coming.')}
            </h1>

            <p className="cs-hero-subtitle">
              {t('hero.subtitle', 'Discover carefully selected places with more confidence. Come back and get more.')}
            </p>

            <div className="cs-hero-ctas">
              <button
                type="button"
                className="cs-btn-primary"
                onClick={() => scrollToId('cs-early-access')}
              >
                {t('hero.cta_primary', 'Get Early Access')}
                <ArrowRight size={18} strokeWidth={2} />
              </button>
              <div className="cs-hero-secondary-group">
                <button
                  type="button"
                  className="cs-btn-secondary"
                  onClick={() => scrollToId('cs-business')}
                >
                  {forBusinessesLabel}
                </button>
                <span className="cs-hero-secondary-tagline">
                  {t('hero.business_tagline', 'No commission. Full control over your Benefits.')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="cs-mystery" id="cs-mystery-cards">
        <div className="cs-mystery-inner">
          <div className="cs-mystery-track">
            {mysteryCards.map((card, i) => (
              <div className="cs-mystery-card" key={i}>
                <div className="cs-mystery-card-media">
                  <img src={card.img} alt="" className="cs-mystery-card-img" />
                  <span className="cs-mystery-card-lock">
                    <Lock size={20} strokeWidth={2} />
                  </span>
                </div>
                <div className="cs-mystery-card-body">
                  <h3 className="cs-mystery-card-tagline">{card.tagline}</h3>
                  <span className="cs-mystery-card-meta">{card.meta}</span>
                  <span className="cs-mystery-card-status">{card.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="cs-promises" id="cs-promises">
        <div className="cs-promises-inner">
          <h2 className="cs-promises-title">{t('promises.title', 'The three promises')}</h2>
          <div className="cs-promises-grid">
            {promises.map((p, i) => (
              <div className="cs-promise-card" key={i}>
                <span className="cs-promise-icon">{p.icon}</span>
                <div className="cs-promise-card-body">
                  <h3 className="cs-promise-card-title">{p.title}</h3>
                  <p className="cs-promise-card-desc">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="cs-first-selection" id="cs-first-selection">
        <div className="cs-first-selection-inner">
          <h2 className="cs-first-selection-title">{t('first_selection.title', 'The first selection is taking shape')}</h2>
          <p className="cs-first-selection-copy">
            {t('first_selection.copy', 'A first look at what we are preparing in Haarlem & Coast.')}
          </p>

          <div className="cs-showcase-track">
            {firstSelectionCards.map((card, i) => {
              const gold = i === 0 || i === 2;
              return (
                <div className="cs-showcase-card" key={`card-${i}`}>
                  <span className={`cs-revealed-row-lock${gold ? ' cs-revealed-row-lock--gold' : ''}`}>
                    <Lock size={18} strokeWidth={2} />
                  </span>
                  <h3 className="cs-revealed-row-title">{card.tagline}</h3>
                  <span className="cs-revealed-row-meta">{card.meta}</span>
                  <div className="cs-revealed-row-statuses cs-revealed-row-statuses--stacked">
                    <span className={`cs-revealed-row-status${gold ? ' cs-revealed-row-status--gold' : ''}`}>
                      {card.status1}
                    </span>
                    <span className="cs-revealed-row-status cs-revealed-row-status--muted">
                      {card.status2}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <span className="cs-selection-update-eyebrow">
            {t('first_selection.stats_eyebrow', 'In July')}
          </span>

          <div className="cs-showcase-track cs-showcase-track--stats">
            {selectionStats.map((stat, i) => (
              <div className="cs-showcase-stat" key={`stat-${i}`}>
                <span className="cs-selection-stat-value">{stat.value}</span>
                <span className="cs-selection-stat-label">{stat.label}</span>
              </div>
            ))}
          </div>

          <div className="cs-help-shape-wrap">
            <img src="/images/13.png" alt="" className="cs-help-shape-img" />

            <div className="cs-help-shape">
              <p className="cs-help-shape-subtitle">
                {t('first_selection.disclaimer', 'Not every place we visit or receive as a recommendation makes the selection. We only choose Locations that we would confidently recommend ourselves.')}
              </p>

              <PlaceTipModal
                triggerClassName="cs-pill-btn"
                triggerLabel={(
                  <>
                    <MapPin size={16} strokeWidth={2} />
                    {t('first_selection.cta', 'Recommend a Local Favourite')}
                  </>
                )}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="cs-early-access" id="cs-early-access">
        <div className="cs-early-access-inner">
          <h2 className="cs-early-access-title">
            {t('early_access.title', 'Be the first to discover what is coming')}
          </h2>
          <p className="cs-early-access-copy">
            {t('early_access.copy', 'Receive selection updates, reveals and a notification as soon as LOCALS CHOICE opens in Haarlem & Coast.')}
          </p>

          {subscribed ? (
            <div className="cs-early-access-success">
              <CheckCircle2 size={20} strokeWidth={2} />
              <span>{t('early_access.success', "You're on the list — we'll be in touch.")}</span>
            </div>
          ) : (
            <form className="cs-early-access-form" onSubmit={handleEarlyAccessSubmit}>
              <div className="cs-early-access-field">
                <Mail size={18} strokeWidth={2} className="cs-early-access-field-icon" />
                <input
                  type="email"
                  required
                  placeholder={t('early_access.email_placeholder', 'Email address')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="cs-early-access-input"
                />
              </div>
              <button type="submit" className="cs-btn-primary">
                {t('early_access.submit', 'Get Early Access')}
                <ArrowRight size={18} strokeWidth={2} />
              </button>
            </form>
          )}

          <p className="cs-early-access-disclaimer">
            {t('early_access.disclaimer', 'No spam. Only important updates about the first selection and launch.')}
          </p>
        </div>
      </section>

      <section className="cs-business" id="cs-business">
        <div className="cs-business-inner">
          <span className="cs-section-eyebrow">{t('business.badge', 'For businesses')}</span>
          <h2 className="cs-business-title">{t('business.title', 'Local growth without platform commission')}</h2>
          <p className="cs-business-intro">
            {t('business.intro', 'LOCALS CHOICE connects relevant Members with local businesses without charging commission on direct orders or bookings.')}
          </p>

          <div className="cs-business-grid">
            {businessItems.map((item, i) => (
              <div className="cs-business-item" key={i}>
                <span className="cs-business-icon">{item.icon}</span>
                <h3 className="cs-business-item-title">{item.title}</h3>
                <p className="cs-business-item-desc">{item.desc}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="cs-business-cta"
            onClick={() => onNavigate && onNavigate('for-business')}
          >
            {t('business.cta', 'Learn more for businesses')}
          </button>
        </div>
      </section>

      <section className="cs-journey" id="cs-journey">
        <div className="cs-journey-inner">
          <span className="cs-section-eyebrow">{t('journey.badge', 'Our journey starts here')}</span>
          <h2 className="cs-journey-title">{t('journey.title', 'Expanding area by area.')}</h2>
          <p className="cs-journey-subtitle">
            {t('journey.subtitle', 'We are starting close to home and building outward from Haarlem & Coast.')}
          </p>

          <div className="cs-journey-featured">
            <span className="cs-journey-featured-icon">
              <MapPin size={22} strokeWidth={2} />
            </span>
            <div className="cs-journey-featured-body">
              <span className="cs-journey-featured-badge">
                {t('journey.featured_badge', 'FIRST LAUNCH AREA')}
              </span>
              <h3 className="cs-journey-featured-area">
                {t('journey.featured_area', 'Haarlem & Coast')}
              </h3>
              <p className="cs-journey-featured-tagline">
                {t('journey.featured_tagline', 'Haarlem, Heemstede, Bloemendaal, Overveen, Aerdenhout, Bentveld, Bennebroek, Vogelenzang, Zandvoort, Santpoort-Noord, Santpoort-Zuid, Driehuis, Velserbroek, Velsen-Zuid and IJmuiden.')}
              </p>
            </div>
            <button type="button" className="cs-journey-roadmap-btn" onClick={goToHaarlemCoast}>
              {t('journey.featured_cta', 'Explore Haarlem & Coast')}
            </button>
          </div>

          <span className="cs-journey-next-label">{t('journey.next_label', 'Next')}</span>

          <ul className="cs-journey-compact-list">
            {EXPANSION_AREA_KEYS.map(([key, fallback]) => (
              <li key={key}>
                <button type="button" className="cs-journey-compact-item" onClick={goToRoadmap}>
                  {t(key, fallback)}
                </button>
              </li>
            ))}
            <li>
              <span className="cs-journey-compact-item cs-journey-compact-item--muted">
                {t('journey.more_label', 'More Areas to follow')}
              </span>
            </li>
          </ul>
        </div>
      </section>

      <section className="cs-stand-for" id="cs-stand-for">
        <div className="cs-stand-for-inner">
          <span className="cs-section-eyebrow">{t('stand_for.badge', 'What LOCALS CHOICE Stands For')}</span>
          <h2 className="cs-stand-for-title">{t('stand_for.title', 'More for you. More stays with the business.')}</h2>

          <p className="cs-stand-for-copy">{t('stand_for.p1', 'No extra LC costs after buying your Pass. No commission for the business. Just current Benefits at places loved by locals.')}</p>
          <p className="cs-stand-for-copy">{t('stand_for.p2', 'Businesses activate Benefits only when they genuinely add value. That means money that would otherwise disappear into platform fees can stay available for better service, stronger Benefits and healthy margins.')}</p>
          <p className="cs-stand-for-copy">
            {t('stand_for.p4_prefix', 'That is why an LC member is not a cost, but a ')}
            <strong>{t('stand_for.p4_highlight', 'welcome customer')}</strong>
            {t('stand_for.p4_suffix', '.')}
          </p>

          <p className="cs-stand-for-statement">{t('stand_for.value_for_you', 'More value for you.')}</p>
          <p className="cs-stand-for-statement">{t('stand_for.value_for_business', 'More retained revenue and control for the business.')}</p>

          <button type="button" className="cs-business-cta" onClick={goToTenPrinciples}>
            {t('stand_for.cta', 'Discover the 10 Principles of LOCALS CHOICE')}
          </button>
        </div>
      </section>

      <footer className="cs-footer">
        <div className="cs-footer-inner">
          <div className="cs-footer-brand">LOCALS CHOICE</div>
          <p className="cs-footer-tagline">
            {t('footer.tagline', 'More for you. More stays with the business.')}
          </p>
          <nav className="cs-footer-nav">
            <button type="button" onClick={() => scrollToId('cs-business')}>
              {t('footer.nav_business', 'For Businesses')}
            </button>
            <PlaceTipModal
              triggerClassName="cs-footer-nav-link"
              triggerLabel={t('footer.nav_recommend', 'Recommend a Local Favourite')}
            />
            <button type="button" onClick={goToHaarlemCoast}>
              {t('footer.nav_haarlem_coast', 'Haarlem & Coast')}
            </button>
            <button type="button" onClick={goToTenPrinciples}>
              {t('footer.nav_commandments', 'The 10 Principles')}
            </button>
            <button type="button" onClick={openContactModal}>
              {t('footer.nav_contact', 'Contact')}
            </button>
            <button type="button" onClick={() => onNavigate && onNavigate('privacy')}>
              {t('footer.nav_privacy', 'Privacy')}
            </button>
            <button type="button" onClick={() => onNavigate && onNavigate('terms')}>
              {t('footer.nav_terms', 'Terms')}
            </button>
            <a href="https://instagram.com" target="_blank" rel="noreferrer">
              {t('footer.nav_instagram', 'Instagram')}
            </a>
          </nav>
          <p className="cs-footer-copyright">{t('footer.copyright', '© LOCALS CHOICE')}</p>
        </div>
      </footer>
    </main>
  );
};

export default ComingSoon;
