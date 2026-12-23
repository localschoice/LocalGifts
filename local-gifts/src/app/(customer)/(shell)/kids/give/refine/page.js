// LocalGifts for Kids (Phase 1): a retired Give step; like the regular one it opens the first current step, but inside the Kids world.
import { redirect } from 'next/navigation';

export default function KidsRetiredGiveStepPage() {
  redirect('/kids/give/wish');
}
