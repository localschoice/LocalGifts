import React from 'react';
import { ImageOff } from 'lucide-react';

// Deals don't carry their own image from the API yet — callers pass `src={deal.image}`
// (or whatever field lands later) and it resolves to null/undefined today. Renders that
// placeholder instead of silently falling back to the location's photo, which would be
// misleading since a benefit isn't the venue itself.
const BenefitImage = ({ src, alt, className = '', iconSize = 28 }) => {
  if (src) {
    return <img src={src} alt={alt} className={className} />;
  }
  return (
    <div className={`${className} lc-benefit-img-fallback`} role="img" aria-label={alt || 'Benefit image not available'}>
      <ImageOff size={iconSize} strokeWidth={1.5} />
    </div>
  );
};

export default BenefitImage;
