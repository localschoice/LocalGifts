import { InviteManageScreen } from '@/components/invite/InviteManageScreen';

// Invite V2: "Mijn uitnodiging" - totals, responses (organiser only), edit, share, cancel.
export const metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <InviteManageScreen />;
}
