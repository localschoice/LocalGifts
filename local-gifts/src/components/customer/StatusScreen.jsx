'use client';

/**
 * The exception-screen layout of the mock pack (#52, screens "No fitting gift", "We are checking your payment", "Payment failed",
 * "Video not added", "Cannot open this gift", "Already used", "Expired", "Already saved"): big title, a centred soft circle holding an
 * outlined info icon, one paragraph of message, a small muted note, and a primary action pinned toward the bottom with an optional
 * text link under it. One component so all of those states look the same.
 *
 * Phone: the mock's single column. Desktop (`lg`+): two columns, the big icon circle on the left and the title, message, note and
 * actions on the right, vertically centred in the page.
 *
 * `icon` defaults to the outlined "i"; pass any lucide icon (or a node) to change it. `actions` is an array of
 * { label, onClick | href, variant: 'primary' | 'link', testId }. `aboveNav` leaves room for the fixed bottom tab bar when the screen is
 * shown inside the tab shell. `showLanguage={false}` hides the header's NL | EN switch when the page already floats its own.
 */
import Link from 'next/link';
import { Info } from 'lucide-react';
import { FlowHeader } from '@/components/customer/FlowHeader';

export function StatusScreen({ title, message, note, icon: Icon = Info, actions = [], onBack, children, testId, aboveNav = false, showLanguage = true, logoHref }) {
  return (
    <div className={`mx-auto flex w-full max-w-lg flex-col lg:max-w-5xl ${aboveNav ? 'min-h-[calc(100dvh-5rem)]' : 'min-h-dvh'}`} data-testid={testId}>
      <FlowHeader onBack={onBack} showLanguage={showLanguage} logoHref={logoHref} />
      <div className="flex flex-1 flex-col px-6 pb-8 pt-4 lg:my-auto lg:grid lg:flex-none lg:grid-cols-2 lg:content-center lg:gap-x-24 lg:px-10 lg:pb-24 lg:pt-8">
        <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy lg:col-start-2 lg:row-start-1 lg:text-5xl">{title}</h1>
        <div className="flex flex-1 flex-col items-center justify-center py-8 lg:col-start-1 lg:row-span-5 lg:row-start-1 lg:flex-none lg:py-0">
          <span className="flex size-44 items-center justify-center rounded-full bg-muted lg:size-80" aria-hidden="true">
            <Icon className="size-20 text-primary lg:size-36" strokeWidth={1.3} />
          </span>
        </div>
        <p className="text-lg leading-snug text-foreground lg:col-start-2 lg:mt-6 lg:text-xl">{message}</p>
        {note && <p className="mt-10 text-sm leading-snug text-muted-foreground lg:col-start-2 lg:mt-4">{note}</p>}
        {children && <div className="lg:col-start-2">{children}</div>}
        <div className="mt-8 flex flex-col items-stretch gap-3 lg:col-start-2 lg:mt-10 lg:max-w-sm">
          {actions.map((a) => {
            const cls = a.variant === 'link'
              ? 'min-h-11 text-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
              : 'flex h-14 items-center justify-center rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
            return a.href ? (
              <Link key={a.label} href={a.href} className={`${cls} ${a.variant === 'link' ? 'flex items-center justify-center' : ''}`} data-testid={a.testId}>{a.label}</Link>
            ) : (
              <button key={a.label} type="button" onClick={a.onClick} className={cls} data-testid={a.testId}>{a.label}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
