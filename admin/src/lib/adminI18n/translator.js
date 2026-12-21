/**
 * Screen translator for the LG admin portal. Walks the DOM, swaps text nodes / a few attributes for their Dutch
 * equivalent (exact phrase match, then the pattern rules), remembers the original so English can be restored, and
 * keeps watching for anything React renders afterwards (dialogs, tabs, data arriving).
 *
 * Only nodeValue / attribute strings are touched - never the element tree - so React's own updates keep working;
 * when React rewrites a node it is simply translated again.
 */
import { NL, NL_PATTERNS } from "./dictionary.nl";

const ATTRS = ["placeholder", "title", "aria-label", "alt"];
// SELECT/OPTION: Radix keeps a hidden native <select> in sync with its value; rewriting its option text makes it
// fire a change with an empty value, which wiped the chosen category / voucher value in Dutch.
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA", "SVG", "PATH", "SELECT", "OPTION"]);
const originals = new WeakMap(); // Text node -> { original, translated }
const attrOriginals = new WeakMap(); // Element -> { attr: { original, translated } }

export function translateString(raw) {
  if (!raw) return raw;
  const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = m[2].replace(/\s+/g, " ");
  if (!core || !/[A-Za-z]/.test(core)) return raw;
  let out = Object.prototype.hasOwnProperty.call(NL, core) ? NL[core] : undefined;
  if (out === undefined) {
    for (const [re, fn] of NL_PATTERNS) {
      const mm = core.match(re);
      if (mm) { out = typeof fn === "function" ? fn(...mm.slice(1)) : core.replace(re, fn); break; }
    }
  }
  if (out === undefined || out === core) return raw;
  return m[1] + out + m[3];
}

function skipped(el) {
  for (let n = el; n; n = n.parentElement) {
    if (SKIP_TAGS.has(String(n.tagName).toUpperCase()) || n.hasAttribute?.("data-no-translate") || n.isContentEditable) return true;
  }
  return false;
}

function translateTextNode(node) {
  if (!node.parentElement || skipped(node.parentElement)) return;
  const current = node.nodeValue;
  const known = originals.get(node);
  // React rewrote the node since we touched it -> the new text is the new original.
  const base = known && known.translated === current ? known.original : current;
  const next = translateString(base);
  if (next !== current) { originals.set(node, { original: base, translated: next }); node.nodeValue = next; }
  else if (known && known.translated !== current) originals.delete(node);
}

function translateAttrs(el) {
  // a textarea's own placeholder is UI text; only its typed content is skipped (handled via text nodes)
  if (el.parentElement ? skipped(el.parentElement) : false) return;
  if (el.hasAttribute("data-no-translate") || el.isContentEditable) return;
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    const rec = attrOriginals.get(el)?.[a];
    const base = rec && rec.translated === cur ? rec.original : cur;
    const next = translateString(base);
    if (next !== cur) {
      const map = attrOriginals.get(el) ?? {};
      map[a] = { original: base, translated: next };
      attrOriginals.set(el, map);
      el.setAttribute(a, next);
    }
  }
}

function walk(root) {
  if (root.nodeType === 3) { translateTextNode(root); return; }
  if (root.nodeType !== 1 || skipped(root)) return;
  translateAttrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) translateTextNode(n);
    else translateAttrs(n);
    n = tw.nextNode();
  }
}

function restoreAll() {
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) {
      const rec = originals.get(n);
      if (rec && n.nodeValue === rec.translated) n.nodeValue = rec.original;
      originals.delete(n);
    } else {
      const map = attrOriginals.get(n);
      if (map) {
        for (const [a, rec] of Object.entries(map)) if (n.getAttribute(a) === rec.translated) n.setAttribute(a, rec.original);
        attrOriginals.delete(n);
      }
    }
    n = tw.nextNode();
  }
}

const OPTS = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS };

/** Starts (nl) or clears (en) translation; returns a cleanup function. */
export function startTranslating(locale) {
  if (typeof document === "undefined") return () => {};
  if (locale !== "nl") { restoreAll(); return () => {}; }
  walk(document.body);
  let queued = new Set();
  let scheduled = false;
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "childList") m.addedNodes.forEach((n) => queued.add(n));
      else queued.add(m.target);
    }
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        const batch = queued;
        queued = new Set();
        obs.disconnect();
        batch.forEach((n) => { if (n.isConnected) walk(n); });
        obs.observe(document.body, OPTS);
      });
    }
  });
  obs.observe(document.body, OPTS);
  return () => obs.disconnect();
}
