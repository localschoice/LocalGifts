'use client';

/** Likes & Wishlist V3 (1 Dec 2026): Favorites → Wishlist tab (the owner's nine-slot list, Share and Manage). */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { FavoritesHeader } from '@/components/favorites/FavoritesListScreen';
import { WishlistTab } from '@/components/wishlist/WishlistTab';

export default function Page() {
  return (
    <RequireCustomerSession title="your Wishlist">
      <div className="mx-auto w-full max-w-5xl p-4 pb-24">
        <FavoritesHeader active="wishlist" />
        <WishlistTab />
      </div>
    </RequireCustomerSession>
  );
}
