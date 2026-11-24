import { redirect } from 'next/navigation';

/** My Gifts brief 10 Nov 2026: there is no separate History tab; past Gifts are under each tab's "All" / "Used" filter. */
export default function Page() {
  redirect('/my-gifts');
}
