'use client';

// LocalGifts for Kids: the regular screen in the Kids world (phase 1). It uses the adult's own Gifts, so in child mode (phase 2) it never
// mounts and the child goes to their own My Gifts.
import RegularPage from '@/app/(customer)/my-gifts/[instanceId]/resolution/page';
import { NotInChildMode } from '@/components/kids/child/ChildShared';

export default function Page() {
  return <NotInChildMode><RegularPage /></NotInChildMode>;
}
