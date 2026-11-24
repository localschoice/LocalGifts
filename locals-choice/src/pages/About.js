import React from 'react';
import { useLocale } from '../context/LocaleContext';
import '../styles/WhyLocalsChoice.css';
import '../styles/Home.css';
import { useCmsPage } from '../hooks/useCms';
import { Check, X, User, Tag, ShieldCheck, Target } from 'lucide-react';

const About = ({ onNavigate }) => {
  const t = useCmsPage('about');
  const { locale } = useLocale();

  const mobilePoints = [
    { Icon: User,        title: t('mobile.point_1_title', 'Carefully selected'),          desc: t('mobile.point_1_desc', 'Not every business — only the right ones.') },
    { Icon: Tag,         title: t('mobile.point_2_title', 'Real local Benefits'),          desc: t('mobile.point_2_desc', 'Extra value for trying, choosing and returning.') },
    { Icon: ShieldCheck, title: t('mobile.point_3_title', 'Built with entrepreneurs'),      desc: t('mobile.point_3_desc', 'No forced discounts. No commission cuts.') },
    { Icon: Target,      title: t('mobile.point_4_title', 'Local value stays local'),      desc: t('mobile.point_4_desc', 'Support quality nearby, area by area.') },
  ];

  return (
    <main className="wlc-page">

      <button className="wlc-mob-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      {/* ══ Mobile-only redesign — replaces the desktop sections below at ≤480px ══ */}
      <section className="wlc-mob-page">
        <h1 className="wlc-mob-title">
          {(locale === 'nl' ? 'Niet goedkoper lokaal.\nLoyaal aan lokaal.' : 'Not cheaper local.\nLoyal to local.')
            .split('\n').map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>)}
        </h1>
        <p className="wlc-mob-intro">
          {t(
            'mobile.intro',
            'LOCALS CHOICE makes it easier to discover local businesses worth trying, remembering and returning to.',
          )}
        </p>

        {/* Quick overview */}
        <div className="wlc-mob-point-list">
          {mobilePoints.map(({ Icon, title, desc }, i) => (
            <div className="wlc-mob-point-row" key={i}>
              <span className="wlc-mob-point-icon"><Icon size={18} strokeWidth={2} /></span>
              <div className="wlc-mob-point-text">
                <p className="wlc-mob-point-title">{title}</p>
                <p className="wlc-mob-point-desc">{desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Hero detail */}
        <div className="wlc-mob-card">
          <h2 className="wlc-mob-card-title">{t('hero.title', 'Choose what locals choose.')}</h2>
          <p className="wlc-mob-card-copy">
            {t('hero.intro', 'LOCALS CHOICE makes it easier to discover local businesses worth trying, remembering and returning to.')}
          </p>
          <ul className="wlc-mob-check-list">
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_1', 'Carefully selected. Recognisably local.')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_2', 'Created for people who want to make better choices and entrepreneurs who deliver real quality.')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_3', 'Whether you live nearby, have just moved, are visiting for work or are discovering an area for the first time, you can quickly find the places genuinely worth choosing.')}</li>
          </ul>
          <div className="wlc-mob-cta-row">
            <button className="wlc-mob-btn-primary" onClick={() => onNavigate('locations')}>
              {t('hero.cta_1', 'Explore Haarlem & Coast')}
            </button>
            <button className="wlc-mob-btn-ghost" onClick={() => onNavigate('for-business')}>
              {t('hero.cta_2', 'For businesses')}
            </button>
          </div>
        </div>

        {/* Why LOCALS CHOICE exists */}
        <div className="wlc-mob-card">
          <h2 className="wlc-mob-card-title">{t('why.title', 'Local value should stay local.')}</h2>
          <p className="wlc-mob-card-copy">
            {t('why.copy_1', 'Making a good local choice should be simple.\n\nInstead, paid visibility, endless review lists and major platforms increasingly determine what people see first. Strong local businesses can remain unnoticed while the best choices disappear among hundreds of options.')}
          </p>
          <p className="wlc-mob-card-copy" style={{ marginTop: 10 }}>
            {t('why.copy_2', 'LOCALS CHOICE began with one simple belief: local quality deserves to be found.\n\nWe visit businesses, speak with entrepreneurs and look at what genuinely makes a location stand out: quality, hospitality, character, consistency and local significance. Not every business is listed automatically — a place on the platform cannot simply be bought.')}
          </p>
          <div className="wlc-mob-tagline-row">
            <span>{t('why.tagline_1', 'Selected to be discovered.')}</span>
            <span>{t('why.tagline_2', 'Good enough to return to.')}</span>
          </div>
        </div>

        {/* For everyone */}
        <div className="wlc-mob-card">
          <span className="wlc-mob-tag">{t('members.title', 'For everyone')}</span>
          <h2 className="wlc-mob-card-title" style={{ marginTop: 8 }}>
            {t('members.subtitle', 'For locals and everyone who wants to discover an area.')}
          </h2>
          <ul className="wlc-mob-x-list">
            <li><Check size={12} strokeWidth={3} color="#F4B41A" />{t('members.no_1', 'As a local — discover new favourites you did not know before.')}</li>
            <li><Check size={12} strokeWidth={3} color="#F4B41A" />{t('members.no_2', 'As a newcomer — get to know your surroundings quickly.')}</li>
            <li><Check size={12} strokeWidth={3} color="#F4B41A" />{t('members.no_3', 'As a visitor — find real character beyond tourist rankings.')}</li>
          </ul>
          <p className="wlc-mob-card-copy" style={{ marginTop: 12 }}>
            {t('members.copy_1', 'Even as a local, you will not know every great business around you. Get to know your surroundings, find reliable local places and give an area its character — without relying on tourist rankings or hundreds of individual reviews.')}
          </p>
          <p className="wlc-mob-card-copy" style={{ marginTop: 10 }}>
            {t('members.copy_2', 'A visitor can become a new customer. A new customer can return. A returning customer can become a true local.')}
          </p>
          <button className="wlc-mob-btn-primary wlc-mob-card-cta" onClick={() => onNavigate('member-benefits')}>
            {t('members.cta', "View today's Benefits")}
          </button>
        </div>

        {/* For businesses */}
        <div className="wlc-mob-card">
          <span className="wlc-mob-tag">{t('business.title', 'For businesses')}</span>
          <h2 className="wlc-mob-card-title" style={{ marginTop: 8 }}>
            {t('business.subtitle', 'Built with local entrepreneurs.')}
          </h2>
          <p className="wlc-mob-card-copy">
            {t('business.copy_1', 'LOCALS CHOICE was not created for entrepreneurs from behind a desk. The platform has been developed and continues to evolve with their experiences, challenges and ideas as an important foundation.')}
          </p>
          <ul className="wlc-mob-x-list" style={{ marginTop: 12 }}>
            <li><X size={12} strokeWidth={3} color="#F4B41A" />{t('business.no_1', 'Not a platform that forces constant discounts.')}</li>
            <li><X size={12} strokeWidth={3} color="#F4B41A" />{t('business.no_2', 'Not a model that takes a share of every transaction.')}</li>
            <li><X size={12} strokeWidth={3} color="#F4B41A" />{t('business.no_3', 'No paid ranking as the basis for visibility.')}</li>
            <li><X size={12} strokeWidth={3} color="#F4B41A" />{t('business.no_4', 'Not another channel that mainly creates extra work.')}</li>
          </ul>
          <p className="wlc-mob-card-copy" style={{ marginTop: 12 }}>
            {t('business.copy_2', 'LOCALS CHOICE helps entrepreneurs become more visible to the right customers among locals, newcomers and visitors, with more opportunities to recognise and reward loyal customers and encourage return visits.')}
          </p>
          <p className="wlc-mob-card-copy" style={{ marginTop: 10 }}>
            {t('business.copy_3', 'You retain control over your own offering and customer relationships. A platform for local value must also deliver value to the entrepreneurs who make it possible.')}
          </p>
          <button className="wlc-mob-btn-primary wlc-mob-card-cta" onClick={() => onNavigate('for-business')}>
            {t('business.cta', 'Join as a business')}
          </button>
        </div>

        {/* Less searching. Better local choices. */}
        <div className="wlc-mob-card">
          <h2 className="wlc-mob-card-title">{t('different.title', 'Less searching. Better local choices.')}</h2>
          <div className="wlc-mob-diff-list">
            <div className="wlc-mob-diff-row">
              <span className="wlc-mob-diff-icon"><Check size={14} strokeWidth={3} /></span>
              <div>
                <p className="wlc-mob-point-title">{t('different.card_1_title', 'Discover with confidence')}</p>
                <p className="wlc-mob-point-desc">{t('different.card_1_copy', 'Find carefully selected restaurants, shops, experiences and service providers without comparing hundreds of reviews first.')}</p>
              </div>
            </div>
            <div className="wlc-mob-diff-row">
              <span className="wlc-mob-diff-icon"><Check size={14} strokeWidth={3} /></span>
              <div>
                <p className="wlc-mob-point-title">{t('different.card_2_title', 'Get more from choosing local')}</p>
                <p className="wlc-mob-point-desc">{t('different.card_2_copy', 'Members receive access to relevant Benefits at participating businesses — extra appreciation for trying, choosing and returning.')}</p>
              </div>
            </div>
            <div className="wlc-mob-diff-row">
              <span className="wlc-mob-diff-icon"><Check size={14} strokeWidth={3} /></span>
              <div>
                <p className="wlc-mob-point-title">{t('different.card_3_title', 'Build your own local network')}</p>
                <p className="wlc-mob-point-desc">{t('different.card_3_copy', 'Discover new favourites, save the businesses that suit you and see which places you continue to choose.')}</p>
              </div>
            </div>
            <div className="wlc-mob-diff-row">
              <span className="wlc-mob-diff-icon"><Check size={14} strokeWidth={3} /></span>
              <div>
                <p className="wlc-mob-point-title">{t('different.card_4_title', 'Support quality nearby')}</p>
                <p className="wlc-mob-point-desc">{t('different.card_4_copy', 'Every conscious local choice helps strengthen entrepreneurs, shopping streets and places with a character of their own.')}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Final CTA */}
        <div className="wlc-mob-final-cta">
          <h2 className="wlc-mob-final-cta-title">{t('final.title', 'Discover an area as locals know it.')}</h2>
          <p className="wlc-mob-final-cta-copy">
            {t('final.copy', 'Find new favourites. Choose with confidence, even when you are somewhere new. Return to businesses that deliver quality. Help keep local value local.')}
          </p>
          <button className="wlc-mob-btn-primary" onClick={() => onNavigate('locations')}>
            {t('final.cta_1', 'Explore the selection')}
          </button>
          <button className="wlc-mob-btn-ghost" onClick={() => onNavigate('for-business')}>
            {t('final.cta_2', 'See if your business fits')}
          </button>
        </div>
      </section>

      {/* ── HERO ── */}
      <section className="wlc-hero">
        <div className="wlc-hero-inner">
          <span className="wlc-badge">
            <span className="wlc-badge-mark">
              <img src="/logo-without-text-white-stripe.png" alt="LC" />
            </span>
            {t('badge', 'About')}
          </span>
          <h1 className="wlc-hero-title">
            {t('hero.title', 'Choose what locals choose.')}
          </h1>
          <p className="wlc-hero-intro">
            {t(
              'hero.intro',
              'LOCALS CHOICE makes it easier to discover local businesses worth trying, remembering and returning to.',
            )}
          </p>
          <div className="wlc-hero-lines">
            <p>{t('hero.line_1', 'Carefully selected. Recognisably local.')}</p>
            <p>{t('hero.line_2', 'Created for people who want to make better choices and entrepreneurs who deliver real quality.')}</p>
            <p>{t('hero.line_3', 'Whether you live nearby, have just moved, are visiting for work or are discovering an area for the first time, you can quickly find the places genuinely worth choosing.')}</p>
          </div>
          <div className="wlc-hero-ctas">
            <button className="wlc-btn-primary" onClick={() => onNavigate("locations")}>
              {t('hero.cta_1', 'Explore Haarlem & Coast')}
            </button>
            <button className="wlc-btn-ghost" onClick={() => onNavigate("for-business")}>
              {t('hero.cta_2', 'For businesses')}
            </button>
          </div>
        </div>
      </section>

      {/* ── WHY LOCALS CHOICE EXISTS ── */}
      <section className="wlc-text-section">
        <div className="wlc-text-inner">
          <h2 className="wlc-section-title">
            {t('why.title', 'Local value should stay local.')}
          </h2>
          <p className="wlc-section-copy">
            {t(
              'why.copy_1',
              'Making a good local choice should be simple.\n\nInstead, paid visibility, endless review lists and major platforms increasingly determine what people see first. Strong local businesses can remain unnoticed while the best choices disappear among hundreds of options.',
            )}
          </p>
          <p className="wlc-section-copy" style={{ marginTop: 16 }}>
            {t(
              'why.copy_2',
              'LOCALS CHOICE began with one simple belief: local quality deserves to be found.\n\nWe visit businesses, speak with entrepreneurs and look at what genuinely makes a location stand out: quality, hospitality, character, consistency and local significance. Not every business is listed automatically — a place on the platform cannot simply be bought.',
            )}
          </p>
          <div className="wlc-tagline-row">
            <span>{t('why.tagline_1', 'Selected to be discovered.')}</span>
            <span>{t('why.tagline_2', 'Good enough to return to.')}</span>
          </div>
        </div>
      </section>

      {/* ── FOR EVERYONE ── */}
      <section className="wlc-text-section wlc-text-section--alt">
        <div className="wlc-text-inner">
          <span className="wlc-badge wlc-badge--sm">
            <span className="wlc-badge-mark">
              <img src="/logo-without-text-white-stripe.png" alt="LC" />
            </span>
            {t('members.title', 'For everyone')}
          </span>
          <h2 className="wlc-section-title">
            {t('members.subtitle', 'For locals and everyone who wants to discover an area.')}
          </h2>
          <ul className="wlc-no-list">
            <li><Check size={12} strokeWidth={3} color="#B8924E" style={{ marginRight: 6, verticalAlign: -1 }} />{t('members.no_1', 'As a local — discover new favourites you did not know before.')}</li>
            <li><Check size={12} strokeWidth={3} color="#B8924E" style={{ marginRight: 6, verticalAlign: -1 }} />{t('members.no_2', 'As a newcomer — get to know your surroundings quickly.')}</li>
            <li><Check size={12} strokeWidth={3} color="#B8924E" style={{ marginRight: 6, verticalAlign: -1 }} />{t('members.no_3', 'As a visitor — find real character beyond tourist rankings.')}</li>
          </ul>
          <p className="wlc-section-copy" style={{ marginTop: 20 }}>
            {t(
              'members.copy_1',
              'Even as a local, you will not know every great business around you. Get to know your surroundings, find reliable local places and give an area its character — without relying on tourist rankings or hundreds of individual reviews.',
            )}
          </p>
          <p className="wlc-section-copy" style={{ marginTop: 16 }}>
            {t(
              'members.copy_2',
              'A visitor can become a new customer. A new customer can return. A returning customer can become a true local.',
            )}
          </p>
          <div className="wlc-hero-ctas" style={{ marginTop: 24 }}>
            <button className="wlc-btn-primary" onClick={() => onNavigate("member-benefits")}>
              {t('members.cta', "View today's Benefits")}
            </button>
          </div>
        </div>
      </section>

      {/* ── FOR BUSINESSES ── */}
      <section className="wlc-text-section wlc-text-section--dark">
        <div className="wlc-text-inner">
          <span className="wlc-badge wlc-badge--sm wlc-badge--dark">
            <span className="wlc-badge-mark">
              <img src="/logo-without-text-white-stripe.png" alt="LC" />
            </span>
            {t('business.title', 'For businesses')}
          </span>
          <h2 className="wlc-section-title wlc-section-title--dark">
            {t('business.subtitle', 'Built with local entrepreneurs.')}
          </h2>
          <p className="wlc-section-copy wlc-section-copy--dark">
            {t(
              'business.copy_1',
              'LOCALS CHOICE is built for businesses that want to stay locally strong without giving away more and more margin.',
            )}
          </p>
          <ul className="wlc-no-list" style={{ marginTop: 16 }}>
            <li style={{ color: '#fff' }}><X size={12} strokeWidth={3} color="#C9A96A" style={{ marginRight: 6, verticalAlign: -1 }} />{t('business.no_1', 'Not a platform that forces constant discounts.')}</li>
            <li style={{ color: '#fff' }}><X size={12} strokeWidth={3} color="#C9A96A" style={{ marginRight: 6, verticalAlign: -1 }} />{t('business.no_2', 'Not a model that takes a share of every transaction.')}</li>
            <li style={{ color: '#fff' }}><X size={12} strokeWidth={3} color="#C9A96A" style={{ marginRight: 6, verticalAlign: -1 }} />{t('business.no_3', 'No paid ranking as the basis for visibility.')}</li>
            <li style={{ color: '#fff' }}><X size={12} strokeWidth={3} color="#C9A96A" style={{ marginRight: 6, verticalAlign: -1 }} />{t('business.no_4', 'Not another channel that mainly creates extra work.')}</li>
          </ul>
          <p className="wlc-section-copy wlc-section-copy--dark" style={{ marginTop: 20 }}>
            {t('business.copy_2', 'LOCALS CHOICE helps entrepreneurs become more visible to the right customers among locals, newcomers and visitors, with more opportunities to recognise and reward loyal customers and encourage return visits.')}
          </p>
          <p className="wlc-section-copy wlc-section-copy--dark" style={{ marginTop: 16 }}>
            {t(
              'business.copy_3',
              'As a business, you offer Benefits that fit your place. Not to discount yourself into the ground, but to attract new customers, encourage repeat visits and strengthen your direct channels.',
            )}
          </p>
          <div className="wlc-hero-ctas" style={{ marginTop: 24 }}>
            <button className="wlc-btn-primary" onClick={() => onNavigate("for-business")}>
              {t('business.cta', 'Join as a business')}
            </button>
          </div>
        </div>
      </section>

      {/* ── LESS SEARCHING. BETTER LOCAL CHOICES. ── */}
      <section className="wlc-cards-section">
        <div className="wlc-cards-header">
          <h2 className="wlc-section-title">
            {t('different.title', 'Less searching. Better local choices.')}
          </h2>
        </div>
        <div className="wlc-solution-grid wlc-solution-grid--4">
          <div className="wlc-solution-card">
            <div className="wlc-solution-icon"><Check size={16} strokeWidth={3} color="#171210" /></div>
            <p className="wlc-solution-title">{t('different.card_1_title', 'Discover with confidence')}</p>
            <p className="wlc-solution-copy">{t('different.card_1_copy', 'Find carefully selected restaurants, shops, experiences and service providers without comparing hundreds of reviews first.')}</p>
          </div>
          <div className="wlc-solution-card">
            <div className="wlc-solution-icon"><Check size={16} strokeWidth={3} color="#171210" /></div>
            <p className="wlc-solution-title">{t('different.card_2_title', 'Get more from choosing local')}</p>
            <p className="wlc-solution-copy">{t('different.card_2_copy', 'Members receive access to relevant Benefits at participating businesses — extra appreciation for trying, choosing and returning.')}</p>
          </div>
          <div className="wlc-solution-card">
            <div className="wlc-solution-icon"><Check size={16} strokeWidth={3} color="#171210" /></div>
            <p className="wlc-solution-title">{t('different.card_3_title', 'Build your own local network')}</p>
            <p className="wlc-solution-copy">{t('different.card_3_copy', 'Discover new favourites, save the businesses that suit you and see which places you continue to choose.')}</p>
          </div>
          <div className="wlc-solution-card">
            <div className="wlc-solution-icon"><Check size={16} strokeWidth={3} color="#171210" /></div>
            <p className="wlc-solution-title">{t('different.card_4_title', 'Support quality nearby')}</p>
            <p className="wlc-solution-copy">{t('different.card_4_copy', 'Every conscious local choice helps strengthen entrepreneurs, shopping streets and places with a character of their own.')}</p>
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="wlc-final-cta-section">
        <div className="wlc-final-cta-inner">
          <h2 className="wlc-final-cta-title">
            {t('final.title', 'Discover an area as locals know it.')}
          </h2>
          <p className="wlc-final-cta-copy">
            {t('final.copy', 'Find new favourites. Choose with confidence, even when you are somewhere new. Return to businesses that deliver quality. Help keep local value local.')}
          </p>
          <div className="wlc-final-cta-ctas">
            <button className="wlc-btn-primary" onClick={() => onNavigate("locations")}>
              {t('final.cta_1', 'Explore the selection')}
            </button>
            <button className="wlc-btn-ghost" onClick={() => onNavigate("for-business")}>
              {t('final.cta_2', 'See if your business fits')}
            </button>
          </div>
        </div>
      </section>

      {/* ── BRAND LINE ── */}
      <section className="wlc-brand-section">
        <div className="wlc-brand-inner">
          <p className="wlc-brand-line">
            {locale === 'nl' ? 'Niet goedkoper lokaal. Loyaal aan lokaal.' : 'Not cheaper local. Loyal to local.'}
          </p>
        </div>
      </section>

    </main>
  );
};

export default About;
