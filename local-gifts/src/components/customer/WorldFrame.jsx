'use client';

/**
 * The shell's outer frame. In the Kids world (/kids) it carries `theme-kids` (globals.css): orange accent tokens for the
 * whole shell (header, page, bottom nav), the regular world keeps its red unchanged.
 */
import { usePathname } from 'next/navigation';
import { isKidsPath } from '@/lib/kids/world';

export function WorldFrame({ children }) {
  const kids = isKidsPath(usePathname());
  return (
    <div className={`flex h-dvh flex-col overflow-hidden${kids ? ' theme-kids' : ''}`} data-world={kids ? 'kids' : 'regular'}>
      {children}
    </div>
  );
}
