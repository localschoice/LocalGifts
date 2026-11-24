'use client';

/**
 * CustomerStubPage — TASK 22, Part 2. The customer app's own stub renderer.
 * Originally rendered the real matching mock image inline; changed on
 * direct request to a plain "Coming soon" placeholder instead — matching
 * the merchant app's own StubPage posture (icon + route key + caption, no
 * embedded mock) exactly. Real content (Phase 2+ tasks) replaces this
 * file's usage per-route, not this component itself.
 *
 * `guestAccessible={false}` routes wrap their stub in
 * RequireCustomerSession — the exact same auth boundary the real page
 * will need later, already correctly enforced even at the stub stage.
 */
import { PackageOpen } from 'lucide-react';
import { RequireCustomerSession } from './RequireCustomerSession';

function StubBody({ routeKey, title, otherScreens }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-accent">
        <PackageOpen className="size-7 text-primary" />
      </div>
      <p className="text-xs text-muted-foreground">route: {routeKey}</p>
      <p className="max-w-xs text-sm text-muted-foreground">{title}, coming soon.</p>
      {otherScreens?.length > 0 && (
        <p className="max-w-xs text-xs text-muted-foreground">
          Also covers: {otherScreens.map((s) => `${s.screenId} ${s.routeKey}`).join(', ')}, same URL, rendered by real data once built (Phase 2+).
        </p>
      )}
    </div>
  );
}

export function CustomerStubPage({ routeKey, title, mock, guestAccessible, otherScreens }) {
  const body = <StubBody routeKey={routeKey} title={title} otherScreens={otherScreens} />;

  if (guestAccessible) return body;

  return <RequireCustomerSession title={title}>{body}</RequireCustomerSession>;
}
