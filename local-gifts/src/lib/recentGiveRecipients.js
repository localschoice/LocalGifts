/**
 * Give — Step 1 ("For who?", UXUI pack §3 mock screen 2) "Kies iemand uit
 * je lijst" quick-pick list. No saved-recipients directory exists anywhere
 * in this backend (confirmed before building this — no `recipients` table/
 * service, only `PersonaliseScreen.jsx`'s own free-text name/email fields
 * post-purchase). Rather than inventing a new backend table/CRUD endpoint
 * for this, this is a plain `localStorage`-backed "recently used" list —
 * deliberately `localStorage`, not `giveStore.js`'s `sessionStorage` (this
 * is a genuine returning-visitor convenience, the same reasoning
 * `locationStore.js` documents for its own `localStorage` choice, not a
 * mid-session draft).
 *
 * Each entry is only ever added by a real completed Give session (see
 * `GiveRecipientScreen.jsx`), never fabricated. Capped at 6, newest first,
 * de-duplicated by name+email.
 */

const STORAGE_KEY = 'lg-give-recent-recipients';
const MAX_ENTRIES = 6;

function safeParse(json) {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getRecentGiveRecipients() {
  if (typeof window === 'undefined') return [];
  try {
    return safeParse(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return []; // private-browsing/storage-blocked — never breaks the screen, just no quick-picks
  }
}

export function addRecentGiveRecipient({ name, email }) {
  if (typeof window === 'undefined' || !name?.trim()) return;
  try {
    const existing = getRecentGiveRecipients();
    const key = (r) => `${r.name.trim().toLowerCase()}|${(r.email || '').trim().toLowerCase()}`;
    const entry = { id: key({ name, email }), name: name.trim(), email: (email || '').trim() };
    const deduped = existing.filter((r) => key(r) !== key(entry));
    const next = [entry, ...deduped].slice(0, MAX_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage blocked/full — non-fatal, this is a convenience list only
  }
}
