import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { describeGiftsGateError } from '@/lib/errors';

/**
 * Renders a gate 403's message, with a real action attached when there is
 * one — `subscription_inactive` links straight to `/business/activation/plan`
 * (added alongside this), since that's genuinely self-serve. The other two
 * gates (`capability_disabled`, `forbidden`) have no in-app fix a merchant
 * can take themselves, so they get the message only.
 */
export function GateErrorNotice({ error }) {
  const code = error?.response?.data?.error;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-destructive">{describeGiftsGateError(error)}</p>
      {code === 'subscription_inactive' && (
        <Button render={<Link href="/business/activation/plan" />} nativeButton={false} size="sm">
          Choose a plan
        </Button>
      )}
    </div>
  );
}
