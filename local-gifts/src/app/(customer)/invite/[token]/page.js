import { InviteGuestScreen } from '@/components/invite/InviteGuestScreen';
import { fetchPublicInvite } from './fetchInvite';

/**
 * Invite V2: the public invitation (no account). The link preview (WhatsApp and others read Open Graph) shows the card design
 * (opengraph-image.js, 1200 x 630), the title and the organiser. Never indexed (also X-Robots-Tag in next.config.mjs and robots.js);
 * the token is not passed on as a referrer.
 */
export async function generateMetadata({ params }) {
  const { token } = await params;
  const inv = await fetchPublicInvite(token);
  const en = inv?.locale === 'en';
  const title = inv?.title ? `${inv.title} · LocalGifts` : 'LocalGifts';
  const description = inv
    ? inv.lifecycle === 'cancelled'
      ? (en ? 'This invitation has been cancelled.' : 'Deze uitnodiging is geannuleerd.')
      : inv.sender_name
        ? (en ? `You’re invited by ${inv.sender_name}` : `Je bent uitgenodigd door ${inv.sender_name}`)
        : (en ? 'You’re invited!' : 'Je bent uitgenodigd!')
    : 'LocalGifts';
  return {
    title,
    description,
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
    openGraph: { title, description, type: 'website', siteName: 'LocalGifts', locale: en ? 'en_GB' : 'nl_NL' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default function InvitePage() {
  return <InviteGuestScreen />;
}
