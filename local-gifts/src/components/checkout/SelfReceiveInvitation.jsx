'use client';

/**
 * Self Receive checkout V3 (client brief, 3 Dec 2026): the optional Invitation on Step 3 of Zelf ontvangen, kept visually secondary to the
 * payment action.
 *   empty  "Iemand uitnodigen?" + the cream Invitation envelope with the red LG wax seal + "Bekijk voorbeeld" + "+ Uitnodiging maken".
 *          The envelope and the link open the same sample invitation preview.
 *   saved  the buyer's own invitation (envelope = its preview) with Bekijken / Bewerken / Verwijderen.
 * The Gift stays the buyer's; the invitation is shared after payment through the existing invitation sharing (My invitations).
 */
import { Eye, Pencil, Trash2, Loader2, CalendarDays, MapPin, Users } from 'lucide-react';
import { RevealEnvelope } from '@/components/reveal/envelope/RevealEnvelope';
import { formatDate } from '@/lib/invite/model';
import { cn } from '@/lib/utils';

const card = 'rounded-2xl border border-border bg-card p-4 shadow-xs';
const actionBtn = 'inline-flex min-h-11 flex-auto items-center whitespace-nowrap justify-center gap-1.5 rounded-xl border px-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** The closed Invitation envelope as a small button (the same artwork the guest sees first). */
function EnvelopeThumb({ locale, sender, onClick, label, testId }) {
  return (
    <span className="relative block h-[60px] w-[92px] shrink-0 min-[360px]:h-[66px] min-[360px]:w-[100px]" data-testid={`${testId}-wrap`}>
      <RevealEnvelope variant="invitation" locale={locale} sender={sender} onClick={onClick} ariaLabel={label} testId={testId} />
    </span>
  );
}

export function SelfReceiveInvitation({ t, locale, draft = null, senderName = '', onExample, onCreate, onPreview, onEdit, onRemove, creating = false, removing = false, error = null }) {
  if (!draft) {
    return (
      <section className={card} data-testid="self-invite" data-state="empty">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-extrabold leading-snug text-navy" data-testid="self-invite-title">{t('srv3.title', 'Want to invite someone?')}</h2>
            <p className="mt-1 text-[14px] leading-snug text-navy/80" data-testid="self-invite-body">{t('srv3.body', 'The Gift stays yours. After payment, you can share the invitation.')}</p>
          </div>
          <EnvelopeThumb locale={locale} sender={null} onClick={onExample} label={t('srv3.example_aria', 'View an example invitation')} testId="self-invite-envelope" />
        </div>
        <button type="button" onClick={onExample} className="mt-1 inline-flex min-h-11 items-center text-[14px] font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="self-invite-example">
          {t('srv3.example', 'View example')}
        </button>
        <button type="button" onClick={onCreate} disabled={creating} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-primary/80 bg-card px-4 text-[15px] font-bold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60" data-testid="self-invite-create">
          {creating && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {t('srv3.create', '+ Create invitation')}
        </button>
      </section>
    );
  }

  const front = draft.front.lines.map((l) => l.text).filter(Boolean).join(' ').trim();
  const when = [draft.event_date ? formatDate(draft.event_date, locale) : '', draft.start_time || ''].filter(Boolean).join(' · ');
  const where = draft.place_name || draft.address || '';
  return (
    <section className={card} data-testid="self-invite" data-state="saved">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-extrabold leading-snug text-navy">{t('srv3.saved_title', 'Your invitation')}</h2>
          <div className="mt-1 space-y-0.5 text-[13px] leading-snug text-muted-foreground" data-testid="self-invite-summary">
            <p className="truncate font-semibold text-navy/85" data-testid="self-invite-name">{draft.title || t('gi.pay.untitled', 'Your invitation')}</p>
            {front && <p className="truncate">“{front}”</p>}
            {when && <p className="flex items-center gap-1 truncate"><CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />{when}</p>}
            {where && <p className="flex items-center gap-1 truncate"><MapPin className="size-3.5 shrink-0" aria-hidden="true" />{where}</p>}
            {draft.rsvp_enabled && <p className="flex items-center gap-1" data-testid="self-invite-rsvp"><Users className="size-3.5 shrink-0" aria-hidden="true" />{t('srv3.rsvp', 'With RSVP')}</p>}
          </div>
        </div>
        <EnvelopeThumb locale={locale} sender={draft.sender_name || senderName} onClick={onPreview} label={t('srv3.open_aria', 'View your invitation')} testId="self-invite-envelope" />
      </div>
      <p className="mt-2 text-[12.5px] leading-snug text-muted-foreground">{t('srv3.saved_body', 'After payment, you can share it. The Gift stays yours.')}</p>
      <div className="mt-3 flex flex-wrap gap-2" data-testid="self-invite-actions">
        <button type="button" onClick={onPreview} className={cn(actionBtn, 'border-primary/30 text-primary hover:bg-accent')} data-testid="self-invite-preview"><Eye className="size-4" aria-hidden="true" />{t('srv.preview', 'Preview')}</button>
        <button type="button" onClick={onEdit} className={cn(actionBtn, 'border-border text-navy hover:bg-muted/50')} data-testid="self-invite-edit"><Pencil className="size-4" aria-hidden="true" />{t('srv.edit', 'Edit')}</button>
        <button type="button" onClick={onRemove} disabled={removing} className={cn(actionBtn, 'border-border text-navy hover:bg-muted/50 disabled:opacity-60')} data-testid="self-invite-remove">
          {removing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
          {removing ? t('srv.removing', 'Removing…') : t('srv.remove', 'Remove')}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{error}</p>}
    </section>
  );
}
