'use client';

/** Give Home V15 occasion page (/give/occasions/kerst, /verjaardag, /bedankje, ...). See components/give/OccasionPageScreen.jsx. */
import { useParams } from 'next/navigation';
import { OccasionPageScreen } from '@/components/give/OccasionPageScreen';

export default function OccasionPage() {
  const { key } = useParams();
  return <OccasionPageScreen key={key} occasionKey={String(key ?? '').toLowerCase()} />;
}
