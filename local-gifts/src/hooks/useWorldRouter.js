'use client';

/**
 * The Next router, kept inside the current world: in the Kids world push / replace / prefetch of a regular path ('/give/review') go to
 * its Kids version ('/kids/give/review'), so a reused screen's own navigation never drops the visitor out of Kids. In the regular world
 * this is exactly useRouter().
 */
import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useWorld } from '@/hooks/useWorld';

export function useWorldRouter() {
  const router = useRouter();
  const { kids, href } = useWorld();
  return useMemo(() => {
    if (!kids) return router;
    return {
      ...router,
      push: (path, opts) => router.push(href(path), opts),
      replace: (path, opts) => router.replace(href(path), opts),
      prefetch: (path, opts) => router.prefetch(href(path), opts),
    };
  }, [router, kids, href]);
}
