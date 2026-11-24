import React, { useState } from 'react';
import '../styles/HowItWorks.css';
import { useCmsPage } from '../hooks/useCms';
import { Check, ScanLine, ShoppingBag, CalendarCheck, MapPin, MousePointerClick, Crown, RotateCcw } from 'lucide-react';

const HiwBadge = ({ text }) => (
  <div className="hiw-badge">
    <div className="hiw-badge-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
    <div className="hiw-badge-pill"><span>{text}</span></div>
  </div>
);

const HiwFaqItem = ({ question, answer, open, onToggle }) => (
  <div className={`hiw-faq-item${open ? ' hiw-faq-item--open' : ''}`} onClick={onToggle}>
    <div className="hiw-faq-item-row">
      <p className="hiw-faq-question">{question}</p>
      <div className="hiw-faq-icon">
        <img
          src="/images/HowItWorks/plus.png"
          alt={open ? 'collapse' : 'expand'}
          style={{ transform: open ? 'rotate(45deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease' }}
        />
      </div>
    </div>
    {open && <p className="hiw-faq-answer" dangerouslySetInnerHTML={{ __html: answer }} />}
  </div>
);

const FAQ_DEFAULTS = [
  { q: 'How does the membership pass work?', a: 'Purchase a pass and gain instant access to exclusive rewards at all partner locations. Show your digital QR code at any participating business to unlock member benefits.' },
  { q: 'Can I use my pass multiple times?',  a: 'Yes! Your pass allows unlimited visits to all partner locations throughout its validity period. Use it as many times as you like at any participating business.' },
  { q: 'How do I access my pass?',           a: 'After purchase, your digital QR pass is instantly available in your account. You can access it anytime from your phone — no printing needed.' },
  { q: 'Which businesses participate?',      a: 'We partner with a curated selection of top-rated local restaurants, cafés, bars, and wellness venues. Check the Locations section for the full list.' },
  { q: 'What happens when my pass expires?', a: 'Once expired, you can easily renew or upgrade to a new pass. Your history and favourite locations are saved for a seamless experience.' },
];

const HowItWorks = ({ onNavigate }) => {
  const [openFaq, setOpenFaq] = useState(null);
  const t    = useCmsPage('how_it_works');
  const tFaq = useCmsPage('faq');

  const faqs = Array.from({ length: 5 }, (_, i) => ({
    question: tFaq(`item_${i + 1}.question`, FAQ_DEFAULTS[i]?.q ?? ''),
    answer:   tFaq(`item_${i + 1}.answer`,   FAQ_DEFAULTS[i]?.a ?? ''),
  })).filter(f => f.question);

  const mobileTimeline = [
    { Icon: MapPin,            title: t('mobile.step_1_title', 'Discover'),        desc: t('mobile.step_1_desc', 'Find selected local places and exclusive Choices.') },
    { Icon: MousePointerClick, title: t('mobile.step_2_title', 'Choose'),          desc: t('mobile.step_2_desc', 'Pick a Choice that you want to use.') },
    { Icon: ScanLine,          title: t('mobile.step_3_title', 'Use on location'), desc: t('mobile.step_3_desc', 'Scan the QR code at the venue to activate your Choice.') },
    { Icon: Crown,             title: t('mobile.step_4_title', 'Enjoy'),           desc: t('mobile.step_4_desc', 'The business confirms and you enjoy your benefit.') },
    { Icon: RotateCcw,         title: t('mobile.step_5_title', 'Come back'),       desc: t('mobile.step_5_desc', 'Return, collect visits and unlock even more benefits.') },
  ];

  return (
    <main className="hiw-page">

      <button className="hiw-mob-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      {/* ══ Mobile-only redesign — quick timeline + full detail, replaces the
          desktop sections below at ≤480px ══ */}
      <section className="hiw-mob-page">
        <h1 className="hiw-mob-title">{t('mobile.title', 'How it works')}</h1>

        <ol className="hiw-mob-timeline-list">
          {mobileTimeline.map(({ Icon, title, desc }, i) => (
            <li className="hiw-mob-timeline-item" key={i}>
              <span className="hiw-mob-timeline-icon"><Icon size={20} strokeWidth={2} /></span>
              <div className="hiw-mob-timeline-text">
                <p className="hiw-mob-timeline-step-title">{title}</p>
                <p className="hiw-mob-timeline-step-desc">{desc}</p>
              </div>
            </li>
          ))}
        </ol>

        {/* Hero detail */}
        <div className="hiw-mob-card">
          <h2 className="hiw-mob-card-title">{t('hero.title', 'How LOCALS CHOICE works')}</h2>
          <p className="hiw-mob-card-copy">
            {t('hero.subtitle', 'Discover selected local places, choose a Benefit and use your pass when the Benefit is valid.')}
          </p>
          <ul className="hiw-mob-check-list">
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_1', 'First choose your Area and City.')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_2', 'Then discover Locations with real Benefits.')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_3', 'Your pass is ready after purchase.')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('hero.line_4', 'Your validity period starts with your first valid QR scan at a selected Location.')}</li>
          </ul>
          <div className="hiw-mob-cta-row">
            <button className="hiw-mob-btn-primary" onClick={() => onNavigate('member-benefits')}>
              {t('hero.cta_1', 'Discover Benefits')}
            </button>
            <button className="hiw-mob-btn-ghost" onClick={() => onNavigate('passes')}>
              {t('hero.cta_2', 'View Membership Pass')}
            </button>
          </div>
        </div>

        {/* 1. Discover */}
        <div className="hiw-mob-card">
          <div className="hiw-mob-card-head">
            <span className="hiw-mob-card-num">1</span>
            <h2 className="hiw-mob-card-title">{t('discover.title', 'Find selected Locations and Benefits')}</h2>
          </div>
          <p className="hiw-mob-card-copy">
            {t('discover.copy', 'In Discover, you see local places within your Area and City. Each Location is selected for character, quality and local appreciation. Each Benefit clearly shows:')}
          </p>
          <ul className="hiw-mob-check-list">
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('discover.point_1', 'What you get')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('discover.point_2', 'When it is valid')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('discover.point_3', 'Which condition applies')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('discover.point_4', 'Which action to follow')}</li>
          </ul>

          <p className="hiw-mob-subgroup-label">{t('discover.types_label', 'Benefit types')}</p>
          <div className="hiw-mob-type-list">
            <div className="hiw-mob-type-card">
              <span className="hiw-mob-type-tag">{t('discover.type_1_label', 'INSTANT')}</span>
              <p>{t('discover.type_1_body', 'Direct value during your visit.')}</p>
            </div>
            <div className="hiw-mob-type-card">
              <span className="hiw-mob-type-tag">{t('discover.type_2_label', 'LOYALTY')}</span>
              <p>{t('discover.type_2_body', 'Value for coming back, ordering direct, following, reviewing or supporting local.')}</p>
            </div>
            <div className="hiw-mob-type-card">
              <span className="hiw-mob-type-tag">{t('discover.type_3_label', 'UNLOCK')}</span>
              <p>{t('discover.type_3_body', 'Unlock after a visit, spend or action.')}</p>
            </div>
          </div>

          <button className="hiw-mob-btn-primary hiw-mob-card-cta" onClick={() => onNavigate('member-benefits')}>
            {t('discover.cta', "View today's Benefits")}
          </button>
        </div>

        {/* 2. Choose your pass */}
        <div className="hiw-mob-card">
          <div className="hiw-mob-card-head">
            <span className="hiw-mob-card-num">2</span>
            <h2 className="hiw-mob-card-title">{t('pass.title', 'Choose the pass that fits you')}</h2>
          </div>
          <p className="hiw-mob-card-copy">{t('pass.intro', 'You need a Membership Pass for member Benefits.')}</p>

          <div className="hiw-mob-duration-list">
            <div className="hiw-mob-duration-card">
              <p className="hiw-mob-duration-label">{t('pass.duration_1_label', '3 days')}</p>
              <p className="hiw-mob-duration-body">{t('pass.duration_1_body', 'A simple way to try it.')}</p>
            </div>
            <div className="hiw-mob-duration-card">
              <p className="hiw-mob-duration-label">{t('pass.duration_2_label', '3 weeks')}</p>
              <p className="hiw-mob-duration-body">{t('pass.duration_2_body', 'More time to discover multiple places.')}</p>
            </div>
            <div className="hiw-mob-duration-card">
              <p className="hiw-mob-duration-label">{t('pass.duration_3_label', '3 months')}</p>
              <p className="hiw-mob-duration-body">{t('pass.duration_3_body', 'Best value.')}</p>
            </div>
          </div>

          <p className="hiw-mob-card-copy" style={{ marginTop: 16 }}>
            {t('pass.copy', 'After purchase, your pass is ready in your account. You do not lose days before you use it. Your validity period starts with your first valid QR scan at a selected Location.')}
          </p>

          <p className="hiw-mob-subgroup-label">{t('pass.valid_title', 'A valid QR scan means:')}</p>
          <ul className="hiw-mob-check-list">
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('pass.valid_1', 'The QR belongs to the correct Location')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('pass.valid_2', 'The selected Benefit is active')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('pass.valid_3', 'The Benefit is valid at that moment')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('pass.valid_4', 'Your pass is ready to use')}</li>
            <li><Check size={13} strokeWidth={3} color="#F4B41A" />{t('pass.valid_5', 'The scan is successfully sent as a request')}</li>
          </ul>

          <button className="hiw-mob-btn-primary hiw-mob-card-cta" onClick={() => onNavigate('passes')}>
            {t('pass.cta', 'Choose your pass')}
          </button>
        </div>

        {/* 3. Use your Benefit */}
        <div className="hiw-mob-card">
          <div className="hiw-mob-card-head">
            <span className="hiw-mob-card-num">3</span>
            <h2 className="hiw-mob-card-title">{t('use.title', 'Open the Benefit and follow the action on the card')}</h2>
          </div>

          <div className="hiw-mob-action-list">
            <div className="hiw-mob-action-row">
              <span className="hiw-mob-action-icon"><ScanLine size={18} strokeWidth={2} /></span>
              <div className="hiw-mob-action-text">
                <p className="hiw-mob-action-title">{t('use.scan_title', 'Scan QR')} <span>· {t('use.scan_sub', 'Use it at the Location.')}</span></p>
                <p className="hiw-mob-action-body">{t('use.scan_body', 'Open the Benefit, scan the QR code at the Location and send your request. The request first becomes Pending. The business confirms or rejects the request. Only after confirmation does the Benefit count as used.')}</p>
              </div>
            </div>
            <div className="hiw-mob-action-row">
              <span className="hiw-mob-action-icon"><ShoppingBag size={18} strokeWidth={2} /></span>
              <div className="hiw-mob-action-text">
                <p className="hiw-mob-action-title">{t('use.order_title', 'Order Direct')} <span>· {t('use.order_sub', "Go to the business's direct order channel.")}</span></p>
                <p className="hiw-mob-action-body">{t('use.order_body', 'Order Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.')}</p>
              </div>
            </div>
            <div className="hiw-mob-action-row">
              <span className="hiw-mob-action-icon"><CalendarCheck size={18} strokeWidth={2} /></span>
              <div className="hiw-mob-action-text">
                <p className="hiw-mob-action-title">{t('use.book_title', 'Book Direct')} <span>· {t('use.book_sub', "Go to the business's direct booking channel.")}</span></p>
                <p className="hiw-mob-action-body">{t('use.book_body', 'Book Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.')}</p>
              </div>
            </div>
          </div>

          <p className="hiw-mob-warning-note">
            <strong>{t('use.warning_q', 'Click outside the valid time?')}</strong> {t('use.warning_a', 'We show a warning first.')}
          </p>

          <button className="hiw-mob-btn-primary hiw-mob-card-cta" onClick={() => onNavigate('member-benefits')}>
            {t('use.cta', 'Use Benefits')}
          </button>
        </div>

        {/* Final CTA */}
        <div className="hiw-mob-final-cta">
          <h2 className="hiw-mob-final-cta-title">{t('final.title', 'Ready to choose better local?')}</h2>
          <p className="hiw-mob-final-cta-copy">{t('final.copy', 'Discover Benefits at selected Locations in Haarlem & Coast.')}</p>
          <button className="hiw-mob-btn-primary" onClick={() => onNavigate('member-benefits')}>
            {t('final.cta_1', 'Discover Benefits')}
          </button>
          <button className="hiw-mob-btn-ghost" onClick={() => onNavigate('passes')}>
            {t('final.cta_2', 'Choose your Membership Pass')}
          </button>
        </div>
      </section>

      {/* ── HERO ── */}
      <section className="hiw-process-section">
        <div className="hiw-process-header">
          <HiwBadge text={t('hero.badge', 'Process')} />
          <div className="hiw-title-area">
            <h1 className="hiw-main-title">{t('hero.title', 'How LOCALS CHOICE works')}</h1>
            <p className="hiw-main-subtitle">
              {t('hero.subtitle', 'Discover selected local places, choose a Benefit and use your pass when the Benefit is valid.')}
            </p>
          </div>
          <ul className="hiw-hero-lines">
            <li>{t('hero.line_1', 'First choose your Area and City.')}</li>
            <li>{t('hero.line_2', 'Then discover Locations with real Benefits.')}</li>
            <li>{t('hero.line_3', 'Your pass is ready after purchase.')}</li>
            <li>{t('hero.line_4', 'Your validity period starts with your first valid QR scan at a selected Location.')}</li>
          </ul>
          <div className="hiw-hero-ctas">
            <button className="hiw-btn-primary" onClick={() => onNavigate('member-benefits')}>
              {t('hero.cta_1', 'Discover Benefits')}
            </button>
            <button className="hiw-btn-ghost" onClick={() => onNavigate('passes')}>
              {t('hero.cta_2', 'View Membership Pass')}
            </button>
          </div>
        </div>
      </section>

      {/* ── 1. DISCOVER ── */}
      <section className="hiw-flow-section">
        <div className="hiw-flow-inner">
          <HiwBadge text={t('discover.badge', '1. Discover')} />
          <h2 className="hiw-flow-title">{t('discover.title', 'Find selected Locations and Benefits')}</h2>
          <p className="hiw-flow-copy">
            {t('discover.copy', 'In Discover, you see local places within your Area and City. Each Location is selected for character, quality and local appreciation. Each Benefit clearly shows:')}
          </p>
          <ul className="hiw-point-list">
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('discover.point_1', 'What you get')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('discover.point_2', 'When it is valid')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('discover.point_3', 'Which condition applies')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('discover.point_4', 'Which action to follow')}</li>
          </ul>

          <p className="hiw-subgroup-label">{t('discover.types_label', 'Benefit types')}</p>
          <div className="hiw-types-grid">
            <div className="hiw-type-card">
              <span className="hiw-type-tag">{t('discover.type_1_label', 'INSTANT')}</span>
              <p>{t('discover.type_1_body', 'Direct value during your visit.')}</p>
            </div>
            <div className="hiw-type-card">
              <span className="hiw-type-tag">{t('discover.type_2_label', 'LOYALTY')}</span>
              <p>{t('discover.type_2_body', 'Value for coming back, ordering direct, following, reviewing or supporting local.')}</p>
            </div>
            <div className="hiw-type-card">
              <span className="hiw-type-tag">{t('discover.type_3_label', 'UNLOCK')}</span>
              <p>{t('discover.type_3_body', 'Unlock after a visit, spend or action.')}</p>
            </div>
          </div>

          <div className="hiw-flow-cta-wrap">
            <button className="hiw-btn-primary" onClick={() => onNavigate('member-benefits')}>
              {t('discover.cta', "View today's Benefits")}
            </button>
          </div>
        </div>
      </section>

      {/* ── 2. CHOOSE YOUR PASS ── */}
      <section className="hiw-flow-section hiw-flow-section--alt">
        <div className="hiw-flow-inner">
          <HiwBadge text={t('pass.badge', '2. Choose your pass')} />
          <h2 className="hiw-flow-title">{t('pass.title', 'Choose the pass that fits you')}</h2>
          <p className="hiw-flow-copy">{t('pass.intro', 'You need a Membership Pass for member Benefits.')}</p>

          <div className="hiw-duration-grid">
            <div className="hiw-duration-card">
              <p className="hiw-duration-label">{t('pass.duration_1_label', '3 days')}</p>
              <p className="hiw-duration-body">{t('pass.duration_1_body', 'A simple way to try it.')}</p>
            </div>
            <div className="hiw-duration-card">
              <p className="hiw-duration-label">{t('pass.duration_2_label', '3 weeks')}</p>
              <p className="hiw-duration-body">{t('pass.duration_2_body', 'More time to discover multiple places.')}</p>
            </div>
            <div className="hiw-duration-card">
              <p className="hiw-duration-label">{t('pass.duration_3_label', '3 months')}</p>
              <p className="hiw-duration-body">{t('pass.duration_3_body', 'Best value.')}</p>
            </div>
          </div>

          <p className="hiw-flow-copy" style={{ marginTop: 24 }}>
            {t('pass.copy', 'After purchase, your pass is ready in your account. You do not lose days before you use it. Your validity period starts with your first valid QR scan at a selected Location.')}
          </p>

          <p className="hiw-subgroup-label">{t('pass.valid_title', 'A valid QR scan means:')}</p>
          <ul className="hiw-point-list">
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('pass.valid_1', 'The QR belongs to the correct Location')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('pass.valid_2', 'The selected Benefit is active')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('pass.valid_3', 'The Benefit is valid at that moment')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('pass.valid_4', 'Your pass is ready to use')}</li>
            <li><Check size={14} strokeWidth={3} color="#B8924E" />{t('pass.valid_5', 'The scan is successfully sent as a request')}</li>
          </ul>

          <div className="hiw-flow-cta-wrap">
            <button className="hiw-btn-primary" onClick={() => onNavigate('passes')}>
              {t('pass.cta', 'Choose your pass')}
            </button>
          </div>
        </div>
      </section>

      {/* ── 3. USE YOUR BENEFIT ── */}
      <section className="hiw-flow-section">
        <div className="hiw-flow-inner">
          <HiwBadge text={t('use.badge', '3. Use your Benefit')} />
          <h2 className="hiw-flow-title">{t('use.title', 'Open the Benefit and follow the action on the card')}</h2>

          <div className="hiw-action-grid">
            <div className="hiw-action-card">
              <div className="hiw-action-icon"><ScanLine size={20} strokeWidth={1.8} color="#171210" /></div>
              <p className="hiw-action-title">{t('use.scan_title', 'Scan QR')}</p>
              <p className="hiw-action-sub">{t('use.scan_sub', 'Use it at the Location.')}</p>
              <p className="hiw-action-body">{t('use.scan_body', 'Open the Benefit, scan the QR code at the Location and send your request. The request first becomes Pending. The business confirms or rejects the request. Only after confirmation does the Benefit count as used.')}</p>
            </div>
            <div className="hiw-action-card">
              <div className="hiw-action-icon"><ShoppingBag size={20} strokeWidth={1.8} color="#171210" /></div>
              <p className="hiw-action-title">{t('use.order_title', 'Order Direct')}</p>
              <p className="hiw-action-sub">{t('use.order_sub', "Go to the business's direct order channel.")}</p>
              <p className="hiw-action-body">{t('use.order_body', 'Order Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.')}</p>
            </div>
            <div className="hiw-action-card">
              <div className="hiw-action-icon"><CalendarCheck size={20} strokeWidth={1.8} color="#171210" /></div>
              <p className="hiw-action-title">{t('use.book_title', 'Book Direct')}</p>
              <p className="hiw-action-sub">{t('use.book_sub', "Go to the business's direct booking channel.")}</p>
              <p className="hiw-action-body">{t('use.book_body', 'Book Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.')}</p>
            </div>
          </div>

          <p className="hiw-warning-note">
            <strong>{t('use.warning_q', 'Click outside the valid time?')}</strong> {t('use.warning_a', 'We show a warning first.')}
          </p>

          <div className="hiw-flow-cta-wrap">
            <button className="hiw-btn-primary" onClick={() => onNavigate('member-benefits')}>
              {t('use.cta', 'Use Benefits')}
            </button>
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="hiw-final-cta-section">
        <div className="hiw-final-cta-inner">
          <h2 className="hiw-final-cta-title">{t('final.title', 'Ready to choose better local?')}</h2>
          <p className="hiw-final-cta-copy">{t('final.copy', 'Discover Benefits at selected Locations in Haarlem & Coast.')}</p>
          <div className="hiw-final-cta-ctas">
            <button className="hiw-btn-primary" onClick={() => onNavigate('member-benefits')}>
              {t('final.cta_1', 'Discover Benefits')}
            </button>
            <button className="hiw-btn-ghost hiw-btn-ghost--dark" onClick={() => onNavigate('passes')}>
              {t('final.cta_2', 'Choose your Membership Pass')}
            </button>
          </div>
        </div>
      </section>

      <section className="hiw-faq-section">
        <div className="hiw-faq-left">
          <HiwBadge text="FAQ" />
          <h2 className="hiw-faq-title">Frequently Asked Question</h2>
          <p className="hiw-faq-desc">Common questions about Locals Choice</p>
        </div>
        <div className="hiw-faq-right">
          {faqs.map((faq, i) => (
            <HiwFaqItem
              key={i}
              question={faq.question}
              answer={faq.answer}
              open={openFaq === i}
              onToggle={() => setOpenFaq(openFaq === i ? null : i)}
            />
          ))}
        </div>
      </section>

    </main>
  );
};

export default HowItWorks;
