'use client';

/**
 * Step 3 of Zelf ontvangen / Receive Yourself (checkout brief 02, 30 Nov 2026, section 5.1 and the page 5 mock-up), shown by PaymentScreen
 * between the selected Gift and the buyer's details:
 *   1. "Zelf ontvangen" confirmation (Wijzigen = back to the Gift page, where Cadeau versturen can be chosen instead);
 *   2. the optional Gift Reveal: without one, the pitch + example preview + "Gift Reveal toevoegen" (opens Step 2, the existing occasion +
 *      message editor, which returns here); with one, a short summary + Bekijken / Bewerken / Verwijderen and the name + email of the person
 *      who gets the Reveal by email (implementation notes: collected here, on Step 3).
 * The buyer keeps the Gift: the Reveal recipient only ever gets the Reveal-only link (no QR code, Gift code or ownership). There is no
 * separate "Persoonlijke kaart" tile.
 * Self Receive checkout V3 (3 Dec 2026): block 2 is now the optional Invitation (`invitationSlot`, SelfReceiveInvitation). The Gift Reveal
 * block below is only kept for a checkout that already has a Personal card Gift Reveal from before V3 (`invitationSlot` null).
 */
import { useCallback, useState } from 'react';
import { User, Gift, Play, Plus, Eye, Pencil, Trash2, Mail, Video, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ExampleRevealVideo } from './ExampleRevealVideo';

const card = 'rounded-2xl border border-border bg-card p-4 shadow-xs';
const iconBox = 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary';
const actionBtn = 'inline-flex min-h-11 flex-auto items-center whitespace-nowrap justify-center gap-1.5 rounded-xl border px-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function SelfReceiveReview({
  t, hasReveal, occasionLabel, frontLine, message, hasVideo,
  onChangePurchase, onAdd, onPreview, onEdit, onRemove, removing = false, adding = false,
  revealName, revealEmail, onRevealName, onRevealEmail, onRevealBlur, errors = {}, invitationSlot = null,
}) {
  const [video, setVideo] = useState(false);
  const closeVideo = useCallback(() => setVideo(false), []);
  const fieldIcon = 'pointer-events-none absolute left-4 top-1/2 size-4.5 -translate-y-1/2 text-navy/50';
  const inputCls = 'h-12 rounded-2xl bg-background px-4 pl-11 text-base';

  return (
    <div className="space-y-4" data-testid="self-review">
      {/* 1. Zelf ontvangen */}
      <section className={cn(card, 'flex items-center gap-3.5')} data-testid="self-confirm">
        <span className={iconBox} aria-hidden="true"><User className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-navy">{t('srv.self_title', 'Receive it yourself')}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t('srv.self_body', 'You receive the Gift in your account after payment.')}</p>
        </div>
        <button type="button" onClick={onChangePurchase} className="min-h-11 shrink-0 rounded px-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="self-confirm-change">
          {t('srv.change', 'Change')}
        </button>
      </section>

      {/* 2. V3: the optional Invitation; a checkout with an older Personal card Gift Reveal keeps the Gift Reveal block */}
      {invitationSlot}
      {!invitationSlot && <section className={card} data-testid="self-reveal" data-state={hasReveal ? 'added' : 'empty'}>
        <div className="flex items-start gap-3.5">
          <span className={iconBox} aria-hidden="true"><Gift className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-navy">
              {t('srv.reveal_title', 'Gift Reveal')}
              <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', hasReveal ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-accent text-primary')} data-testid="self-reveal-badge">
                {hasReveal ? t('srv.added', 'Added') : t('srv.optional', 'Optional')}
              </span>
            </p>
            {hasReveal ? (
              <div className="mt-1 space-y-0.5 text-[13px] leading-snug text-muted-foreground" data-testid="self-reveal-summary">
                {occasionLabel && <p className="font-semibold text-navy/80">{occasionLabel}</p>}
                {frontLine && <p className="truncate">“{frontLine}”</p>}
                {message && <p className="line-clamp-2 whitespace-pre-wrap">{message}</p>}
                {hasVideo && <p className="inline-flex items-center gap-1"><Video className="size-3.5" aria-hidden="true" />{t('srv.with_video', 'With video message')}</p>}
              </div>
            ) : (
              <>
                <p className="mt-1 text-[13px] leading-snug text-navy/75">{t('srv.reveal_pitch', 'Surprising someone or enjoying it together? Add a personal Gift Reveal.')}</p>
                <button type="button" onClick={() => setVideo(true)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-[13px] font-bold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="self-reveal-example">
                  <span className="flex size-5 items-center justify-center rounded-full border border-primary"><Play className="size-2.5 fill-current" aria-hidden="true" /></span>
                  {t('srv.example', 'View example')}
                </button>
              </>
            )}
          </div>
          {!hasReveal && (
            <button type="button" onClick={() => setVideo(true)} aria-label={t('srv.example_aria', 'Play the example Gift Reveal')} className="relative h-[74px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-[#f7efe9] shadow-sm ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-[360px]:w-[104px]" data-testid="self-reveal-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element -- small local illustration */}
              <img src="/reveal/guided-gift.jpg" alt="" className="size-full object-cover" />
              <span className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/75 text-white"><Play className="size-3 fill-current" aria-hidden="true" /></span>
            </button>
          )}
        </div>

        {hasReveal ? (
          <>
            {/* wraps onto a second row when the three labels do not fit (phones, long NL labels) */}
            <div className="mt-3 flex flex-wrap gap-2" data-testid="self-reveal-actions">
              <button type="button" onClick={onPreview} className={cn(actionBtn, 'border-primary/30 text-primary hover:bg-accent')} data-testid="self-reveal-preview"><Eye className="size-4" aria-hidden="true" />{t('srv.preview', 'Preview')}</button>
              <button type="button" onClick={onEdit} className={cn(actionBtn, 'border-border text-navy hover:bg-muted/50')} data-testid="self-reveal-edit"><Pencil className="size-4" aria-hidden="true" />{t('srv.edit', 'Edit')}</button>
              <button type="button" onClick={onRemove} disabled={removing} className={cn(actionBtn, 'border-border text-navy hover:bg-muted/50 disabled:opacity-60')} data-testid="self-reveal-remove">
                {removing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
                {removing ? t('srv.removing', 'Removing…') : t('srv.remove', 'Remove')}
              </button>
            </div>

            <div className="mt-4 space-y-3 border-t border-border pt-4" data-testid="self-reveal-recipient">
              <p className="text-[14px] font-bold text-navy">{t('srv.to_title', 'Who receives the Gift Reveal?')}</p>
              <div className="space-y-1.5">
                <label htmlFor="revealRecipientName" className="text-[13px] font-bold text-navy">{t('srv.to_name', 'Name')} <span className="text-destructive">*</span></label>
                <div className="relative">
                  <User className={fieldIcon} aria-hidden="true" />
                  <Input id="revealRecipientName" value={revealName} maxLength={80} autoComplete="off" onChange={(e) => onRevealName(e.target.value)} onBlur={onRevealBlur} placeholder={t('srv.to_name_placeholder', 'e.g. Mum or Alex')} aria-invalid={!!errors.name || undefined} className={inputCls} />
                </div>
                <div aria-live="polite">{errors.name && <p className="text-xs font-medium text-destructive" data-testid="self-reveal-name-error">{errors.name}</p>}</div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="revealRecipientEmail" className="text-[13px] font-bold text-navy">{t('srv.to_email', 'Email address')} <span className="text-destructive">*</span></label>
                <div className="relative">
                  <Mail className={fieldIcon} aria-hidden="true" />
                  <Input id="revealRecipientEmail" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={revealEmail} onChange={(e) => onRevealEmail(e.target.value)} onBlur={onRevealBlur} placeholder={t('srv.to_email_placeholder', 'name@email.com')} aria-invalid={!!errors.email || undefined} className={inputCls} />
                </div>
                <div aria-live="polite">{errors.email && <p className="text-xs font-medium text-destructive" data-testid="self-reveal-email-error">{errors.email}</p>}</div>
              </div>
              <p className="text-[12.5px] leading-snug text-muted-foreground" data-testid="self-reveal-hint">{t('srv.to_hint', 'We only email the Gift Reveal, right after payment. The Gift itself, with its QR code and code, stays with you.')}</p>
              {errors.save && <p role="alert" className="text-xs font-medium text-destructive">{errors.save}</p>}
            </div>
          </>
        ) : (
          <button type="button" onClick={onAdd} disabled={adding} className="mx-auto mt-3 flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-xl border-2 border-primary/80 bg-card px-4 text-[15px] font-bold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60" data-testid="self-reveal-add">
            {adding ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4.5" aria-hidden="true" />}
            {t('srv.add', 'Add Gift Reveal')}
          </button>
        )}
      </section>}
      {video && <ExampleRevealVideo onClose={closeVideo} t={t} />}
    </div>
  );
}
