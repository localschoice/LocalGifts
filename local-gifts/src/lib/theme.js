// Light / Dark theme for the consumer app (client brief "Header, navigation & logos", 27 Nov 2026).
// The choice is saved per browser (localStorage) and applied as the `dark` class on <html>. Default: light.
// Only the consumer app follows it: the business app, the public website pages and the Gift Reveal keep their own (light) design.

export const THEME_STORAGE_KEY = 'lg-theme';
export const THEMES = ['light', 'dark'];

// Path prefixes that always render light.
export const LIGHT_ONLY_PREFIXES = [
  '/business', // Business Center + the business sales page
  '/about', '/how-it-works', '/contact', '/coming-soon', '/early-access', // public website pages
  // (/suggest-a-local-favourite follows the theme since its 30 Nov 2026 redesign: dark mode is part of that brief)
  '/gifts/reveal', '/reveal-share', '/demo-reveal', '/cards', // Gift Reveal and LG Card art
];

export function isThemeablePath(pathname) {
  const p = String(pathname || '/');
  if (p === '/') return false; // the website phase decides what "/" is (sales page or the intro); both are designed light
  return !LIGHT_ONLY_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

export function readStoredTheme() {
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    return THEMES.includes(v) ? v : 'light';
  } catch {
    return 'light';
  }
}

// Runs in <head> before the first paint, so a dark page never flashes light (and the other way round).
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var p=location.pathname;var l=${JSON.stringify(LIGHT_ONLY_PREFIXES)};var ok=p!=='/'&&!l.some(function(x){return p===x||p.indexOf(x+'/')===0;});if(t==='dark'&&ok){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}})();`;
