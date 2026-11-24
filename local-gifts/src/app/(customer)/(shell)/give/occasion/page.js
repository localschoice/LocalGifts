/**
 * give/occasion - retired by #52 Give 2.0 (the goal and wish step replaces the occasion step). Old links and bookmarks land
 * on the new first step instead of a dead page.
 */
import { redirect } from 'next/navigation';

export default function GiveOccasionPage() {
  redirect('/give/goal');
}
