'use client';

/**
 * The shell's outer frame. In the Kids world (/kids) it carries `theme-kids` (globals.css): orange accent tokens for the
 * whole shell (header, page, bottom nav), the regular world keeps its red unchanged.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { consumeLeftKids } from '@/lib/kids/queryClient';
import { isKidsPath } from '@/lib/kids/world';
import { KidsLinkScope } from '@/components/kids/KidsLinkScope';

export function WorldFrame({ children }) {
  const kids = isKidsPath(usePathname());
  const queryClient = useQueryClient();
  useEffect(() => {
    // Back from the Kids world: refresh what is on screen (account data may have changed in Kids, which has its own cache).
    if (!kids && consumeLeftKids()) queryClient.invalidateQueries();
  }, [kids, queryClient]);
  if (kids) {
    // Kids: links into regular sections are opened in their Kids version (KidsLinkScope), so the visitor stays in the world.
    return <KidsLinkScope className="theme-kids flex h-dvh flex-col overflow-hidden" data-world="kids">{children}</KidsLinkScope>;
  }
  return (
    <div className="flex h-dvh flex-col overflow-hidden" data-world="regular">
      {children}
    </div>
  );
}
