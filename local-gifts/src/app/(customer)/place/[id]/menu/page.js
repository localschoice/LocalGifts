import { redirect } from 'next/navigation';

// Menu & Prices is now the fourth tab of the Store Page (client review
// 2023-10-26); keep old links working.
export default async function PlaceMenuRedirect({ params }) {
  const { id } = await params;
  redirect(`/place/${id}?tab=menu`);
}
