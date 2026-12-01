import { SharedWishlistScreen } from '@/components/wishlist/SharedWishlistScreen';

/**
 * Likes & Wishlist V3 (1 Dec 2026): the public, anonymous shared Wishlist. Never indexed (also X-Robots-Tag in next.config.mjs and
 * robots.js); the link preview stays generic (no name, no Gifts); the token is not sent on as a referrer.
 */
export const metadata = {
  title: 'Wishlist · LocalGifts',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
  openGraph: { title: 'Wishlist · LocalGifts', description: 'LocalGifts' },
};

export default function SharedWishlistPage() {
  return <SharedWishlistScreen />;
}
