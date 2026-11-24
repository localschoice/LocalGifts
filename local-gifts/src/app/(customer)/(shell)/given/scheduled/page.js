/**
 * UXUI pack §13 — moved to `/my-gifts/given/scheduled`. See
 * `/given/page.js`'s own comment for the route-move reasoning.
 */
import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/my-gifts/given/scheduled');
}
