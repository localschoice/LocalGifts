import React from 'react';
import '../styles/ValidatePass.css';

const PASS_LABELS = {
  '3days':   '3 Days Pass',
  '3weeks':  '3 Week Pass',
  '3months': '3 Month Pass',
  '1year':   '1 Year Pass',
};

function formatDate(dateStr) {
  if (!dateStr) return null;
  return new Date(dateStr).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const CheckIcon = () => (
  <svg className="lc-val-icon-svg" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="24" cy="24" r="24" fill="rgba(0,190,60,0.15)" />
    <path
      d="M14 24.5L21 31.5L34 17"
      stroke="#00BE3C"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CrossIcon = () => (
  <svg className="lc-val-icon-svg" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="24" cy="24" r="24" fill="rgba(239,68,68,0.15)" />
    <path
      d="M16 16L32 32M32 16L16 32"
      stroke="#EF4444"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
  </svg>
);

const Brand = () => (
  <div className="lc-val-footer">
    <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" className="lc-val-footer-logo" />
    <span className="lc-val-footer-text">Locals Choice</span>
  </div>
);

/**
 * Renders a full-page pass validation result.
 *
 * Props:
 *   result     — API response object ({ valid, status, pass_id, pass_type,
 *                customer_name, activation_date, expiration_date, message })
 *   isLoading  — show spinner state
 *   error      — show "not found" error state
 *   action     — optional ReactNode rendered below the card (e.g. "Scan next" button)
 */
export default function PassResultCard({ result, isLoading, error, action }) {
  // ── Loading ──────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <main className="lc-val-page lc-val-page--loading">
        <div className="lc-val-card">
          <div className="lc-val-spinner-wrap">
            <div className="lc-val-spinner" />
          </div>
          <h1 className="lc-val-title" style={{ fontSize: '22px', fontWeight: 500 }}>Verifying pass…</h1>
          <p className="lc-val-message" style={{ marginBottom: 0 }}>Please wait a moment.</p>
        </div>
      </main>
    );
  }

  // ── Error / not found ────────────────────────────────────────────────────────
  if (error || !result) {
    return (
      <main className="lc-val-page lc-val-page--invalid" data-status="Invalid">
        <div className="lc-val-card">
          <div className="lc-val-icon-wrap lc-val-icon-wrap--invalid">
            <CrossIcon />
          </div>
          <div className="lc-val-pill lc-val-pill--invalid">
            <span className="lc-val-pill-dot" />
            Not Found
          </div>
          <h1 className="lc-val-title">Pass Not Found</h1>
          <p className="lc-val-message">This QR code is not recognised. Please contact support.</p>
          <div className="lc-val-divider" />
          <Brand />
        </div>
        {action && <div className="lc-val-action">{action}</div>}
      </main>
    );
  }

  // ── Result ───────────────────────────────────────────────────────────────────
  const isValid    = result.valid;
  const statusText = isValid ? 'Valid' : result.status === 'Expired' ? 'Expired' : 'Invalid';
  const passLabel  = PASS_LABELS[result.pass_type] || result.pass_type;
  const expiry     = formatDate(result.expiration_date);
  const activation = formatDate(result.activation_date);

  const pageClass = isValid ? 'lc-val-page--valid' : 'lc-val-page--invalid';
  const iconClass = isValid ? 'lc-val-icon-wrap--valid' : 'lc-val-icon-wrap--invalid';
  const pillClass = isValid ? 'lc-val-pill--valid' : 'lc-val-pill--invalid';

  return (
    <main className={`lc-val-page ${pageClass}`} data-status={statusText}>
      <div className="lc-val-card">
        <div className={`lc-val-icon-wrap ${iconClass}`}>
          {isValid ? <CheckIcon /> : <CrossIcon />}
        </div>

        <div className={`lc-val-pill ${pillClass}`}>
          <span className="lc-val-pill-dot" />
          {statusText}
        </div>

        <h1 className="lc-val-title">
          {isValid ? 'Valid Pass' : result.status === 'Expired' ? 'Pass Expired' : 'Invalid Pass'}
        </h1>

        <p className="lc-val-message">{result.message}</p>

        <div className="lc-val-details">
          {result.customer_name && (
            <div className="lc-val-detail-row">
              <span className="lc-val-detail-label">Name</span>
              <span className="lc-val-detail-value">{result.customer_name}</span>
            </div>
          )}
          {result.pass_id && (
            <div className="lc-val-detail-row">
              <span className="lc-val-detail-label">Pass ID</span>
              <span className="lc-val-detail-value">{result.pass_id}</span>
            </div>
          )}
          {passLabel && (
            <div className="lc-val-detail-row">
              <span className="lc-val-detail-label">Pass Type</span>
              <span className="lc-val-detail-value">{passLabel}</span>
            </div>
          )}
          {activation && (
            <div className="lc-val-detail-row">
              <span className="lc-val-detail-label">Activated On</span>
              <span className="lc-val-detail-value">{activation}</span>
            </div>
          )}
          {expiry && (
            <div className="lc-val-detail-row">
              <span className="lc-val-detail-label">{isValid ? 'Valid Until' : 'Expired On'}</span>
              <span className="lc-val-detail-value">{expiry}</span>
            </div>
          )}
          <div className="lc-val-detail-row">
            <span className="lc-val-detail-label">Status</span>
            <span className="lc-val-detail-value">{statusText}</span>
          </div>
        </div>

        <div className="lc-val-divider" />
        <Brand />
      </div>

      {action && <div className="lc-val-action">{action}</div>}
    </main>
  );
}
