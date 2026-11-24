/**
 * UXUI pack §13 ("My Gifts") — the old merged "Used" tab is replaced by the
 * real History tab (used/expired/cancelled, across all three roles —
 * `/my-gifts/history`), not a 1:1 rename: History also includes terminal
 * Given/received-elsewhere Gifts "Used" never did. Kept as a redirect for
 * anything still linking the old URL.
 */
import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/my-gifts');
}
