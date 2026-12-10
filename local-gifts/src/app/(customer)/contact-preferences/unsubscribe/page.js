'use client';

// Haarlem pilot Q04: secure no-login unsubscribe from one business.
import { Suspense } from 'react';
import { UnsubscribeConsentScreen } from '@/components/consent/ConsentLinkScreens';

export default function ContactConsentUnsubscribePage() {
  return <Suspense fallback={null}><UnsubscribeConsentScreen /></Suspense>;
}
