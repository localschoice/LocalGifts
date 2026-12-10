/**
 * Ontdek story viewing status (brief 1 Dec 2026, #6.6; timing per client decision 10 Dec 2026), kept only on this device
 * (localStorage), no server state.
 *   unviewed / partial: coloured ring. Once every current slide is seen the story is grey at once ('viewed'), sorted after the others.
 *   The clock is the device time the story became fully viewed (`done`, saved with the story); partial views have no clock.
 *     18 h after completion: 'faded' (grey ring shown faded, after the viewed ones);
 *     24 h: 'removed' from the row (the collection page and its links keep working, only the circle is left out);
 *     36 h: the status is dropped, so the story is unviewed and back in the row with its colour.
 *   Evaluated on page view / viewer close (no background process), like the old 72-hour rule it replaces.
 *   A slide counts once it played for at least half its time; a slide skipped earlier does not count.
 *   The status is also dropped whenever the story's `view_version` changed (a slide added / replaced, or Admin "Reset now").
 * Read through useSyncExternalStore (subscribe / getSnapshot below), so every circle updates when the viewer saves progress.
 */
const KEY = 'lg-story-views-v1';
const HOUR = 60 * 60 * 1000;
export const FADE_AFTER_MS = 18 * HOUR;
export const REMOVE_AFTER_MS = 24 * HOUR;
export const RESET_AFTER_MS = 36 * HOUR;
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

/** 'unviewed' | 'partial' | 'viewed' | 'faded' | 'removed' for a story ({ id, view_version, posts }) from a snapshot string. */
export function storyStatus(snapshot, story, now = Date.now()) {
  const e = liveEntry(parse(snapshot), story, now);
  const ids = (story.posts ?? []).map((p) => p.id);
  if (!e || !ids.length) return 'unviewed';
  const seen = new Set(e.seen ?? []);
  const count = ids.filter((id) => seen.has(id)).length;
  if (count === ids.length) {
    const age = e.done ? now - e.done : 0;
    if (age >= REMOVE_AFTER_MS) return 'removed';
    return age >= FADE_AFTER_MS ? 'faded' : 'viewed';
  }
  return count ? 'partial' : 'unviewed';
}

/** Statuses drawn with the plain grey ring. */
export const isGrey = (status) => status === 'viewed' || status === 'faded';

/**
 * The active row: unviewed and partially viewed stories first, then viewed, then faded ones (Admin order kept within each group);
 * removed stories are left out.
 */
export function sortStories(stories, snapshot, now = Date.now()) {
  const rank = { unviewed: 0, partial: 0, viewed: 1, faded: 2 };
  return stories
    .map((s, i) => ({ s, i, r: rank[storyStatus(snapshot, s, now)] }))
    .filter((x) => x.r !== undefined)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.s);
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
