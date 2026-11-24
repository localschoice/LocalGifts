/**
 * TASK 32 — shared error-state component (§16). One consistent look for a
 * failed-to-load state across the app, instead of each screen inventing
 * its own inline markup. Optional `onRetry` renders a real retry button
 * only where a screen has a real refetch to hand it (e.g. `refetch` from
 * `useQuery`) — omit it for a dead-end state (an unrecoverable 404) where
 * retrying the same request would just fail again.
 */
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ErrorState({ title = 'Something went wrong', message = 'Please try again later.', onRetry }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-destructive/10">
        <AlertCircle className="size-8 text-destructive" />
      </div>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  );
}
