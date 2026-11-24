'use client';

/**
 * LocalGifts 1.0 section 6 + A1 - the buyer's card editor on Personalise: pick a moment and one of its cards (or any other card), change the front text,
 * subtitle and message, reset to the card's default text after confirming. Purely controlled: the parent owns the form state, this only renders and
 * calls `onChange(patch)`. Picking another card never touches the Gift or the price.
 */
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftCardFront } from '@/components/giftcard/GiftCardFront';
import { CARD_MESSAGE_MAX, CARD_SENDER_MAX, CARD_SUBTITLE_MAX, CARD_TITLE_MAX, localized, orderCardsForMoment } from '@/lib/giftCards';

const fieldLabel = 'text-[13px] font-normal text-muted-foreground';
const inputCls = 'h-12 rounded-2xl bg-background px-4 text-base';

function CardChoice({ tpl, on, onPick, locale }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={() => onPick(tpl.id)}
      data-testid={`giftcard-pick-${tpl.code}`}
      className={cn('w-[88px] shrink-0 rounded-2xl p-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'bg-accent ring-2 ring-primary' : 'ring-1 ring-black/5 hover:bg-muted/50')}
    >
      <GiftCardFront theme={tpl.theme} title={localized(tpl, 'title', locale)} artVersion={tpl.art_version} code={tpl.code} thumb className="pointer-events-none" />
      <span className={cn('mt-1.5 block truncate text-[11px] leading-tight', on ? 'font-bold text-primary' : 'font-medium text-navy')}>{localized(tpl, 'label', locale)}</span>
    </button>
  );
}

export function GiftCardEditor({ templates, moments = [], activeMoment = null, form, suggestion, onChange, onPickTemplate, onPickMoment, onReset, otherLangEdited = false, messageError, locale }) {
  const { t } = useLocalization();
  const [confirmReset, setConfirmReset] = useState(false);
  const selectedId = form.cardTemplateId;
  const { top, rest } = orderCardsForMoment(templates, activeMoment);
  const selected = templates.find((tpl) => tpl.id === selectedId) ?? suggestion?.template;
  const subtitleAllowed = selected?.subtitle_allowed !== false;
  const defaultSubtitle = subtitleAllowed ? (suggestion?.subtitle ?? '') : '';
  const edited = !!suggestion && (form.cardTitle !== suggestion.title || form.cardSubtitle !== defaultSubtitle || form.personalMessage !== suggestion.message);
  const chip = (key, label, on, onClick) => (
    <button key={key} type="button" aria-pressed={on} onClick={onClick} data-testid={`giftcard-moment-${key}`} className={cn('min-h-10 shrink-0 rounded-full border px-3.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary bg-accent text-primary' : 'border-border bg-background text-navy hover:bg-muted/50')}>{label}</button>
  );
  return (
    <section aria-labelledby="giftcard-editor-h" className="space-y-4" data-testid="giftcard-editor">
      <h3 id="giftcard-editor-h" className="text-base font-bold text-navy">{t('giftcard.choose_title', 'Choose your card')}</h3>

      {moments.length > 0 && (
        <div className="space-y-1.5">
          <p id="giftcard-moment-h" className={fieldLabel}>{t('giftcard.moment_label', 'What is the moment?')}</p>
          <div role="group" aria-labelledby="giftcard-moment-h" className="-mx-6 flex gap-2 overflow-x-auto px-6 py-1 lg:-mx-2 lg:px-2" data-testid="giftcard-moments">
            {chip('all', t('giftcard.all_cards', 'All cards'), !activeMoment, () => onPickMoment?.(null))}
            {moments.map((m) => chip(m.key, localized(m, 'label', locale), activeMoment?.key === m.key, () => onPickMoment?.(m)))}
          </div>
        </div>
      )}

      <div role="radiogroup" aria-label={t('giftcard.choose_title', 'Choose your card')} className="-mx-6 flex gap-3 overflow-x-auto px-6 py-2 lg:-mx-2 lg:px-2" data-testid="giftcard-picker">
        {top.map((tpl) => <CardChoice key={tpl.id} tpl={tpl} on={tpl.id === selectedId} onPick={onPickTemplate} locale={locale} />)}
        {top.length > 0 && <span aria-hidden="true" className="w-px shrink-0 self-stretch bg-border" data-testid="giftcard-picker-divider" />}
        {rest.map((tpl) => <CardChoice key={tpl.id} tpl={tpl} on={tpl.id === selectedId} onPick={onPickTemplate} locale={locale} />)}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="cardTitle" className={fieldLabel}>{t('giftcard.title_label', 'Card title')}</label>
          <span className="text-xs text-muted-foreground" aria-live="polite">{form.cardTitle.length}/{CARD_TITLE_MAX}</span>
        </div>
        <Input id="cardTitle" value={form.cardTitle} maxLength={CARD_TITLE_MAX} onChange={(e) => onChange({ cardTitle: e.target.value, titleAuto: false })} placeholder={suggestion?.title ?? ''} className={inputCls} />
      </div>

      {subtitleAllowed && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="cardSubtitle" className={fieldLabel}>{t('giftcard.subtitle_label', 'Subtitle (optional)')}</label>
            <span className="text-xs text-muted-foreground" aria-live="polite">{form.cardSubtitle.length}/{CARD_SUBTITLE_MAX}</span>
          </div>
          <Input id="cardSubtitle" value={form.cardSubtitle} maxLength={CARD_SUBTITLE_MAX} onChange={(e) => onChange({ cardSubtitle: e.target.value, subtitleAuto: false })} placeholder={suggestion?.subtitle ?? ''} className={inputCls} />
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="personalMessage" className={fieldLabel}>{t('giftcard.message_label', 'Personal message')}</label>
          <span className="text-xs text-muted-foreground" aria-live="polite">{form.personalMessage.length}/{CARD_MESSAGE_MAX}</span>
        </div>
        <Textarea
          id="personalMessage"
          maxLength={CARD_MESSAGE_MAX}
          value={form.personalMessage}
          onChange={(e) => onChange({ personalMessage: e.target.value, messageAuto: false })}
          rows={5}
          aria-invalid={!!messageError || undefined}
          aria-describedby={messageError ? 'cardMessageError' : undefined}
          placeholder={t('checkout.personalise.message_placeholder', 'Write a message to make your gift extra special…')}
          className="resize-none rounded-2xl bg-background px-4 py-3 text-base placeholder:text-muted-foreground/60"
        />
        <div aria-live="polite">{messageError && <p id="cardMessageError" className="text-xs font-medium text-destructive" data-testid="giftcard-message-error">{messageError}</p>}</div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cardSender" className={fieldLabel}>{t('giftcard.sender_label', 'Your name on the card')}</label>
        <Input id="cardSender" value={form.senderName} maxLength={CARD_SENDER_MAX} onChange={(e) => onChange({ senderName: e.target.value, senderTouched: true })} placeholder={t('wrapped.sender_name', 'Your name')} className={inputCls} />
      </div>

      {edited && !confirmReset && (
        <button type="button" onClick={() => setConfirmReset(true)} data-testid="giftcard-reset" className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t('giftcard.reset', 'Reset to default text')}
        </button>
      )}
      {edited && confirmReset && (
        <div role="alertdialog" aria-labelledby="giftcard-reset-q" className="space-y-2 rounded-2xl border border-border bg-muted/40 p-3" data-testid="giftcard-reset-confirm">
          <p id="giftcard-reset-q" className="text-sm text-navy">{t('giftcard.reset_confirm', 'Replace your text on this card with the default text?')}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" data-testid="giftcard-reset-yes" onClick={() => { onReset?.(); setConfirmReset(false); }}>{t('giftcard.reset_yes', 'Yes, reset')}</Button>
            <Button type="button" size="sm" variant="outline" data-testid="giftcard-reset-no" onClick={() => setConfirmReset(false)}>{t('giftcard.reset_no', 'Keep my text')}</Button>
          </div>
        </div>
      )}
      {otherLangEdited && <p className="text-xs text-muted-foreground" data-testid="giftcard-other-lang">{t('giftcard.other_language_kept', 'Your text in the other language is kept. Switch back to see it.')}</p>}
    </section>
  );
}
