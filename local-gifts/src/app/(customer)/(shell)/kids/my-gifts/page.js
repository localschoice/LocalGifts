'use client';

// LocalGifts for Kids: guests and adults get the regular My Gifts screen in the Kids world (phase 1); child mode shows only the Gifts
// assigned to the child (phase 2, src/components/kids/child/ChildMyGiftsScreen.jsx). The regular screen never mounts in child mode.
import RegularPage from '@/app/(customer)/(shell)/my-gifts/page';
import { ChildModeSwap } from '@/components/kids/child/ChildModeSwap';
import { ChildMyGiftsScreen } from '@/components/kids/child/ChildMyGiftsScreen';

export default function Page() {
  return <ChildModeSwap child={<ChildMyGiftsScreen />}><RegularPage /></ChildModeSwap>;
}
