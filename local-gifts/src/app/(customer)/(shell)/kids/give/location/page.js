'use client';

// LocalGifts for Kids (Phase 1): the Give location selector inside the Kids world. Kids has no intercepted modal route, so this page is
// also what an in-app tap opens: it goes back to the Give step it came from, and only a directly opened page (no in-app history) falls
// back to Kids Give.
import { useState } from 'react';
import { LocationSelector } from '@/components/location/LocationSelector';

export default function KidsGiveLocationPage() {
  const [standalone] = useState(() => typeof window === 'undefined' || window.history.length <= 1);
  return <LocationSelector standalone={standalone} fallbackHref="/kids/give" />;
}
