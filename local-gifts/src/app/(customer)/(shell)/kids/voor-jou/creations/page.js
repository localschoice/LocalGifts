'use client';

/** LocalGifts for Kids phase 2: child mode only (see src/components/kids/child/ChildCreationsScreen.jsx); outside child mode -> Kids Voor jou. */
import { ChildOnly } from '@/components/kids/child/ChildShared';
import { ChildCreationsScreen } from '@/components/kids/child/ChildCreationsScreen';

export default function Page() {
  return <ChildOnly><ChildCreationsScreen /></ChildOnly>;
}
