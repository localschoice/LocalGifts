/**
 * TASK 8 — real finding while wiring Give's scroll-position restore
 * (spec §9): `(customer)/(shell)/layout.js` puts the actual scrolling
 * region on a NESTED `<div className="flex-1 overflow-y-auto">` around
 * `{children}`, not on `window`/`document` — every shell-scoped screen
 * (Discover included) scrolls that div, not the window. A naive
 * `window.scrollY`/`window.scrollTo` implementation silently does nothing
 * useful there (confirmed live: a scroll listener on `window` never fired
 * during a real scroll inside the shell). No other screen in this app has
 * needed scroll-position capture/restore before now (checked), so this
 * generic "find the actual scrollable ancestor" helper didn't exist yet —
 * added here rather than hardcoding a fragile selector tied to the shell
 * layout's own current markup, so this keeps working if that markup changes.
 */
export function findScrollContainer(element) {
  let node = element?.parentElement;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    // Deliberately NOT also requiring `scrollHeight > clientHeight` here —
    // at listener-setup time the container may not have overflowed yet
    // (e.g. still showing the loading skeleton, shorter than the real
    // content about to replace it), which would wrongly skip the real
    // scroll container before it's even had a chance to need scrolling.
    if (/(auto|scroll)/.test(style.overflowY)) return node;
    node = node.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}
