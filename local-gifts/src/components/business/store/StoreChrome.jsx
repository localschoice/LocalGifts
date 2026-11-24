'use client';

/** Small pieces shared by the A4 merchant screens. */
import { useState } from 'react';
import { Check, Clock, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export function Crumb({ children }) {
  return <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{children}</p>;
}

export function Card({ className = '', children, ...rest }) {
  return <section className={`rounded-2xl border border-border bg-card p-4 shadow-sm ${className}`} {...rest}>{children}</section>;
}

const STATUS_STYLE = {
  neutral: 'bg-muted text-muted-foreground',
  warning: 'bg-amber-100 text-amber-800',
  success: 'bg-emerald-100 text-emerald-800',
  info: 'bg-sky-100 text-sky-800',
};

export function StatusPill({ tone = 'neutral', children }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[tone]}`}>{children}</span>;
}

/** A live business's change is waiting for Admin: what the merchant is looking at is not what customers see yet. */
export function ReviewNote({ children, ...rest }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900" {...rest}>
      <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function SaveBar({ children }) {
  return <div className="mt-auto space-y-2 border-t border-border bg-background p-4">{children}</div>;
}

export function PrimaryButton({ busy, children, ...props }) {
  return (
    <Button className="h-12 w-full rounded-xl text-[15px] font-bold" disabled={busy || props.disabled} {...props}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </Button>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm font-medium text-destructive">{children}</p>;
}

export function SavedNote({ show }) {
  const { t } = useBusinessLocalization();
  if (!show) return null;
  return <p role="status" className="flex items-center justify-center gap-1.5 text-sm font-semibold text-emerald-700"><Check className="size-4" aria-hidden="true" /> {t('A4.common.saved', 'Saved')}</p>;
}

/** A two-step delete: the first click asks, nothing is removed until the second. */
export function ConfirmButton({ label, question, onConfirm, busy, className = '', children }) {
  const { t } = useBusinessLocalization();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <button type="button" onClick={() => setAsking(true)} aria-label={label} className={className}>{children ?? label}</button>;
  }
  return (
    <span role="alertdialog" aria-label={question} className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold text-navy">
      {question}
      <button type="button" autoFocus disabled={busy} onClick={async () => { await onConfirm(); setAsking(false); }} className="rounded-lg bg-destructive px-2.5 py-1.5 text-white disabled:opacity-50">{label}</button>
      <button type="button" onClick={() => setAsking(false)} className="rounded-lg border border-border px-2.5 py-1.5">{t('A4.common.cancel', 'Cancel')}</button>
    </span>
  );
}
