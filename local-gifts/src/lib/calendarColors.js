/**
 * Review-doc item 7 ("Gift Calendar") — direct user request: when a date has
 * multiple events, give them different colors. Hash-based (not
 * `Math.random()`) so a given event keeps the SAME color across renders/
 * reloads — a truly random color would flicker to a new one on every
 * remount, which reads as a bug, not the "different colors" effect asked for.
 */
// `ringStrong` is a separate literal entry (not derived via a runtime
// string replace on `ring`) so Tailwind's JIT content scanner — which
// greps source files for literal class-name text, not runtime values —
// actually generates the CSS for it. A `color.ring.replace('/20', '/40')`
// at a call site would silently produce a class that was never generated.
const PALETTE = [
  { dot: 'bg-rose-500', text: 'text-rose-600', bg: 'bg-rose-500/10', ring: 'ring-rose-500/20', ringStrong: 'ring-rose-500/40' },
  { dot: 'bg-amber-500', text: 'text-amber-600', bg: 'bg-amber-500/10', ring: 'ring-amber-500/20', ringStrong: 'ring-amber-500/40' },
  { dot: 'bg-emerald-500', text: 'text-emerald-600', bg: 'bg-emerald-500/10', ring: 'ring-emerald-500/20', ringStrong: 'ring-emerald-500/40' },
  { dot: 'bg-sky-500', text: 'text-sky-600', bg: 'bg-sky-500/10', ring: 'ring-sky-500/20', ringStrong: 'ring-sky-500/40' },
  { dot: 'bg-violet-500', text: 'text-violet-600', bg: 'bg-violet-500/10', ring: 'ring-violet-500/20', ringStrong: 'ring-violet-500/40' },
  { dot: 'bg-fuchsia-500', text: 'text-fuchsia-600', bg: 'bg-fuchsia-500/10', ring: 'ring-fuchsia-500/20', ringStrong: 'ring-fuchsia-500/40' },
  { dot: 'bg-orange-500', text: 'text-orange-600', bg: 'bg-orange-500/10', ring: 'ring-orange-500/20', ringStrong: 'ring-orange-500/40' },
];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** @param {{type: string, id: string|number}} moment */
export function colorForMoment(moment) {
  const key = `${moment.type}:${moment.id}`;
  return PALETTE[hashString(key) % PALETTE.length];
}
