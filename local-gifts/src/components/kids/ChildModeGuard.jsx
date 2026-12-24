'use client';

/**
 * LocalGifts for Kids phase 2: while this device is in child mode (a child-session token is stored, lib/kids/childSession.js), only the
 * Kids world (/kids/**) may render. Any other route (direct URL, browser back, a bookmark, a new tab, the business app) is replaced
 * with /kids and its content is never shown. Leaving child mode is only possible through the parent gate (components/kids/ParentGate.jsx),
 * whose adult sign-in lives inside the gate sheet itself, so no other sign-in route needs to stay reachable.
 * Mounted in the root layout so it covers every route of the app. useChildMode() also checks the token with the server and clears it
 * once it has expired or been revoked (the device is then an ordinary guest again).
 */
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useChildMode } from '@/hooks/useChildMode';
import { isKidsPath, KIDS_HOME } from '@/lib/kids/world';

export function isAllowedInChildMode(pathname) {
  return isKidsPath(pathname);
}

export function ChildModeGuard({ children }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { active } = useChildMode();
  const blocked = active && !isAllowedInChildMode(pathname);

  useEffect(() => {
    if (blocked) router.replace(KIDS_HOME);
  }, [blocked, router]);

  if (blocked) {
    return <div className="theme-kids min-h-dvh bg-background" data-testid="child-mode-redirect" aria-busy="true" />;
  }
  return children;
}
