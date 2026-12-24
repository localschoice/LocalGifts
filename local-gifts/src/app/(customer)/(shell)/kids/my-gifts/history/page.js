import { redirect } from 'next/navigation';

// LocalGifts for Kids: like the regular route (no separate tab any more), but staying in the Kids world.
export default function Page() {
  redirect('/kids/my-gifts');
}
