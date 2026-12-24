'use client';

/** LocalGifts for Kids phase 2: child mode only (see src/components/kids/child/ChildWishesScreen.jsx); outside child mode -> Kids Voor jou. */
import { ChildOnly } from '@/components/kids/child/ChildShared';
import { ChildWishesScreen } from '@/components/kids/child/ChildWishesScreen';

export default function Page() {
  return <ChildOnly><ChildWishesScreen /></ChildOnly>;
}
