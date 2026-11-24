import React from 'react';
import { Check, Crown } from 'lucide-react';
import '../styles/ThankYou.css';
import { useCmsPage } from '../hooks/useCms';

// Pass duration isn't returned by the success redirect yet (only `type`/`amount` are) —
// estimated from the known pass durations until the backend passes an explicit
// expiration date. `until` (ISO date) overrides this if it's ever added.
const PASS_DURATION_DAYS = {
  '3 Day Pass': 3,
  '3 Week Pass': 21,
  '3 Month Pass': 90,
  '1 Year Pass': 365,
};

function formatDate(date) {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const CONFETTI = [
  { top: '4%',  left: '14%', color: '#F4B41A', size: 8, shape: 'square', rot: 20 },
  { top: '12%', left: '82%', color: '#34D399', size: 6, shape: 'circle' },
  { top: '0%',  left: '48%', color: '#FB923C', size: 5, shape: 'square', rot: -15 },
  { top: '26%', left: '4%',  color: '#60A5FA', size: 6, shape: 'circle' },
  { top: '30%', left: '92%', color: '#F4B41A', size: 7, shape: 'square', rot: 45 },
  { top: '8%',  left: '32%', color: '#FB923C', size: 4, shape: 'circle' },
  { top: '18%', left: '66%', color: '#34D399', size: 5, shape: 'square', rot: 10 },
  { top: '-4%', left: '4%',  color: '#F4B41A', size: 5, shape: 'circle' },
  { top: '38%', left: '42%', color: '#60A5FA', size: 4, shape: 'square', rot: 30 },
  { top: '16%', left: '98%', color: '#F4B41A', size: 5, shape: 'circle' },
  { top: '48%', left: '20%', color: '#34D399', size: 6, shape: 'square', rot: -25 },
  { top: '46%', left: '74%', color: '#FB923C', size: 5, shape: 'circle' },
  { top: '58%', left: '46%', color: '#60A5FA', size: 5, shape: 'square', rot: 15 },
  { top: '-8%', left: '64%', color: '#34D399', size: 6, shape: 'circle' },
  { top: '2%',  left: '96%', color: '#F4B41A', size: 4, shape: 'square', rot: -10 },
  { top: '52%', left: '2%',  color: '#FB923C', size: 5, shape: 'circle' },
  { top: '54%', left: '90%', color: '#F4B41A', size: 6, shape: 'square', rot: 35 },
  { top: '-10%', left: '30%', color: '#60A5FA', size: 4, shape: 'circle' },
];

const ThankYou = ({ onNavigate }) => {
  const t = useCmsPage('thank_you');
  const params = new URLSearchParams(window.location.search);
  const passName  = params.get('type')   || '3 Week Pass';
  const rawAmount = params.get('amount');
  const pricePaid = rawAmount != null ? parseFloat(rawAmount) : null;

  const untilParam = params.get('until');
  const validUntil = untilParam
    ? new Date(untilParam)
    : new Date(Date.now() + (PASS_DURATION_DAYS[passName] ?? 21) * 24 * 60 * 60 * 1000);

  return (
    <main className="lc-ty-page">
      <div className="lc-ty-card">

        <button className="lc-ty-close-btn" onClick={() => onNavigate('home')} aria-label="Close">✕</button>

        <div className="lc-ty-check-wrap">
          <div className="lc-ty-confetti" aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                style={{
                  top: c.top,
                  left: c.left,
                  width: c.size,
                  height: c.size,
                  background: c.color,
                  borderRadius: c.shape === 'circle' ? '50%' : 2,
                  transform: c.rot ? `rotate(${c.rot}deg)` : undefined,
                }}
              />
            ))}
          </div>
          <div className="lc-ty-check-circle">
            <Check size={40} strokeWidth={3} color="#34D399" />
          </div>
        </div>

        <h1 className="lc-ty-title">{t('title', 'Payment successful!')}</h1>
        <p className="lc-ty-subtitle">{t('subtitle', 'Your pass is now active.')}</p>

        <div className="lc-ty-pass-card">
          <div className="lc-ty-pass-left">
            <div className="lc-ty-pass-name-row">
              <span className="lc-ty-pass-icon"><Crown size={16} strokeWidth={2} /></span>
              <span className="lc-ty-pass-name">{passName}</span>
            </div>
            <p className="lc-ty-pass-id">
              {t('valid_until_label', 'Valid until')}<br /><strong>{formatDate(validUntil)}</strong>
            </p>
          </div>
          {pricePaid != null && (
            <span className="lc-ty-pass-price">€{pricePaid.toFixed(2)}</span>
          )}
        </div>

        <div className="lc-ty-actions">
          <button
            className="lc-ty-btn lc-ty-btn--primary"
            onClick={() => onNavigate('locations')}
          >
            {t('cta_explore', 'Explore places')}
          </button>
          <button
            className="lc-ty-btn lc-ty-btn--secondary"
            onClick={() => onNavigate('my-pass')}
          >
            {t('cta_my_pass', 'Go to My Pass')}
          </button>
        </div>

      </div>
    </main>
  );
};

export default ThankYou;
