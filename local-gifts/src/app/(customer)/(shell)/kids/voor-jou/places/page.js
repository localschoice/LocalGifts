'use client';

/** LocalGifts for Kids phase 2: child mode only (see src/components/kids/child/ChildPlacesScreen.jsx); outside child mode -> Kids Voor jou. */
import { ChildOnly } from '@/components/kids/child/ChildShared';
import { ChildPlacesScreen } from '@/components/kids/child/ChildPlacesScreen';

export default function Page() {
  return <ChildOnly><ChildPlacesScreen /></ChildOnly>;
}
