'use client';

/**
 * TASK 29 — Favorites, Places tab (screen 029). Real content, replacing
 * the auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { FavoritesListScreen } from '@/components/favorites/FavoritesListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your saved Places">
      <FavoritesListScreen type="location" />
    </RequireCustomerSession>
  );
}
