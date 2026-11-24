import React, { useState, useEffect } from 'react';
import '../styles/Passes.css';
import '../styles/BusinessBenefit.css';
import { useCmsPage } from '../hooks/useCms';

const BbBadge = ({ text }) => (
  <div className="bb-badge">
    <div className="bb-badge-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
    <div className="bb-badge-pill"><span>{text}</span></div>
  </div>
);

const BbBenefitCard = ({ icon, title, desc }) => (
  <div className="bb-benefit-card">
    <div className="bb-benefit-icon-wrap">
      <img src={icon} alt={title} className="bb-benefit-icon" />
    </div>
    <div className="bb-benefit-text">
      <p className="bb-benefit-title">{title}</p>
      <p className="bb-benefit-desc" dangerouslySetInnerHTML={{ __html: desc }} />
    </div>
  </div>
);

/* ── Mobile Banner Item ─────────────────────────────── */
const BbMobileBannerItem = ({ num, icon, title, desc }) => (
  <div className="bb-mob-banner-item">
    <span className="bb-mob-banner-num">{num}</span>
    <div className="bb-mob-banner-icon-wrap">
      <img src={icon} alt={title} className="bb-mob-banner-icon" />
    </div>
    <div className="bb-mob-banner-text">
      <p className="bb-mob-banner-title">{title}</p>
      <p className="bb-mob-banner-desc">{desc}</p>
    </div>
  </div>
);

/* ── FAQ Item ──────────────────────────────────────── */
const BbFaqItem = ({ question, answer, open, onToggle }) => (
  <div className={`bb-faq-item${open ? ' bb-faq-item--open' : ''}`} onClick={onToggle}>
    <div className="bb-faq-item-row">
      <p className="bb-faq-question">{question}</p>
      <div className="bb-faq-icon">
        <img
          src="/images/Business Benefits/plus.png"
          alt={open ? 'collapse' : 'expand'}
          style={{ transform: open ? 'rotate(45deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease' }}
        />
      </div>
    </div>
    {open && <p className="bb-faq-answer" dangerouslySetInnerHTML={{ __html: answer }} />}
  </div>
);

const BENEFIT_ICONS = [
  '/images/Business Benefits/Group.png',
  '/images/Business Benefits/Frame-5.png',
  '/images/Business Benefits/Frame-3.png',
  '/images/Business Benefits/Frame-2.png',
];

const BENEFIT_DEFAULTS = [
  { title: 'Increase Brand Visibility', desc: 'Showcase your business on a curated discovery platform designed to highlight unique local brands.' },
  { title: 'Reach Local Members',       desc: 'Connect with active members searching for trusted local experiences and businesses nearby.' },
  { title: 'Drive Engagement',          desc: 'Create stronger connections through direct visits, orders, and local experiences.' },
  { title: 'Premium Network',           desc: 'Join a curated network of trusted businesses focused on quality experiences.' },
];

const BANNER_DEFAULTS = [
  { num: '01', icon: '/images/pass-icon1.png', title: 'Instant QR Access',    desc: 'Get your digital pass immediately after purchase.' },
  { num: '02', icon: '/images/pass-icon2.png', title: 'Secure Payments',      desc: 'Protected checkout powered by Mollie.' },
  { num: '03', icon: '/images/pass-icon3.png', title: 'Unlimited Pass Usage', desc: 'Your pass stays active throughout the validity period.' },
];

const FAQ_DEFAULTS = [
  { q: 'How does the membership pass work?', a: 'Purchase a pass and gain instant access to exclusive rewards at all partner locations. Show your digital QR code at any participating business to unlock member benefits.' },
  { q: 'Can I use my pass multiple times?',  a: 'Yes! Your pass allows unlimited visits to all partner locations throughout its validity period.' },
  { q: 'How do I access my pass?',           a: 'After purchase, your digital QR pass is instantly available in your account. You can access it anytime from your phone — no printing needed.' },
  { q: 'What happens when my pass expires?', a: 'Once expired, you can easily renew or upgrade to a new pass. Your history and favourite locations are saved for a seamless experience.' },
];

const BusinessBenefit = ({ onNavigate }) => {
  const [openFaq, setOpenFaq] = useState(null);
  const tBiz    = useCmsPage('for_business');
  const tPasses = useCmsPage('passes');
  const tFaq    = useCmsPage('faq');

  const benefits = BENEFIT_DEFAULTS.map((d, i) => ({
    icon:  BENEFIT_ICONS[i],
    title: tBiz(`card_${i + 1}.title`, d.title),
    desc:  tBiz(`card_${i + 1}.body`,  d.desc),
  }));

  const bannerItems = [
    { ...BANNER_DEFAULTS[0], title: tPasses('trust.item_1.title', BANNER_DEFAULTS[0].title), desc: tPasses('trust.item_1.body', BANNER_DEFAULTS[0].desc) },
    { ...BANNER_DEFAULTS[1], title: tPasses('trust.item_2.title', BANNER_DEFAULTS[1].title), desc: tPasses('trust.item_2.body', BANNER_DEFAULTS[1].desc) },
    { ...BANNER_DEFAULTS[2], title: tPasses('trust.item_3.title', BANNER_DEFAULTS[2].title), desc: tPasses('trust.item_3.body', BANNER_DEFAULTS[2].desc) },
  ];

  const faqs = Array.from({ length: 4 }, (_, i) => ({
    question: tFaq(`item_${i + 1}.question`, FAQ_DEFAULTS[i]?.q ?? ''),
    answer:   tFaq(`item_${i + 1}.answer`,   FAQ_DEFAULTS[i]?.a ?? ''),
  })).filter(f => f.question);

  useEffect(() => {
    document.body.classList.add('bb-active');
    return () => document.body.classList.remove('bb-active');
  }, []);

  return (
    <main className="bb-page">

      {/* ── MOBILE LAYOUT ──────────────────────────────── */}
      <div className="bb-mobile">
        <button className="bb-mob-back" onClick={() => onNavigate('home')} aria-label="Back">
          <img src="/images/Business Benefits/backicon.png" alt="Back" />
        </button>

        <div className="bb-mob-badge-wrap">
          <BbBadge text="Benefits" />
        </div>

        <h1 className="bb-mob-title">Business Benefits</h1>
        <p className="bb-mob-subtitle">
          Grow your visibility, connect with local members, and create meaningful experiences through a curated discovery platform.
        </p>

        <div className="bb-mob-cards">
          {benefits.map((b) => (
            <BbBenefitCard key={b.title} {...b} />
          ))}
        </div>

        <div className="bb-mob-banners">
          {bannerItems.map((item) => (
            <BbMobileBannerItem key={item.num} {...item} />
          ))}
        </div>
      </div>

      {/* ── BENEFITS SECTION ────────────────────────── */}
      <section className="bb-section">
        <div className="bb-header">
          <BbBadge text={tBiz('page.badge', 'Benefits')} />
          <div className="bb-header-text">
            <h1 className="bb-title">{tBiz('page.title', 'Business Benefits')}</h1>
            <p className="bb-subtitle">
              {tBiz('page.subtitle', 'Grow your visibility, connect with local members, and create meaningful experiences through a curated discovery platform.')}
            </p>
          </div>
        </div>

        <div className="bb-grid">
          <BbBenefitCard {...benefits[0]} />
          <div className="bb-grid-deco bb-grid-deco--top">
            <img src="/images/Business Benefits/top.png" alt="" />
          </div>
          <BbBenefitCard {...benefits[1]} />

          <div className="bb-grid-deco bb-grid-deco--left">
            <img src="/images/Business Benefits/left.png" alt="" />
          </div>
          <div className="bb-grid-center">
            <img src="/images/Business Benefits/center logo.png" alt="Locals Choice" />
          </div>
          <div className="bb-grid-deco bb-grid-deco--right">
            <img src="/images/Business Benefits/right.png" alt="" />
          </div>

          <BbBenefitCard {...benefits[2]} />
          <div className="bb-grid-deco bb-grid-deco--bottom">
            <img src="/images/Business Benefits/bottom.png" alt="" />
          </div>
          <BbBenefitCard {...benefits[3]} />
        </div>
      </section>

      <section className="lc-pp-banner-section bb-banner-wrap">
        <div className="lc-pp-banner-card">
          {bannerItems.map(item => (
            <div key={item.num} className="lc-pp-banner-item">
              <div className="lc-pp-banner-num">{item.num}</div>
              <img src={item.icon} alt={item.title} className="lc-pp-banner-icon" />
              <p className="lc-pp-banner-title">{item.title}</p>
              <p className="lc-pp-banner-desc">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bb-faq-section">
        <div className="bb-faq-left">
          <BbBadge text="FAQ" />
          <h2 className="bb-faq-title">Frequently Asked Question</h2>
          <p className="bb-faq-desc">Common questions about Locals Choice</p>
        </div>
        <div className="bb-faq-right">
          {faqs.map((faq, i) => (
            <BbFaqItem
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

export default BusinessBenefit;
