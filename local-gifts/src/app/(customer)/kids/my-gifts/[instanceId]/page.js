'use client';

// LocalGifts for Kids: the regular My Gift detail in the Kids world (phase 1); in child mode the child's assigned Gift without any code
// (phase 2, src/components/kids/child/ChildGiftDetailScreen.jsx). The regular screen never mounts in child mode.
import RegularPage from '@/app/(customer)/my-gifts/[instanceId]/page';
import { ChildModeSwap } from '@/components/kids/child/ChildModeSwap';
import { ChildGiftDetailScreen } from '@/components/kids/child/ChildGiftDetailScreen';

export default function Page() {
  return <ChildModeSwap child={<ChildGiftDetailScreen />}><RegularPage /></ChildModeSwap>;
}
