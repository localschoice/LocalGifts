import { InviteFlow } from '@/components/invite/InviteFlow';

// Invite V2: "Uitnodiging maken" - moment, editor (1/2 Voorkant, 2/2 Uitnodiging), preview, share.
export const metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <InviteFlow />;
}
