'use client';

/**
 * LocalGifts for Kids: which world the current screen is in, and helpers so a reused screen stays in it.
 *   kids: boolean · href(path): the same link inside the current world · apiParams: extra query params for catalogue requests
 *   · regularPath: the regular route this screen corresponds to (for code that branches on the regular path).
 */
import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { isKidsPath, toKidsHref, toRegularPath, KIDS_API_PARAMS } from '@/lib/kids/world';

export function useWorld() {
  const pathname = usePathname() ?? '';
  return useMemo(() => {
    const kids = isKidsPath(pathname);
    return {
      kids,
      world: kids ? 'kids' : 'regular',
      href: (path) => (kids ? toKidsHref(path) : path),
      apiParams: kids ? KIDS_API_PARAMS : {},
      regularPath: toRegularPath(pathname),
    };
  }, [pathname]);
}
