// LocalGifts Selected · Haarlem 30: sends queued Partnerteam notices for new replies (with retry). Run every 5 minutes.
import { deliverSelectedNotifications, eraseInactiveContacts } from '../services/lg.selected.service.js';
import { refreshSelectedRegistry } from '../services/lg.selected.businesses.service.js';

export async function sendSelectedNotifications() {
  await refreshSelectedRegistry(); // added / edited businesses (migration 283)
  return deliverSelectedNotifications({ limit: 20 });
}

// Client 29 Dec 2026: prospect contact details erased 90 days after the last meaningful interaction. Run daily.
export async function eraseSelectedContacts() {
  await refreshSelectedRegistry();
  return eraseInactiveContacts();
}
