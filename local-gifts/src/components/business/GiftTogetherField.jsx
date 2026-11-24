'use client';

/**
 * Gift Wrapped "Together" question on the Create/Edit Gift form. (This file used to hold the "What is this Gift for?" wishes/goals
 * picker too - removed 27 Oct 2026: businesses give no matching input any more, Admin classifies Gifts.)
 */
import { useController } from 'react-hook-form';
import { Check } from 'lucide-react';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const chip = (on, disabled) =>
  `flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${on ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-muted/70'} ${disabled ? 'opacity-40' : ''}`;

export function GiftTogetherField({ control }) {
  const { t } = useBusinessLocalization();
  // Gift Wrapped 2.0: Together eligibility (react-hook-form fields togetherEligible / togetherTerms*)
  const eligible = useController({ name: 'togetherEligible', control });
  const termsNl = useController({ name: 'togetherTermsNl', control });
  const termsEn = useController({ name: 'togetherTermsEn', control });

  return (
    <div className="space-y-3 rounded-2xl bg-muted/70 p-4" data-testid="gift-together-field">
      {/* Gift Wrapped 2.0: can the giver enjoy this Gift together with the recipient? Unknown keeps Together switched off for buyers. */}
      <div className="space-y-1.5" data-testid="gift-together">
        <p className="text-[13px] font-semibold text-navy">{t('gifts.create.details.togetherTitle', 'Can the giver enjoy it together with the recipient?')}</p>
        <p className="text-xs text-muted-foreground">{t('gifts.create.details.togetherHint', 'Choose Yes only if the Gift itself lets both people take part (for example one table for both of you). A Gift for two, or a high value, is not enough. If you are not sure, leave Unknown.')}</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('gifts.create.details.togetherTitle', 'Can the giver enjoy it together with the recipient?')}>
          {[['yes', t('gifts.create.details.togetherYes', 'Yes')], ['no', t('gifts.create.details.togetherNo', 'No')], ['unknown', t('gifts.create.details.togetherUnknown', 'Not sure')]].map(([value, label]) => {
            const on = (eligible.field.value ?? 'unknown') === value;
            return (
              <button key={value} type="button" role="radio" aria-checked={on} onClick={() => eligible.field.onChange(value)} className={chip(on, false)} data-testid={`gift-together-${value}`}>
                {on && <Check className="size-3" aria-hidden="true" />}
                {label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="gift-together-verify-note">{t('gifts.create.details.togetherVerifyNote', 'LocalGifts verifies Together before it is offered to buyers. Not sure? Leave it as it is - we will check.')}</p>
        {eligible.field.value === 'yes' && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-navy">
              {t('gifts.create.details.togetherTermsEn', 'Extra terms (English, optional)')}
              <input value={termsEn.field.value ?? ''} onChange={termsEn.field.onChange} maxLength={500} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal" placeholder={t('gifts.create.details.togetherTermsPh', 'e.g. Both of you must be present')} />
            </label>
            <label className="space-y-1 text-xs font-medium text-navy">
              {t('gifts.create.details.togetherTermsNl', 'Extra terms (Dutch, optional)')}
              <input value={termsNl.field.value ?? ''} onChange={termsNl.field.onChange} maxLength={500} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal" />
            </label>
          </div>
        )}
      </div>

    </div>
  );
}
