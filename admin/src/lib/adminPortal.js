// Shared helper for every cross-page link inside a page/component that's
// reused by BOTH the classic /admin shell and the /lg-admin (LocalGifts-
// only) portal. Direct user report: hardcoded `/admin/...` links inside
// reused pages/components were bouncing an /lg-admin visitor straight out
// into the classic LC-chrome shell — a real loophole, not just a visual
// nit. Every such link should be built from `getAdminBasePath(pathname)`
// instead of a literal `/admin` prefix, so navigation never leaves the
// portal the admin is actually in.
export function getAdminBasePath(pathname) {
  return pathname?.startsWith("/lg-admin") ? "/lg-admin" : "/admin";
}
