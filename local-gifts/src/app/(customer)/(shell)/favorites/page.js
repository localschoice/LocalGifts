'use client';

/**
 * TASK 29 — Favorites, Gifts tab (screen 028). Real content, replacing
 * the auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { FavoritesListScreen } from '@/components/favorites/FavoritesListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your saved Gifts">
      <FavoritesListScreen type="gift" />
    </RequireCustomerSession>
  );
}
