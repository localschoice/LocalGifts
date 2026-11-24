import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useCmsPage } from '../hooks/useCms';
import '../styles/MemberBenefits.css';
import '../styles/Locations.css';
import '../styles/Home.css';

/* ── Badge ─────────────────────────────────────────── */
const MbBadge = ({ text }) => (
  <div className="mb-badge">
    <div className="mb-badge-icon">
      <img src="/logo-without-text-white-stripe.png" alt="LC" />
    </div>
    <div className="mb-badge-pill">
      <span>{text}</span>
    </div>
  </div>
);

/* ── FAQ Item ──────────────────────────────────────── */
const MbFaqItem = ({ question, answer, open, onToggle }) => (
  <div className={`mb-mob-faq-item${open ? ' mb-mob-faq-item--open' : ''}`} onClick={onToggle}>
    <div className="mb-mob-faq-row">
      <p className="mb-mob-faq-question">{question}</p>
      <ChevronRight size={18} strokeWidth={2} className="mb-mob-faq-chevron" />
    </div>
    {open && <p className="mb-mob-faq-answer">{answer}</p>}
  </div>
);

/* ══════════════════════════════════════════════════ */

const MemberBenefits = ({ onNavigate }) => {
  const tB    = useCmsPage('benefits');
  const tFaq  = useCmsPage('faq');
  const tHome = useCmsPage('homepage');
  const [openFaq, setOpenFaq] = useState(null);

  const benefitCards = [
    { num: '01', title: tB('card_1.title', 'Exclusive Member Rewards'),       desc: tB('card_1.body', 'Use a single digital pass to access rewards and experiences across multiple participating locations.') },
    { num: '02', title: tB('card_2.title', 'One Pass, Multiple Experiences'), desc: tB('card_2.body', 'Use a single digital pass to access rewards and experiences across multiple participating locations.') },
    { num: '03', title: tB('card_3.title', 'One Pass, Multiple Experiences'), desc: tB('card_3.body', 'Use a single digital pass to access rewards and experiences across multiple participating locations.') },
    { num: '04', title: tB('card_4.title', 'Support Local Businesses'),       desc: tB('card_4.body', 'Connect with and support independent local businesses while enjoying unique member-only benefits.') },
  ];

  const faqItems = [
    { question: tFaq('item_1.question', 'How does the membership pass work?'),  answer: tFaq('item_1.answer', 'Purchase a pass and gain instant access to exclusive rewards at all partner locations. Show your digital QR code at any participating business to unlock member benefits.') },
    { question: tFaq('item_2.question', 'Can I use my pass multiple times?'),   answer: tFaq('item_2.answer', 'Yes! Your pass allows unlimited visits to all partner locations throughout its validity period.') },
    { question: tFaq('item_3.question', 'How do I access my pass?'),            answer: tFaq('item_3.answer', 'After purchase, your digital QR pass is instantly available in your account. You can access it anytime from your phone — no printing needed.') },
    { question: tFaq('item_4.question', 'What happens when my pass expires?'),  answer: tFaq('item_4.answer', 'Once expired, you can easily renew or upgrade to a new pass. Your history and favourite locations are saved for a seamless experience.') },
  ];

  return (
    <main className="mb-page">

      <button className="mb-mob-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      <section className="mb-mob-page">

        {/* ── Hero ── */}
        <MbBadge text={tB('hero.badge', 'Benefits')} />
        <h1 className="mb-mob-title">{tB('hero.title', 'Member Benefits')}</h1>
        <p className="mb-mob-subtitle">
          {tB('hero.subtitle', 'Unlock exclusive rewards, local experiences, and premium member perks with your Locals Choice pass.')}
        </p>

        {/* ── Benefit cards ── */}
        <div className="mb-mob-card-list">
          {benefitCards.map((b, i) => (
            <div className="mb-mob-card" key={i}>
              <span className="mb-mob-card-num">{b.num}</span>
              <div className="mb-mob-card-text">
                <h3 className="mb-mob-card-title">{b.title}</h3>
                <p className="mb-mob-card-desc">{b.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Three ways to save ── */}
        <section className="lc-ways-section" id="rewards">
          <div className="lc-ways-header">
            <h2 className="lc-ways-title">
              {tHome("ways.title", "Three Ways to Save")}
            </h2>
            <p className="lc-ways-subtitle">
              {tHome("ways.subtitle", "Different perks. More value. All with your membership.")}
            </p>
          </div>

          <div className="lc-ways-grid">
            {/* ── INSTANT card ── */}
            <div className="lc-ways-card lc-ways-card--instant">
              <div className="lc-ways-card-top">
                <div className="lc-ways-icon lc-ways-icon--instant">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                </div>
                <p className="lc-ways-type lc-ways-type--instant">
                  {tHome("ways.instant.type", "Instant")}
                </p>
                <p className="lc-ways-desc">
                  <strong>{tHome("ways.instant.tagline", "Take it now.")}</strong><br />
                  {tHome("ways.instant.body", "Receive an immediate member benefit.")}
                </p>
              </div>
              <div className="lc-ways-img-wrap">
                <img src="/images/benefit-1.png" alt="Instant reward" className="lc-ways-img" />
              </div>
              <div className="lc-ways-card-bottom">
                <div className="lc-ways-example">
                  <span className="lc-ways-example-label lc-ways-example-label--instant">
                    {tHome("ways.instant.example_label", "EXAMPLE")}
                  </span>
                  <p className="lc-ways-example-title">
                    {tHome("ways.instant.example_title", "€10 Off")}
                  </p>
                  <p className="lc-ways-example-detail">
                    {tHome("ways.instant.example_detail", "Spend €50")}<br />
                    {tHome("ways.instant.example_days", "Mon – Thu")}
                  </p>
                </div>
                <div className="lc-ways-bottom-icon lc-ways-bottom-icon--instant">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
                </div>
              </div>
            </div>

            {/* ── SUPPORT card ── */}
            <div className="lc-ways-card lc-ways-card--support">
              <div className="lc-ways-card-top">
                <div className="lc-ways-icon lc-ways-icon--support">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                </div>
                <p className="lc-ways-type lc-ways-type--support">
                  {tHome("ways.support.type", "Support")}
                </p>
                <p className="lc-ways-desc">
                  <strong>{tHome("ways.support.tagline", "Support local. Get rewarded.")}</strong><br />
                  {tHome("ways.support.body", "Complete a simple action.")}
                </p>
              </div>
              <div className="lc-ways-img-wrap">
                <img src="/images/cafe.png" alt="Support reward" className="lc-ways-img" />
                <div className="lc-ways-checklist">
                  <div className="lc-ways-check-item">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C9A96A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    {tHome("ways.support.check1", "Order Online")}
                  </div>
                  <div className="lc-ways-check-item">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C9A96A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    {tHome("ways.support.check2", "Reserve a Table")}
                  </div>
                  <div className="lc-ways-check-item">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C9A96A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    {tHome("ways.support.check3", "Leave a Review")}
                  </div>
                </div>
              </div>
              <div className="lc-ways-card-bottom">
                <div className="lc-ways-example">
                  <span className="lc-ways-example-label lc-ways-example-label--support">
                    {tHome("ways.support.example_label", "EXAMPLE REWARD")}
                  </span>
                  <p className="lc-ways-example-title">
                    {tHome("ways.support.example_title", "Free Dessert")}
                  </p>
                  <p className="lc-ways-example-detail">
                    {tHome("ways.support.example_detail", "Order a Main Course")}
                  </p>
                </div>
                <div className="lc-ways-bottom-icon lc-ways-bottom-icon--support">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                </div>
              </div>
            </div>

            {/* ── UNLOCK card ── */}
            <div className="lc-ways-card lc-ways-card--unlock">
              <div className="lc-ways-card-top">
                <div className="lc-ways-icon lc-ways-icon--unlock">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                </div>
                <p className="lc-ways-type lc-ways-type--unlock">
                  {tHome("ways.unlock.type", "Unlock")}
                </p>
                <p className="lc-ways-desc">
                  <strong>{tHome("ways.unlock.tagline", "Spend more. Unlock more.")}</strong><br />
                  {tHome("ways.unlock.body", "Bigger spending unlocks bigger rewards.")}
                </p>
              </div>
              <div className="lc-ways-img-wrap">
                <img src="/images/benefit-3.png" alt="Unlock reward" className="lc-ways-img" />
              </div>
              <div className="lc-ways-card-bottom">
                <div className="lc-ways-example">
                  <span className="lc-ways-example-label lc-ways-example-label--unlock">
                    {tHome("ways.unlock.example_label", "EXAMPLE")}
                  </span>
                  <div className="lc-ways-tiers">
                    <div className="lc-ways-tier">
                      <span>{tHome("ways.unlock.tier1_spend", "Spend €50")}</span>
                      <span className="lc-ways-tier-reward lc-ways-tier-reward--unlock">{tHome("ways.unlock.tier1_reward", "10% Off")}</span>
                    </div>
                    <div className="lc-ways-tier">
                      <span>{tHome("ways.unlock.tier2_spend", "Spend €75")}</span>
                      <span className="lc-ways-tier-reward lc-ways-tier-reward--unlock">{tHome("ways.unlock.tier2_reward", "20% Off")}</span>
                    </div>
                    <div className="lc-ways-tier">
                      <span>{tHome("ways.unlock.tier3_spend", "Spend €100")}</span>
                      <span className="lc-ways-tier-reward lc-ways-tier-reward--unlock lc-ways-tier-reward--bold">{tHome("ways.unlock.tier3_reward", "Free Item")}</span>
                    </div>
                  </div>
                </div>
                <div className="lc-ways-bottom-icon lc-ways-bottom-icon--unlock">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <div className="mb-mob-faq">
          <h2 className="mb-mob-faq-title">{tB('faq.title', 'Frequently Asked Question')}</h2>
          <div className="mb-mob-faq-list">
            {faqItems.map((faq, i) => (
              <MbFaqItem
                key={i}
                question={faq.question}
                answer={faq.answer}
                open={openFaq === i}
                onToggle={() => setOpenFaq(openFaq === i ? null : i)}
              />
            ))}
          </div>
        </div>

      </section>
    </main>
  );
};

export default MemberBenefits;
