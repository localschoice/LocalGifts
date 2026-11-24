import { redirect } from 'next/navigation';

/**
 * access.sign_in — TASK 24 (Unified Login) retired this as a real,
 * second login page per direct user request ("there should not be a
 * separate business login page"). Kept as a plain redirect, not deleted
 * outright, so an old bookmark/link to /business/sign-in still lands
 * signed-in visitors correctly rather than 404ing — same one-line
 * redirect-page pattern already used by src/app/business/page.js.
 *
 * The real unified sign-in form now lives at /sign-in
 * (src/app/(customer)/sign-in/page.js) — `?next=/business` tells it where
 * to land a real business account after sign-in (see that page's own
 * header comment for the full role-routing logic).
 */
export default function RetiredBusinessSignInPage() {
  redirect('/sign-in?next=/business');
}
