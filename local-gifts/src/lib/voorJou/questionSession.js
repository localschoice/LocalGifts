/**
 * Haarlem pilot "Voor jou" - the browser side of the question rules. Signed-in customers: the server decides (lg_question_events);
 * this file only supplies the session key. Guests: answers stay in this browser session only (sessionStorage, no cross-session
 * identification), with the same one-proactive-question-per-session rule.
 */
const SESSION_KEY = 'lg-vj-session';
const GUEST_KEY = 'lg-vj-guest-questions';

function storage() {
  try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; }
}

/** A random key per browser session; the server counts "one proactive question per session" with it. */
export function questionSessionId() {
  const s = storage();
  if (!s) return null;
  let id = s.getItem(SESSION_KEY);
  if (!id) {
    const raw = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    id = `vj-${raw.replace(/[^A-Za-z0-9-]/g, '')}`.slice(0, 64);
    s.setItem(SESSION_KEY, id);
  }
  return id;
}

function readGuest() {
  try { return JSON.parse(storage()?.getItem(GUEST_KEY) ?? 'null') ?? { shown: null, closed: false }; } catch { return { shown: null, closed: false }; }
}
function writeGuest(v) {
  try { storage()?.setItem(GUEST_KEY, JSON.stringify(v)); } catch { /* storage blocked: the question simply shows again */ }
}

/** Guest pick: the session's one question (Q01 if the mood is unknown, else Q02 if the recipient is unknown), until answered / skipped. */
export function guestQuestion(context) {
  const g = readGuest();
  if (g.closed) return null;
  if (g.shown === 'Q01' && !context.occasion && !context.preference) return 'Q01';
  if (g.shown === 'Q02' && !context.recipient) return 'Q02';
  if (g.shown) return null;
  if (!context.occasion && !context.preference) return 'Q01';
  if (!context.recipient) return 'Q02';
  return null;
}
export function markGuestShown(questionId) {
  const g = readGuest();
  if (!g.shown) writeGuest({ ...g, shown: questionId });
}
export function markGuestClosed() {
  writeGuest({ ...readGuest(), closed: true });
}
