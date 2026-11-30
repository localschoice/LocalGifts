'use client';

/**
 * The Store Page information card (ONE MASTER 13 Nov 2026 §08): white card, subtle border, rounded corners, a light-red icon tile with a red
 * line icon, title + one-line subtitle and a chevron. Shared by the Store Page panels (PlaceInfoPanels) and the Gift page blocks (Gift Page
 * refinement V2, 25 Nov 2026), so both pages draw exactly the same header. Opening a panel only adds its body below the header: the header
 * itself keeps the same size open or closed.
 *
 * InfoPanel     an independent accordion (closed / open is the caller's state, several may be open at once).
 * InfoLinkCard  the same card as a direct link, with a right-facing chevron and no body.
 *
 * variant="flat" (Gift page refinement, 30 Nov 2026): the same header without card, border, shadow or icon tile: a small red line icon, the
 * title (subtitle only where given) and the chevron. The caller draws the subtle dividers between the rows (one flat section).
 */
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';

function HeaderContent({ icon: Icon, title, sub, trailing, tileClass = 'bg-accent text-primary', flat = false }) {
  return (
    <>
      {flat
        ? <span className="flex w-6 shrink-0 items-center justify-center text-primary" data-panel-icon=""><Icon className="size-5" strokeWidth={1.8} aria-hidden="true" /></span>
        : <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tileClass}`} data-panel-tile=""><Icon className="size-5" aria-hidden="true" /></span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-tight text-navy">{title}</span>
        {sub ? <span className="block text-xs text-muted-foreground" data-panel-sub="">{sub}</span> : null}
      </span>
      {trailing}
    </>
  );
}

/**
 * @param props.id           panel id (used for the element ids)
 * @param props.idPrefix     element id / test id prefix, 'place-panel' for the Store Page
 * @param props.testId       override for the section's data-testid (default `${idPrefix}-${id}`)
 * @param props.bodyTestId   override for the body's data-testid (default `${idPrefix}-${id}-body`)
 * @param props.tileClass    icon tile colours (default light red tile, red icon)
 */
export function InfoPanel({ id, idPrefix = 'place-panel', testId, bodyTestId, icon, title, sub, open, onToggle, children, tileClass, variant = 'card' }) {
  const base = `${idPrefix}-${id}`;
  const flat = variant === 'flat';
  return (
    <section id={base} className={flat ? 'scroll-mt-28' : 'scroll-mt-28 overflow-hidden rounded-2xl border border-border bg-card shadow-xs'} data-testid={testId ?? base} data-info-panel={id} data-variant={variant}>
      <h3>
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={open}
          aria-controls={`${base}-body`}
          className={`flex w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${flat ? 'min-h-12 px-1 py-2.5' : 'px-3.5 py-3'}`}
          data-info-panel-header=""
        >
          <HeaderContent icon={icon} title={title} sub={sub} tileClass={tileClass} flat={flat} trailing={<ChevronDown className={`size-5 shrink-0 text-navy transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />} />
        </button>
      </h3>
      {open && <div id={`${base}-body`} className={`space-y-1.5 ${flat ? 'px-1 pb-3' : 'px-3.5 pb-3.5'}`} data-testid={bodyTestId ?? `${base}-body`}>{children}</div>}
    </section>
  );
}

export function InfoLinkCard({ href, icon, title, sub, testId, variant = 'card' }) {
  const flat = variant === 'flat';
  return (
    <Link
      href={href}
      className={`group flex items-center gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${flat ? 'min-h-12 px-1 py-2.5 hover:text-primary focus-visible:ring-inset' : 'rounded-2xl border border-border bg-card px-3.5 py-3 shadow-xs hover:bg-muted/40'}`}
      data-testid={testId}
      data-info-panel-header=""
      data-variant={variant}
    >
      <HeaderContent icon={icon} title={title} sub={sub} flat={flat} trailing={<ChevronRight className="size-5 shrink-0 text-navy transition-transform group-hover:translate-x-0.5" aria-hidden="true" />} />
    </Link>
  );
}
