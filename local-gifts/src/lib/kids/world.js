/**
 * LocalGifts for Kids: the Kids world lives under /kids inside the same customer app (Phase 0 Home, Phase 1 Discover / Give /
 * My Gifts / Voor jou / Gift / Store). The world is a context, never an authorisation: the server decides what a Kids page may show
 * (`world=kids` on every catalogue request). Regular paths map 1:1 onto Kids paths, so the existing screens are reused as they are.
 */
export const KIDS_HOME = '/kids';
/** Placeholder hero until the client supplies the Kids visuals (swap the file, the path stays). */
export const KIDS_HERO_IMAGE = '/kids/hero-placeholder.jpg';

/** Regular sections that exist in the Kids world (same screen, Kids context). Anything else (checkout, account, ...) stays regular. */
export const KIDS_SECTIONS = ['/discover', '/give', '/my-gifts', '/voor-jou', '/gift', '/place', '/collections'];

export function isKidsPath(pathname) {
  return pathname === KIDS_HOME || Boolean(pathname?.startsWith(`${KIDS_HOME}/`));
}

const pathOnly = (href) => String(href ?? '').split(/[?#]/)[0];
const inSection = (p) => KIDS_SECTIONS.some((s) => p === s || p.startsWith(`${s}/`));

/** A regular href as it is reached inside the Kids world ('/home' -> '/kids', '/gift/1' -> '/kids/gift/1'); others unchanged. */
export function toKidsHref(href) {
  if (typeof href !== 'string' || !href.startsWith('/') || isKidsPath(pathOnly(href))) return href;
  const p = pathOnly(href);
  if (p === '/home' || p === '/') return KIDS_HOME + href.slice(p.length);
  return inSection(p) ? `${KIDS_HOME}${href}` : href;
}

/** The regular equivalent of a Kids path ('/kids' -> '/home', '/kids/gift/1' -> '/gift/1'). */
export function toRegularPath(pathname) {
  if (!isKidsPath(pathname)) return pathname;
  return pathname === KIDS_HOME ? '/home' : pathname.slice(KIDS_HOME.length);
}

/** `href` for the world `pathname` is in. */
export function worldHref(pathname, href) {
  return isKidsPath(pathname) ? toKidsHref(href) : href;
}

/** Query params every catalogue request in the Kids world carries (server-side filter, migration 270). */
export const KIDS_API_PARAMS = Object.freeze({ world: 'kids' });
