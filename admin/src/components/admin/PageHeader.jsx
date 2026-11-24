// Small screens: the header stacks (title on top, actions wrapping underneath), uses tighter
// padding and is NOT sticky (a tall sticky header would eat the phone viewport). From `sm` up it
// is the original single-row sticky bar.
export default function PageHeader({ title, description, actions }) {
  return (
    <div className="border-b border-border bg-background px-4 py-3 sm:sticky sm:top-0 sm:z-10 sm:px-6 sm:py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold leading-snug text-charcoal wrap-break-word">{title}</h1>
          {description && (
            <div className="mt-0.5 text-sm text-muted-fg">{description}</div>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">{actions}</div>}
      </div>
    </div>
  );
}
