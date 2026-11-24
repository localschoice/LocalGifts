import { PackageOpen } from 'lucide-react';
import { PageHeader } from './PageHeader';

/**
 * Minimal placeholder for a route this task builds only the skeleton for
 * (routing/shell/auth-gating). Real content is later Phase 4 tasks' scope.
 *
 * Styled to match the mockup's own "empty state" pattern (Shared States ·
 * EN: "No Gifts yet", "No sales yet" — centered icon, bold navy heading,
 * muted description) rather than plain unstyled text — every future page
 * that replaces a stub inherits this same header/typography/spacing
 * template via PageHeader, not a one-off layout.
 */
export function StubPage({ title, routeKey, description, backHref }) {
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={title} backHref={backHref} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-accent">
          <PackageOpen className="size-7 text-primary" />
        </div>
        <p className="text-xs text-muted-foreground">route: {routeKey}</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {description || `${title}, coming in a later task.`}
        </p>
      </div>
    </div>
  );
}
