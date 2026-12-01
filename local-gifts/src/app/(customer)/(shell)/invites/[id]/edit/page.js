import { use } from 'react';
import { InviteFlow } from '@/components/invite/InviteFlow';

// Invite V2: edit an invitation in the same editor; saving keeps the same link.
export const metadata = { robots: { index: false, follow: false } };

export default function Page({ params }) {
  const { id } = use(params);
  return <InviteFlow inviteId={id} />;
}
