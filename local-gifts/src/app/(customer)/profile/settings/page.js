import { redirect } from 'next/navigation';

/**
 * Review #14 - the standalone Settings page was removed in the Profile
 * redesign: Language is a row on Profile, and Notifications / Gift reminders
 * moved to Preferences. Old links and bookmarks land there.
 */
export default function Page() {
  redirect('/profile/preferences');
}
