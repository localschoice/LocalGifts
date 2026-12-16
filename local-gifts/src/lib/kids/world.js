/**
 * LocalGifts for Kids (Phase 0): the Kids world lives under /kids inside the same customer shell.
 * The world is a context, never an authorisation: the server decides what a Kids page may show.
 */
export const KIDS_HOME = '/kids';
/** Placeholder hero until the client supplies the Kids visuals (swap the file, the path stays). */
export const KIDS_HERO_IMAGE = '/kids/hero-placeholder.jpg';

export function isKidsPath(pathname) {
  return pathname === KIDS_HOME || Boolean(pathname?.startsWith(`${KIDS_HOME}/`));
}
