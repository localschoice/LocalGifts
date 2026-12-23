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

export function KidsLinkScope({ children, className = '', ...rest }) {
  const ref = useRef(null);
  const router = useRouter();
  const [queryClient] = useState(getKidsQueryClient);
  useEffect(() => markLeftKids, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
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
  }, [router]);
  return (
    <QueryClientProvider client={queryClient}>
      <div ref={ref} className={className} {...rest}>{children}</div>
    </QueryClientProvider>
  );
}
