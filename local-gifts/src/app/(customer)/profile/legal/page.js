import { LegalScreen } from '@/components/profile/LegalScreen';

// Review #14 - "Privacy & terms". Public pages behind it are guest-accessible,
// so this list is too.
export default function Page() {
  return <LegalScreen />;
}
