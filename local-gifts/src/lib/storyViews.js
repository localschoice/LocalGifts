/**
 * Ontdek story viewing status (brief 1 Dec 2026, #6.6), kept only on this device (localStorage), no server state.
 *   unviewed / partial: coloured ring; viewed (every current slide seen): plain grey ring, sorted after the others.
 *   A slide counts once it played for at least half its time; a slide skipped earlier does not count.
 *   The status of a story is dropped on the first visit 72 hours after it was completed, and whenever the story's `view_version`
 *   changed (a slide added / replaced, or Admin "Reset now"); new slides therefore also make a story unviewed again.
 * Read through useSyncExternalStore (subscribe / getSnapshot below), so every circle updates when the viewer saves progress.
 */
const KEY = 'lg-story-views-v1';
export const RESET_AFTER_MS = 72 * 60 * 60 * 1000;
const listeners = new Set();

function readRaw() {
  try { return window.localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
function parse(raw) {
  try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function write(state) {
  try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: status simply is not kept */ }
  for (const l of listeners) l();
}

export function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (e) => { if (e.key === KEY) listener(); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); };
}
export const getSnapshot = () => readRaw();
export const getServerSnapshot = () => '';

/** The saved entry of a story when it still applies (same version, not expired), else null. */
function liveEntry(state, story, now) {
  const e = state?.[story.id];
  if (!e || e.v !== story.view_version) return null;
  if (e.done && now - e.done >= RESET_AFTER_MS) return null;
  return e;
}

/** 'unviewed' | 'partial' | 'viewed' for a story ({ id, view_version, posts }) from a snapshot string. */
export function storyStatus(snapshot, story, now = Date.now()) {
  const e = liveEntry(parse(snapshot), story, now);
  const ids = (story.posts ?? []).map((p) => p.id);
  if (!e || !ids.length) return 'unviewed';
  const seen = new Set(e.seen ?? []);
  const count = ids.filter((id) => seen.has(id)).length;
  if (count === ids.length) return 'viewed';
  return count ? 'partial' : 'unviewed';
}

/** Unviewed and partially viewed stories first, then fully viewed ones; Admin order kept within both groups. */
export function sortStories(stories, snapshot, now = Date.now()) {
  const viewed = (s) => storyStatus(snapshot, s, now) === 'viewed';
  return [...stories.filter((s) => !viewed(s)), ...stories.filter(viewed)];
}

/** Records that `postId` of `story` was watched long enough; marks the story completed once every current slide is seen. */
export function markSeen(story, postId, now = Date.now()) {
  const state = parse(readRaw());
  const e = liveEntry(state, story, now) ?? { v: story.view_version, seen: [], done: null };
  if (e.seen.includes(postId) && e.done) return;
  const seen = [...new Set([...e.seen, postId])];
  const ids = (story.posts ?? []).map((p) => p.id);
  const complete = ids.length > 0 && ids.every((id) => seen.includes(id));
  state[story.id] = { v: story.view_version, seen, done: complete ? e.done ?? now : null };
  write(state);
}
