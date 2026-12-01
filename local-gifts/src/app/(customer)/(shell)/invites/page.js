import { MyInvitesScreen } from '@/components/invite/MyInvitesScreen';

// Invite V2: "Mijn uitnodigingen" (organiser, signed in). Personal: never indexed (next.config.mjs + robots.js).
export const metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <MyInvitesScreen />;
}
