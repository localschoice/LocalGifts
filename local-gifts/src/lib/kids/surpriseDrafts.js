/**
 * LocalGifts for Kids phase 1: "Bewaar voor later" on a Gift (client decision 10 Dec, point 6). Until child profiles exist (phase 2)
 * a prepared surprise is a temporary draft on this device only (brief 1.2: a child may prepare a local draft without uploading personal
 * data). It holds the Gift id, the chosen amount and when it was saved; nothing personal, nothing sent to the server. One draft per Gift
 * (saving again only refreshes it), newest first, at most 20.
 */
const KEY = 'lg-kids-surprise-drafts';
const MAX = 20;

export function readSurpriseDrafts() {
  if (typeof window === 'undefined') return [];
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((d) => d && typeof d.gift_id === 'string') : [];
  } catch {
    return [];
  }
}

/** Saves (or refreshes) the draft for a Gift. Returns false when the browser blocks storage. */
export function saveSurpriseDraft({ giftId, amountCents = null }) {
  if (typeof window === 'undefined' || !giftId) return false;
  const next = [
    { gift_id: giftId, amount_cents: Number.isInteger(amountCents) ? amountCents : null, saved_at: new Date().toISOString() },
    ...readSurpriseDrafts().filter((d) => d.gift_id !== giftId),
  ].slice(0, MAX);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function removeSurpriseDraft(giftId) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(readSurpriseDrafts().filter((d) => d.gift_id !== giftId)));
  } catch { /* storage blocked */ }
}
