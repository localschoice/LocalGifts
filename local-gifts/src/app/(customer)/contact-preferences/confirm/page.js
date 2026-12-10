'use client';

// Haarlem pilot Q04: the verification link of a business email permission (no login needed).
import { Suspense } from 'react';
import { ConfirmConsentScreen } from '@/components/consent/ConsentLinkScreens';

export default function ContactConsentConfirmPage() {
  return <Suspense fallback={null}><ConfirmConsentScreen /></Suspense>;
}
