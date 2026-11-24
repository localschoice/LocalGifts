import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import '../styles/FAQ.css';
import { useCmsPage } from '../hooks/useCms';
import { useContactModal } from '../context/ContactModalContext';

const FaqpBadge = () => (
  <div className="faqp-badge">
    <div className="faqp-badge-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
    <div className="faqp-badge-pill"><span>FAQ</span></div>
  </div>
);

const FaqpItem = ({ question, answer, open, onToggle }) => (
  <div className={`faqp-item${open ? ' faqp-item--open' : ''}`} onClick={onToggle}>
    <div className="faqp-item-row">
      <p className="faqp-question">{question}</p>
      <div className="faqp-icon">
        <img
          src="/images/HowItWorks/plus.png"
          alt={open ? 'collapse' : 'expand'}
          style={{ transform: open ? 'rotate(45deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease' }}
        />
      </div>
    </div>
    {open && answer && (
      <p className="faqp-answer" dangerouslySetInnerHTML={{ __html: answer }} />
    )}
  </div>
);

const FaqpMobItem = ({ question, answer, open, onToggle }) => (
  <div className={`faqp-mob-item${open ? ' faqp-mob-item--open' : ''}`} onClick={onToggle}>
    <div className="faqp-mob-item-row">
      <p className="faqp-mob-question">{question}</p>
      <ChevronRight size={18} strokeWidth={2} className="faqp-mob-chevron" />
    </div>
    {open && answer && (
      <p className="faqp-mob-answer" dangerouslySetInnerHTML={{ __html: answer }} />
    )}
  </div>
);

const DEFAULTS = [
  { q: 'How does the pass work?',       a: 'Purchase a Membership Pass to unlock exclusive Choices at partner locations. Show your digital QR code at any participating business to redeem a Choice.' },
  { q: 'How do I scan a Choice?',       a: "Open the Choice you want to use and tap 'Scan QR'. Scan the code at the venue to send your request — the business confirms it before it counts as used." },
  { q: 'What is a Choice?',             a: 'A Choice is a benefit offered by a local business — a discount, freebie or perk you can redeem with your Membership Pass.' },
  { q: 'Can I use multiple Choices?',   a: "Yes, you can use as many Choices as you like across different locations during your pass's validity period, subject to each Choice's own conditions (e.g. one per visit)." },
  { q: 'How do I order direct?',        a: "Tap 'Order direct' on a Choice to go straight to the venue's own ordering system. This counts as activity, not automatically as a used Choice." },
  { q: 'How do I book direct?',         a: "Tap 'Book direct' on a Choice to go straight to the venue's own booking system. This counts as activity, not automatically as a used Choice." },
  { q: 'What if my payment fails?',     a: 'If a payment fails, you can retry with iDEAL or credit card from the payment screen. No pass is activated until payment succeeds.' },
  { q: 'Can I get a refund?',           a: "Refund eligibility depends on your pass type and how much of it you've used — contact support and we'll help you out." },
  { q: 'More questions?',               a: "Can't find your answer? Reach out to our support team and we'll get back to you." },
];

const FAQ = ({ onNavigate }) => {
  const [openFaq, setOpenFaq] = useState(null);
  const t = useCmsPage('faq');
  const { open: openContactModal } = useContactModal();

  const faqs = Array.from({ length: DEFAULTS.length }, (_, i) => ({
    question: t(`item_${i + 1}.question`, DEFAULTS[i]?.q ?? ''),
    answer:   t(`item_${i + 1}.answer`,   DEFAULTS[i]?.a ?? ''),
  })).filter(f => f.question);

  return (
    <main className="faqp-page">

      <button className="faqp-mob-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      {/* ── Mobile-only list — replaces the desktop accordion below on small screens ── */}
      <section className="faqp-mob-section">
        <h1 className="faqp-mob-title">Frequently asked questions</h1>
        <div className="faqp-mob-list">
          {faqs.map((faq, i) => (
            <FaqpMobItem
              key={i}
              question={faq.question}
              answer={faq.answer}
              open={openFaq === i}
              onToggle={() => setOpenFaq(openFaq === i ? null : i)}
            />
          ))}
        </div>
        <button type="button" className="faqp-mob-contact-cta" onClick={openContactModal}>
          Contact support
        </button>
      </section>

      <section className="faqp-section">
        <div className="faqp-header">
          <div className="faqp-header-top">
            <FaqpBadge />
            <h1 className="faqp-title">Frequently Asked Question</h1>
          </div>
          <p className="faqp-subtitle">Common questions about Locals Choice</p>
        </div>
        <div className="faqp-list">
          {faqs.map((faq, i) => (
            <FaqpItem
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

export default FAQ;
