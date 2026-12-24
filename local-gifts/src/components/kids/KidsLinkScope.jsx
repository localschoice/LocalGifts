'use client';

/**
 * LocalGifts for Kids: keeps navigation inside the Kids world. Reused regular screens contain plain links ('/gift/1', '/discover');
 * a click on such a link inside the Kids world opens its Kids version ('/kids/gift/1') instead (capture phase, before next/link
 * navigates). Links outside the Kids sections (checkout, account, help) are left alone. Screens should still build Kids links
 * themselves (useWorld().href) so the address shown on hover is right; this only guarantees nobody drops out of the world by accident.
 * It also gives the Kids world its own query cache (lib/kids/queryClient.js).
 */
import { useEffect, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toKidsHref } from '@/lib/kids/world';
import { getKidsQueryClient, markLeftKids } from '@/lib/kids/queryClient';
import { hasChildSession } from '@/lib/kids/childSession';
import { useParentGate } from '@/components/kids/ParentGate';

export function KidsLinkScope({ children, className = '', ...rest }) {
  const ref = useRef(null);
  const router = useRouter();
  const [queryClient] = useState(getKidsQueryClient);
  const { request: requestGate } = useParentGate();
  useEffect(() => markLeftKids, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      // Kids phase 2: in child mode every way out of the Kids world (the "Naar LocalGifts" exit, a link to a regular page, an
      // external link or a new tab) opens the parent gate instead. ChildModeGuard also blocks the route itself; this keeps the child
      // on the page with a clear explanation instead of a bounce.
      if (a && hasChildSession() && a.getAttribute('href')) {
        const raw = a.getAttribute('href');
        const external = /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//');
        const target = external ? null : toKidsHref(raw);
        const leaves = a.hasAttribute('data-leave-kids') || external || a.target === '_blank' || !target.split(/[?#]/)[0].startsWith('/kids');
        if (leaves && !raw.startsWith('#')) {
          e.preventDefault();
          e.stopPropagation();
          requestGate({ action: external ? 'external_link' : 'exit' });
          return;
        }
      }
      // data-leave-kids: a deliberate way out of the Kids world ("Naar LocalGifts"), never rewritten.
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.hasAttribute('data-leave-kids')) return;
      const href = a.getAttribute('href');
      const next = toKidsHref(href);
      if (!href || next === href) return;
      e.preventDefault();
      e.stopPropagation();
      router.push(next);
    };
    el.addEventListener('click', onClick, true);
    return () => el.removeEventListener('click', onClick, true);
  }, [router, requestGate]);
  return (
    <QueryClientProvider client={queryClient}>
      <div ref={ref} className={className} {...rest}>{children}</div>
    </QueryClientProvider>
  );
}
