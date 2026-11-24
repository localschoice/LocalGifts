import React, { useEffect, useRef, useState } from 'react';
import { Coins, SlidersHorizontal, BadgeCheck, ShoppingBag, Users, Calendar, Percent, Tag, UtensilsCrossed, BarChart3, MoreHorizontal, Clock, User, Repeat, ShoppingCart, RotateCw, Star, Crown, ChevronRight, CheckCircle2, PiggyBank, ShieldCheck, MapPin, Sparkles } from 'lucide-react';
import '../styles/ForPartners.css';
import { useCmsPage } from '../hooks/useCms';
import { useContactModal } from '../context/ContactModalContext';

// Rebuild in progress: LOCALS CHOICE Business Page (mobile-first).
// Sections are added one at a time per design handoff.
const ForPartners = ({ onNavigate }) => {
  const t = useCmsPage('business_page');
  const { open: openContactModal } = useContactModal();
  const heroRef = useRef(null);
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setPastHero(!entry.isIntersecting),
      { rootMargin: '-64px 0px 0px 0px' }
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, []);

  const heroBadges = [
    { icon: Coins, label: t('hero.badge_1', 'No commission') },
    { icon: SlidersHorizontal, label: t('hero.badge_2', 'Full control') },
    { icon: BadgeCheck, label: t('hero.badge_3', 'Consciously selected') },
  ];

  const featureCards = [
    { icon: Tag, title: t('features.item1_title', 'Benefits'), desc: t('features.item1_desc', 'Create and manage your offers') },
    { icon: ShoppingBag, title: t('features.item2_title', 'Orders'), desc: t('features.item2_desc', 'Receive and manage orders') },
    { icon: Users, title: t('features.item3_title', 'Customers'), desc: t('features.item3_desc', 'View relationships and build loyalty') },
    { icon: UtensilsCrossed, title: t('features.item4_title', 'Menu & availability'), desc: t('features.item4_desc', 'Manage menu, opening hours and capacity') },
    { icon: BarChart3, title: t('features.item5_title', 'Results'), desc: t('features.item5_desc', 'Insight into performance and payouts') },
  ];

  const ladderSteps = [
    { icon: User, label: t('loyalty.step_1', 'New'), state: 'done' },
    { icon: ShoppingCart, label: t('loyalty.step_2', 'Visited'), state: 'done' },
    { icon: RotateCw, label: t('loyalty.step_3', 'Returning'), state: 'done' },
    { icon: Star, label: t('loyalty.step_4', 'Regular'), state: 'active' },
    { icon: Crown, label: t('loyalty.step_5', 'Top Local'), state: 'upcoming' },
  ];

  const orderSteps = [
    t('orders.step_1', 'New'),
    t('orders.step_2', 'Preparing'),
    t('orders.step_3', 'Ready'),
    t('orders.step_4', 'Completed'),
  ];

  const selectionPins = [
    { label: t('selection.pin_1', 'Bloemendaal'), top: '58%', left: '18%' },
    { label: t('selection.pin_2', 'Haarlem'), top: '18%', left: '62%' },
    { label: t('selection.pin_3', 'Zandvoort'), top: '78%', left: '42%' },
    { label: t('selection.pin_4', 'Heemstede'), top: '48%', left: '72%' },
  ];

  return (
    <main className="fp-page">

      {/* ── HERO ── */}
      <section className="fp-hero" ref={heroRef}>
        <span className="fp-hero-eyebrow">{t('hero.eyebrow', 'For strong local businesses')}</span>
        <h1 className="fp-hero-title">
          <span className="fp-hero-title-line">{t('hero.title_line1', 'More of the right customers.')}</span>
          <span className="fp-hero-title-line fp-hero-title-gold">{t('hero.title_line2', 'Without commission.')}</span>
        </h1>
        <p className="fp-hero-subtitle">
          {t('hero.subtitle', 'Receive direct orders, build loyal relationships and stay in full control of your offer and conditions.')}
        </p>
        <button type="button" className="fp-hero-cta" onClick={openContactModal}>
          {t('hero.cta', 'See if your business fits')}
          <span aria-hidden="true">→</span>
        </button>
        <ul className="fp-hero-badges">
          {heroBadges.map(({ icon: Icon, label }, i) => (
            <li key={i}>
              <Icon size={14} strokeWidth={2} />
              {label}
            </li>
          ))}
        </ul>
      </section>

      {/* ── DASHBOARD PROOF CARD ── */}
      <section className="fp-dashboard">
        <div className="fp-dash-card">
          <div className="fp-dash-item">
            <ShoppingBag className="fp-dash-icon" size={20} strokeWidth={1.75} />
            <span className="fp-dash-caption">{t('dashboard.item1_label', 'New order')}</span>
            <span className="fp-dash-value">
              {t('dashboard.item1_value', '€42.50')}
              <span className="fp-dash-dot" aria-hidden="true" />
            </span>
          </div>
          <div className="fp-dash-item">
            <Users className="fp-dash-icon" size={20} strokeWidth={1.75} />
            <span className="fp-dash-value">{t('dashboard.item2_value', '18')}</span>
            <span className="fp-dash-caption">{t('dashboard.item2_label', 'Returning Members')}</span>
          </div>
          <div className="fp-dash-item">
            <Calendar className="fp-dash-icon" size={20} strokeWidth={1.75} />
            <span className="fp-dash-value">{t('dashboard.item3_value', 'Friday')}</span>
            <span className="fp-dash-caption">{t('dashboard.item3_label', 'Next payout')}</span>
          </div>
          <div className="fp-dash-item">
            <Percent className="fp-dash-icon" size={20} strokeWidth={1.75} />
            <span className="fp-dash-value">{t('dashboard.item4_value', '€0')}</span>
            <span className="fp-dash-caption">{t('dashboard.item4_label', 'LC commission')}</span>
          </div>
        </div>
      </section>

      {/* ── MAIN BENEFITS ── */}
      <section className="fp-features">
        <h2 className="fp-features-title">{t('features.title', 'Everything you need. In one place.')}</h2>
        <div className="fp-features-row">
          {featureCards.map(({ icon: Icon, title, desc }, i) => (
            <div className="fp-feature-card" key={i}>
              <Icon className="fp-feature-icon" size={22} strokeWidth={1.75} />
              <p className="fp-feature-card-title">{title}</p>
              <p className="fp-feature-card-desc">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── BENEFIT CONTROL ── */}
      <section className="fp-benefit">
        <div className="fp-benefit-header">
          <h2 className="fp-benefit-title-main">{t('benefit_control.title', 'You decide what works.')}</h2>
          <button type="button" className="fp-benefit-menu-btn" aria-label="More options">
            <MoreHorizontal size={18} />
          </button>
        </div>
        <p className="fp-benefit-subtitle">
          {t('benefit_control.subtitle', 'A Benefit doesn’t have to be a standard discount.')}
        </p>

        <div className="fp-benefit-card">
          <div className="fp-benefit-img-wrap">
            <img
              className="fp-benefit-img"
              src="/images/pexels-ziad-gomaa-1600737-10161951.jpg"
              alt=""
            />
          </div>

          <div className="fp-benefit-details">
            <div className="fp-benefit-info">
              <span className="fp-benefit-active-tag">{t('benefit_control.active_tag', 'ACTIVE BENEFIT')}</span>
              <p className="fp-benefit-example-title">
                {t('benefit_control.example_title', 'Free side from €25 spend')}
              </p>
            </div>

            <div className="fp-benefit-meta">
              <div className="fp-benefit-meta-row">
                <span><Calendar size={14} strokeWidth={1.75} />{t('benefit_control.days', 'Tuesday–Thursday')}</span>
                <span><Clock size={14} strokeWidth={1.75} />{t('benefit_control.hours', '14:00–17:00')}</span>
              </div>
              <div className="fp-benefit-meta-row">
                <span><User size={14} strokeWidth={1.75} />{t('benefit_control.audience', 'New Members only')}</span>
                <span><Repeat size={14} strokeWidth={1.75} />{t('benefit_control.limit', 'Max. 20 uses')}</span>
              </div>
            </div>

            <div className="fp-benefit-actions">
              <button type="button" className="fp-benefit-btn fp-benefit-btn--ghost">
                {t('benefit_control.btn_edit', 'Edit')}
              </button>
              <button type="button" className="fp-benefit-btn fp-benefit-btn--primary">
                {t('benefit_control.btn_pause', 'Pause')}
              </button>
              <span className="fp-benefit-status">
                <span className="fp-benefit-status-dot" aria-hidden="true" />
                {t('benefit_control.status_active', 'Active')}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── CUSTOMER LOYALTY ── */}
      <section className="fp-loyalty">
        <h2 className="fp-loyalty-title">{t('loyalty.title', 'From new visitor to regular local.')}</h2>
        <p className="fp-loyalty-subtitle">
          {t('loyalty.subtitle', 'Every Member builds a permanent status per business.')}
        </p>

        <div className="fp-ladder">
          {ladderSteps.map(({ icon: Icon, label, state }, i) => {
            let lineState = 'done';
            if (i > 0) {
              if (state === 'active') lineState = 'gold';
              else if (ladderSteps[i - 1].state === 'active') lineState = 'upcoming';
              else if (state === 'upcoming') lineState = 'upcoming';
            }
            return (
              <React.Fragment key={i}>
                {i > 0 && <span className={`fp-ladder-line fp-ladder-line--${lineState}`} />}
                <div className={`fp-ladder-step fp-ladder-step--${state}`}>
                  <span className="fp-ladder-icon">
                    <Icon size={state === 'active' ? 18 : 15} strokeWidth={1.75} />
                  </span>
                  <span className="fp-ladder-label">{label}</span>
                </div>
              </React.Fragment>
            );
          })}
        </div>

        <button type="button" className="fp-member-card">
          <span className="fp-member-avatar">{t('loyalty.member_initial', 'S')}</span>
          <span className="fp-member-info">
            <span className="fp-member-top">
              <span className="fp-member-name">{t('loyalty.member_name', 'Sophie')}</span>
              <span className="fp-member-badge">{t('loyalty.member_status', 'Regular')}</span>
            </span>
            <span className="fp-member-meta">
              {t('loyalty.member_meta', '4 visits · Last visit: 6 days ago')}
            </span>
          </span>
          <ChevronRight size={18} className="fp-member-chevron" />
        </button>
      </section>

      {/* ── DIRECT ORDERING ── */}
      <section className="fp-orders">
        <div className="fp-orders-card">
          <div className="fp-orders-header">
            <div className="fp-orders-intro">
              <h2 className="fp-orders-title">{t('orders.title', 'Direct orders. No commission.')}</h2>
              <p className="fp-orders-subtitle">
                {t('orders.subtitle', 'Orders, pickups and reservations organised in one place.')}
              </p>
            </div>
            <img
              className="fp-orders-hero-img"
              src="/images/pexels-ziad-gomaa-1600737-10161951.jpg"
              alt=""
            />
          </div>

          <div className="fp-order-card">
            <div className="fp-order-top">
              <span className="fp-order-icon">
                <ShoppingBag size={18} strokeWidth={1.75} />
              </span>
              <div className="fp-order-main">
                <div className="fp-order-row">
                  <span className="fp-order-id">{t('orders.order_id', 'Order #1048')}</span>
                  <span className="fp-order-price">{t('orders.price', '€42.50')}</span>
                </div>
                <div className="fp-order-row">
                  <span className="fp-order-pickup">{t('orders.pickup', 'Pickup at 18:30')}</span>
                  <span className="fp-order-paid">
                    <CheckCircle2 size={13} strokeWidth={2} />
                    {t('orders.paid_label', 'Paid')}
                  </span>
                </div>
              </div>
            </div>

            <div className="fp-order-bottom-row">
              <span className="fp-order-benefit-tag">{t('orders.benefit_tag', 'Benefit applied')}</span>
              <button type="button" className="fp-order-accept-btn">
                {t('orders.accept_btn', 'Accept')}
              </button>
            </div>

            <div className="fp-order-stepper">
              {orderSteps.map((label, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <span className={`fp-order-step-line${i === 1 ? ' fp-order-step-line--active' : ''}`} />}
                  <div
                    className={`fp-order-step${i === 0 ? ' fp-order-step--active' : ''}${i === 0 ? ' fp-order-step--first' : ''}${i === orderSteps.length - 1 ? ' fp-order-step--last' : ''}`}
                  >
                    <span className="fp-order-step-dot" />
                    <span className="fp-order-step-label">{label}</span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="fp-order-info-list">
            <div className="fp-order-info-item">
              <PiggyBank size={18} strokeWidth={1.75} className="fp-order-info-icon" />
              <span className="fp-order-info-text">{t('orders.info_1', 'No commission on your revenue')}</span>
            </div>
            <div className="fp-order-info-item">
              <ShieldCheck size={18} strokeWidth={1.75} className="fp-order-info-icon" />
              <span className="fp-order-info-text">
                <span className="fp-order-info-title">
                  {t('orders.info_2_title', 'Payout 2x per week: Tuesday and Friday')}
                </span>
                <span className="fp-order-info-desc">
                  {t('orders.info_2_desc', "Payment provider and transaction costs are for your business's account.")}
                </span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── SELECTION ── */}
      <section className="fp-selection">
        <div className="fp-selection-card">
          <div className="fp-selection-copy">
            <h2 className="fp-selection-title">
              {t('selection.title', 'Selected in Haarlem & Coast.')}
            </h2>
            <p className="fp-selection-desc">
              {t('selection.desc', 'We select for quality, character and local added value. No overcrowded lists, just the best businesses close together.')}
            </p>
          </div>
          <div className="fp-selection-map" aria-hidden="true">
            <div className="fp-selection-map-dots" />
            {selectionPins.map((pin, i) => (
              <span className="fp-selection-pin" style={{ top: pin.top, left: pin.left }} key={i}>
                <MapPin size={14} strokeWidth={2} className="fp-selection-pin-icon" />
                <span className="fp-selection-pin-label">{pin.label}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="fp-final">
        <div className="fp-final-card">
          <div className="fp-final-icon">
            <Sparkles size={20} strokeWidth={1.75} />
          </div>
          <h2 className="fp-final-title">{t('final.title', 'Does your business fit LOCALS CHOICE?')}</h2>
          <p className="fp-final-desc">
            {t('final.desc', 'We start with a carefully selected group of strong local businesses in Haarlem & Coast.')}
          </p>
          <button type="button" className="fp-final-btn" onClick={openContactModal}>
            {t('hero.cta', 'See if your business fits')}
            <span aria-hidden="true">→</span>
          </button>
          <div className="fp-final-meta">
            <span>{t('final.meta_1', 'No obligation')}</span>
            <span><Clock size={13} strokeWidth={1.75} />{t('final.meta_2', 'A few minutes')}</span>
            <span><Users size={13} strokeWidth={1.75} />{t('final.meta_3', 'Personal review')}</span>
          </div>
        </div>
      </section>

      {/* ── STICKY CTA BAR ── */}
      <div className={`fp-sticky-cta${pastHero ? ' fp-sticky-cta--visible' : ''}`}>
        <button type="button" className="fp-sticky-cta-btn" onClick={openContactModal}>
          {t('hero.cta', 'See if your business fits')}
          <span aria-hidden="true">→</span>
        </button>
      </div>

    </main>
  );
};

export default ForPartners;
