/**
 * give/what-you-know - retired (27 Oct 2026, "Simplified gift mapping"): the old multi-step Give wizard is replaced by Occasion -> Preferences -> Gifts
 * (/give/wish). Old links and bookmarks land on the first step instead of a dead page.
 */
import { redirect } from 'next/navigation';

export default function GivewhatyouknowRetiredPage() {
  redirect('/give/wish');
}
