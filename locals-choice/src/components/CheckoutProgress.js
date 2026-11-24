import React from 'react';
import '../styles/FulfilmentPage.css';

const STEPS = [
  { page: 'location-cart', label: 'Cart' },
  { page: 'location-fulfilment', label: 'Pickup or Delivery' },
  { page: 'location-contact', label: 'Contact details' },
  { page: 'location-checkout', label: 'Checkout' },
];

// Cart -> Fulfilment -> Contact -> Checkout. A segment is only ever
// clickable if that step's own data already exists (fulfilment/contact once
// saved, checkout once both are) — so an already-completed flow can be
// jumped to freely, but nothing ahead of what's actually been filled in.
const CheckoutProgress = ({ currentIndex, slug, onNavigate, navData, hasFulfilment, hasContact }) => {
  const reachable = [true, !!hasFulfilment, !!hasContact, !!hasFulfilment && !!hasContact];

  return (
    <div className="lc-fulfil-progress">
      {STEPS.map((step, i) => {
        const filled = i <= currentIndex;
        const clickable = reachable[i];
        const className = `lc-fulfil-progress-seg${filled ? ' lc-fulfil-progress-seg--filled' : ''}`;

        return (
          <span className="lc-fulfil-progress-item" key={step.page}>
            {clickable ? (
              <button
                type="button"
                className={className}
                onClick={() => onNavigate(step.page, null, { slug, ...navData })}
                aria-label={`Go to ${step.label}`}
              />
            ) : (
              <span className={className} />
            )}
            <span className="lc-fulfil-progress-tooltip" role="tooltip">{step.label}</span>
          </span>
        );
      })}
    </div>
  );
};

export default CheckoutProgress;
