import React from 'react';
import { X, Crown, ChevronRight } from 'lucide-react';
import '../styles/ThankYou.css';
import '../styles/PaymentFailed.css';
import { useCmsPage } from '../hooks/useCms';

const PaymentFailed = ({ onNavigate }) => {
  const t = useCmsPage('payment_failed');
  // Same payment methods Membership.js's Mollie checkout offers — picking one here
  // just takes the visitor back to the checkout form to retry, since resubmitting
  // a payment needs their name/email/terms again, not just a method choice.
  const RETRY_METHODS = [
    { key: 'ideal',      label: t('method_ideal', 'IDEAL'),       swatch: '#CC0066' },
    { key: 'creditcard', label: t('method_creditcard', 'Credit card'), swatch: '#1C1C1E' },
  ];
  const params = new URLSearchParams(window.location.search);
  const passName  = params.get('type')   || '3 Week Pass';
  const rawAmount = params.get('amount');
  const pricePaid = rawAmount != null ? parseFloat(rawAmount) : null;

  return (
    <main className="lc-ty-page">
      <div className="lc-ty-card">

        <button className="lc-ty-close-btn" onClick={() => onNavigate('home')} aria-label="Close">✕</button>

        <div className="lc-pf-icon-circle">
          <X size={36} strokeWidth={3} color="#F87171" />
        </div>

        <h1 className="lc-ty-title">{t('title', 'Payment failed')}</h1>
        <p className="lc-ty-subtitle">{t('subtitle', 'The business will confirm your Choice.')}</p>

        <div className="lc-ty-pass-card">
          <div className="lc-ty-pass-left">
            <div className="lc-ty-pass-name-row">
              <span className="lc-ty-pass-icon"><Crown size={16} strokeWidth={2} /></span>
              <span className="lc-ty-pass-name">{passName}</span>
            </div>
          </div>
          {pricePaid != null && (
            <span className="lc-ty-pass-price">€{pricePaid.toFixed(2)}</span>
          )}
        </div>

        <p className="lc-pf-retry-label">{t('retry_label', 'Try again with')}</p>
        <div className="lc-pf-methods">
          {RETRY_METHODS.map((m) => (
            <button
              key={m.key}
              type="button"
              className="lc-pf-method-row"
              onClick={() => onNavigate('membership')}
            >
              <span className="lc-pf-method-icon" style={{ background: m.swatch }} />
              <span className="lc-pf-method-label">{m.label}</span>
              <ChevronRight size={18} strokeWidth={2} />
            </button>
          ))}
        </div>

      </div>
    </main>
  );
};

export default PaymentFailed;
