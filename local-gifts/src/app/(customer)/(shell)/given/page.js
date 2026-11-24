/**
 * UXUI pack §13 ("My Gifts") — this list route moved to `/my-gifts/given`
 * (folded under the pack's unified 4-tab My Gifts root). Kept as a real
 * redirect, not deleted outright, in case anything still links/bookmarks
 * the old URL. `/given/[instanceId]/...` (detail/cancel/reschedule/resend)
 * are unaffected — only this bare list page moved.
 */
import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/my-gifts/given');
}
