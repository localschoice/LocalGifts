import { cn } from '@/lib/utils';

/** Base skeleton block — a pulsing muted rectangle, the building block for every loading state in the app. */
export function Skeleton({ className, ...props }) {
  return <div className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />;
}
