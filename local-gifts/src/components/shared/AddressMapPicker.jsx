'use client';

/**
 * Direct user request (2026-09-07): the business self-registration form's
 * address field should be picked on a real Leaflet map (search + a real
 * marker), saving the full address text AND coordinates.
 *
 * The real implementation (AddressMapPickerMap.jsx) is loaded via
 * `next/dynamic({ ssr: false })` — Leaflet touches `window` at import
 * time and cannot be server-rendered, even inside a 'use client' file
 * (App Router still renders Client Components on the server for the
 * initial HTML unless explicitly opted out of SSR like this).
 *
 * @param {{ value: { address: string, lat: number|null, lng: number|null }, onChange: (next: object) => void }} props
 */
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

const AddressMapPickerMap = dynamic(() => import('./AddressMapPickerMap'), {
  ssr: false,
  loading: () => (
    <div className="space-y-2">
      <Skeleton className="h-10 w-full rounded-md" />
      <Skeleton className="h-48 w-full rounded-lg" />
    </div>
  ),
});

export function AddressMapPicker(props) {
  return <AddressMapPickerMap {...props} />;
}
