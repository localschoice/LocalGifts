// LocalGifts Selected · Haarlem 30: sends queued Partnerteam notices for new replies (with retry). Run every 5 minutes.
import { deliverSelectedNotifications } from '../services/lg.selected.service.js';

export async function sendSelectedNotifications() {
  return deliverSelectedNotifications({ limit: 20 });
}
