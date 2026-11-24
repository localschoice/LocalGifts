import React from 'react';
import '../styles/FulfilmentStatusModal.css';
import { useCmsPage } from '../hooks/useCms';

// Shown at the checkout CTA when the location's live fulfilment_status says
// checkout isn't actually possible right now (`closed`, dismiss-only — the
// order can't be placed at all) or is possible but slower than usual
// (`busy`, offers "Continue anyway" since the order can still go through).
const FulfilmentStatusModal = ({ variant, onContinue, onClose }) => {
  const t = useCmsPage('fulfilment_status_modal');
  const isBusy = variant === 'busy';

  return (
    <div className="lc-fsm-backdrop" onClick={onClose}>
      <div className="lc-fsm-sheet" onClick={(e) => e.stopPropagation()}>
        <h3 className="lc-fsm-title">
          {isBusy
            ? t('busy_title', "This location is busy right now")
            : t('closed_title', 'Not accepting orders right now')}
        </h3>
        <p className="lc-fsm-desc">
          {isBusy
            ? t('busy_desc', 'Prep times are longer than usual, so your order may arrive later than the usual estimate. You can still place it.')
            : t('closed_desc', "This location isn't accepting orders at the moment. Please check back later.")}
        </p>
        <div className="lc-fsm-actions">
          <button type="button" className="lc-fsm-btn lc-fsm-btn--ghost" onClick={onClose}>
            {isBusy ? t('busy_cancel_label', 'Cancel') : t('closed_ok_label', 'OK')}
          </button>
          {isBusy && (
            <button type="button" className="lc-fsm-btn lc-fsm-btn--primary" onClick={onContinue}>
              {t('busy_continue_label', 'Continue anyway')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default FulfilmentStatusModal;
