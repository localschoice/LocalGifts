import React from 'react';
import '../styles/CtaWarningModal.css';
import { useCmsPage } from '../hooks/useCms';

// Shown when an Order/Book/Scan CTA is tapped outside the deal's (or location's)
// configured valid window — LOCALS CHOICE doesn't run its own redemption check,
// so this just warns before handing off to the vendor's own channel.
const CtaWarningModal = ({ onContinue, onClose }) => {
  const t = useCmsPage('cta_warning_modal');
  return (
    <div className="lc-ctaw-backdrop" onClick={onClose}>
      <div className="lc-ctaw-sheet" onClick={(e) => e.stopPropagation()}>
        <h3 className="lc-ctaw-title">{t('title', 'Might not be available right now')}</h3>
        <p className="lc-ctaw-desc">
          {t('desc', 'This benefit may not be valid at this moment. The vendor channel handles final availability and fulfillment.')}
        </p>
        <div className="lc-ctaw-actions">
          <button type="button" className="lc-ctaw-btn lc-ctaw-btn--ghost" onClick={onClose}>
            {t('cancel_label', 'Cancel')}
          </button>
          <button type="button" className="lc-ctaw-btn lc-ctaw-btn--primary" onClick={onContinue}>
            {t('continue_label', 'Continue anyway')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CtaWarningModal;
