'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarClock, Users, Hash, Tag, Clock, FileText, Settings2, Info, Check, ChevronDown, Minus, Plus, X, ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { GiftMakerLeaveGuard } from '@/components/business/GiftMakerLeaveGuard';
import { Input } from '@/components/ui/input';
import { DatePickerRow } from '@/components/shared/SchedulePickers';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { categoriesApi } from '@/services/api';
import { getValueRulesSchema, getOfferRulesSchema } from '@/lib/validations/gift';
import { GIFT_TYPE, MIN_GIFT_VALIDITY_DAYS } from '@/lib/constants/gifts';
import { fill } from '@/lib/i18n/w05';
import { giftAmountLabel } from '@/lib/giftSummary';
import { splitConditions } from '@/components/shared/ConditionList';
import { SaveGiftDraftButton } from '@/components/business/SaveGiftDraftButton';
import Link from 'next/link';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessPreferences } from '@/hooks/useBusinessPreferences';
import { cn } from '@/lib/utils';

// Review #18 - these live inside the collapsible "Additional settings"; an error in any of them re-opens it.
const ADDITIONAL_ERROR_FIELDS = ['quantityLimit', 'endDate', 'conditions'];
const MAX_CONDITIONS = 10;

// Shared look for every setting on this step: a soft rounded card, label (+ optional help) on the left,
// the control on the right (or underneath when it needs the width).
const CARD = 'rounded-2xl bg-muted/70 p-4';
const FIELD = 'h-11 rounded-xl border border-border bg-background';

// motion.dev, direct user request (2026-09-22) — same real animated-fill
// treatment as the Details step's own WizardProgress (see that file's own
// comment); each wizard step keeps its own copy (a deliberate, pre-existing
// choice — see this project's own component inventory), so this is applied
// identically here rather than refactored into a shared component.
function WizardProgress({ step }) {
  return (
    <div className="flex shrink-0 gap-1 px-4 pt-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="absolute inset-0 origin-left rounded-full bg-primary"
            initial={false}
            animate={{ scaleX: i < step ? 1 : 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        </div>
      ))}
    </div>
  );
}

function FieldLabel({ icon: Icon, help, children, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="flex items-center gap-2 text-sm font-semibold text-navy">
      {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span>{children}</span>
      {help && (
        <span title={help} aria-label={help} role="img" className="text-muted-foreground">
          <Info className="size-3.5" aria-hidden="true" />
        </span>
      )}
    </label>
  );
}

// "- 90 +" - the same number the schema reads (a plain number input underneath, so typing still works).
function NumberStepper({ field, min = 1, ariaLabel, placeholder }) {
  const current = Number(field.value) || 0;
  const set = (n) => field.onChange(String(Math.max(min, n)));
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => set(current - 1)} aria-label={`${ariaLabel} -1`} className="flex size-9 items-center justify-center rounded-full bg-background text-navy shadow-sm ring-1 ring-border hover:bg-muted">
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        value={field.value ?? ''}
        onChange={(e) => field.onChange(e.target.value)}
        onBlur={field.onBlur}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-9 w-16 rounded-lg bg-transparent text-center text-base font-bold text-navy outline-none focus-visible:ring-2 focus-visible:ring-ring/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button type="button" onClick={() => set(current + 1)} aria-label={`${ariaLabel} +1`} className="flex size-9 items-center justify-center rounded-full bg-background text-navy shadow-sm ring-1 ring-border hover:bg-muted">
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function GiftRulesStep() {
  const router = useRouter();
  const { t, locale } = useBusinessLocalization();
  const { type, details, rules, setRules } = useGiftWizardStore();
  const [extrasOpen, setExtrasOpen] = useState(false);

  // #34 / #40 (24 Nov 2026): "Waar te gebruiken?" per Gift. Business Preferences ("Uitvoering") decide which of the four options this
  // business may offer; here the business ticks which apply to THIS Gift. Without any preference chosen yet, "In de zaak" is available.
  const { locationId } = useCurrentLocation();
  const { data: prefs, isLoading: prefsLoading } = useBusinessPreferences(locationId);
  const fulfilment = Array.isArray(prefs?.groups) ? prefs.groups.find((g) => g.key === 'fulfilment') : null;
  const offered = (fulfilment?.options ?? []).filter((o) => o.selected).map((o) => ({ key: o.key.replace(/^service\./, ''), label: locale === 'en' ? o.label_en : o.label_nl }));
  const usageChoices = offered.length ? offered : [{ key: 'on_site', label: t('gifts.create.rules.usageOnSite', 'At the business') }];
  const defaultUsage = usageChoices.length === 1 ? [usageChoices[0].key] : usageChoices.some((o) => o.key === 'on_site') ? ['on_site'] : [];
  const usage = (rules.usageOptions ?? defaultUsage).filter((k) => usageChoices.some((o) => o.key === k));
  const [usageError, setUsageError] = useState(false);
  const toggleUsage = (key) => {
    const next = usage.includes(key) ? usage.filter((k) => k !== key) : [...usage, key];
    setRules({ usageOptions: usageChoices.map((o) => o.key).filter((k) => next.includes(k)) });
    setUsageError(false);
  };

  // Details is a hard prerequisite — arriving here directly (deep link,
  // refresh after clearing sessionStorage) with no type chosen yet sends
  // the merchant back to start the wizard properly rather than rendering
  // a broken/ambiguous form.
  useEffect(() => {
    if (!type) router.replace('/business/gifts/create/details');
  }, [type, router]);

  const schema = type === GIFT_TYPE.VALUE ? getValueRulesSchema(t) : getOfferRulesSchema(t);
  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    // Conditions are a list of rows; older Gifts stored them as one text field with one condition per line.
    // A new Gift starts on the 24-month minimum (W05); a stored Gift keeps its own value and must clear the same floor to continue.
    values: { reservationRequired: false, validityDays: MIN_GIFT_VALIDITY_DAYS, ...rules, conditions: rules.conditions ?? splitConditions(rules.terms) },
  });

  const isValue = type === GIFT_TYPE.VALUE;
  const [watchedLimit, watchedEndDate, watchedConditions] = useWatch({ control, name: ['quantityLimit', 'endDate', 'conditions'] });
  const conditionCount = (watchedConditions ?? []).filter((c) => c && c.trim()).length;
  const summary = [
    watchedLimit ? t('gifts.create.rules.summaryLimit', 'Max {n} sales').replace('{n}', watchedLimit) : t('gifts.create.rules.summaryUnlimited', 'Unlimited sales'),
    watchedEndDate ? t('gifts.create.rules.summaryUntil', 'Until {date}').replace('{date}', watchedEndDate) : t('gifts.create.rules.summaryNoEnd', 'No end date'),
    conditionCount === 0
      ? t('gifts.create.rules.summaryNoConditions', 'No conditions')
      : conditionCount === 1
        ? t('gifts.create.rules.summaryOneCondition', '1 condition')
        : t('gifts.create.rules.summaryConditions', '{n} conditions').replace('{n}', conditionCount),
  ].join(' · ');

  if (!type) return null;

  function onSubmit(values) {
    // #34 / #40: at least one usage option, so the Gift page can always say where the Gift is used.
    if (!usage.length) {
      setUsageError(true);
      document.getElementById('rules-usage-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // Empty rows are ignored; the rest are stored one per line (the public Gift page renders each as a bullet).
    const conditions = (values.conditions ?? []).map((c) => c.trim()).filter(Boolean);
    setRules({ ...values, conditions, terms: conditions.join('\n'), usageOptions: usage });
    router.push('/business/gifts/create/preview');
  }

  // A validation error inside the collapsed section must never be hidden: open it and bring it into view.
  function onInvalid(formErrors) {
    if (ADDITIONAL_ERROR_FIELDS.some((k) => formErrors[k])) {
      setExtrasOpen(true);
      requestAnimationFrame(() => document.getElementById('rules-additional-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <GiftMakerLeaveGuard collect={() => ({ rules: { ...getValues(), usageOptions: usage } })} />
      <div className="shrink-0">
        <PageHeader title={t('w05.maker.page_title', 'Create a Gift')} backHref="/business/gifts/create/details" />
        <WizardProgress step={2} />
        <p className="px-4 pt-3 text-xs font-medium text-muted-foreground">{fill(t('w05.maker.progress', 'Step {step} of 3'), { step: 2 })}</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          <div className="pb-1">
            <h2 className="text-xl font-extrabold leading-tight text-navy">{t('w05.maker.details_title', 'Additional details')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('w05.maker.details_intro', 'Add the details of your Gift.')}</p>
            <p className="mt-2 text-xs font-bold tracking-wide text-muted-foreground">
              {fill(isValue ? t('w05.maker.value_summary', 'VALUE · {amount}') : t('w05.maker.offer_summary', 'OFFER · {amount}'), {
                amount: giftAmountLabel(isValue ? details.giftAmount * 100 : details.sellingPrice * 100, locale),
              })}
            </p>
          </div>

          {/* Valid for (days) - stepper */}
          <div className={CARD}>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel icon={CalendarDays} help={t('gifts.create.rules.validForHelp', 'How many days the Gift can be used after it is bought.')}>
                {t('gifts.create.rules.validForLabel', 'Valid for (days)')}
              </FieldLabel>
              <Controller name="validityDays" control={control} render={({ field }) => <NumberStepper field={field} min={MIN_GIFT_VALIDITY_DAYS} ariaLabel={t('gifts.create.rules.validForLabel', 'Valid for (days)')} placeholder={String(MIN_GIFT_VALIDITY_DAYS)} />} />
            </div>
            <p className="mt-1.5 pl-6 text-xs text-muted-foreground">{t('w05.offer.validity', 'Valid for at least 24 months from issue / purchase.')}</p>
            {errors.validityDays && <p className="mt-2 text-xs text-destructive">{errors.validityDays.message}</p>}
          </div>

          {/* Partial redemption - always read-only */}
          <div className="rounded-2xl bg-muted/40 p-4">
            {/* FIXED RULE (§6.2): Value gifts are ALWAYS redeemable in parts; Offers never are (one visit). Display-only,
                never an editable toggle, never sent to the API (a redemption-time behavior, not template config). */}
            <div className="flex items-center justify-between gap-3">
              <FieldLabel icon={Clock} help={t('gifts.create.rules.partialHelp', 'Set by the type of Gift - it cannot be changed.')}>
                {t('gifts.create.rules.partialRedemption', 'Partial redemption')}
              </FieldLabel>
              <strong className="shrink-0 text-sm text-navy">
                {isValue ? t('gifts.create.rules.partialAllowed', 'Allowed (always on)') : t('gifts.create.rules.partialNotAvailable', 'Not available - one visit')}
              </strong>
            </div>
            <p className="mt-1.5 pl-6 text-xs text-muted-foreground">
              {isValue
                ? t('gifts.create.rules.partialDescValue', 'Customers can use this Gift in parts.')
                : t('gifts.create.rules.partialDescOffer', 'Customers use this Gift in one visit.')}
            </p>
          </div>

          {!isValue && (
            <>
              <div className={CARD}>
                <div className="flex items-center justify-between gap-3">
                  <FieldLabel icon={Users}>{t('gifts.create.rules.forPeopleLabel', 'For (people)')}</FieldLabel>
                  <Controller name="peopleCount" control={control} render={({ field }) => <NumberStepper field={field} min={1} ariaLabel={t('gifts.create.rules.forPeopleLabel', 'For (people)')} placeholder="2" />} />
                </div>
                {errors.peopleCount && <p className="mt-2 text-xs text-destructive">{errors.peopleCount.message}</p>}
              </div>

              <div className={CARD}>
                <p className="mb-2.5 text-sm font-semibold text-navy">{t('gifts.create.rules.reservationRequired', 'Reservation required')}</p>
                {/* Controller, not register(..., { setValueAs }) — this form uses useForm({ values }) (synced from the
                    Zustand wizard-draft store); RHF's `values` option bypasses register()'s setValueAs transform, so the
                    raw radio string ("true"/"false") used to reach the Zod schema instead of a real boolean and silently
                    blocked "Continue". Controller writes a real boolean straight into RHF's own value. */}
                <Controller
                  name="reservationRequired"
                  control={control}
                  render={({ field }) => (
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { value: true, label: t('gifts.create.rules.yes', 'Yes') },
                        { value: false, label: t('gifts.create.rules.no', 'No') },
                      ].map((opt) => {
                        const selected = field.value === opt.value;
                        return (
                          <motion.label
                            key={String(opt.value)}
                            whileTap={{ scale: 0.96 }}
                            className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-all ${
                              selected ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-background text-navy ring-1 ring-border hover:bg-muted/70'
                            }`}
                          >
                            <input type="radio" className="sr-only" checked={selected} onChange={() => field.onChange(opt.value)} />
                            {selected && <Check className="size-3.5" aria-hidden="true" />}
                            {opt.label}
                          </motion.label>
                        );
                      })}
                    </div>
                  )}
                />
                {errors.reservationRequired && <p className="mt-1.5 text-xs text-destructive">{errors.reservationRequired.message}</p>}
              </div>
            </>
          )}

          {/* #34 / #40: where this Gift can be used, within the business's own Business Preferences. */}
          <section id="rules-usage-section" className="rounded-2xl bg-card p-4 ring-1 ring-border" data-testid="rules-usage">
            <h3 className="text-[15px] font-bold text-navy">{t('gifts.create.rules.usageTitle', 'Where can this Gift be used?')}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('gifts.create.rules.usageHelp', 'Tick every option that applies to this Gift. Only these are shown on the Gift page.')}</p>
            {prefsLoading ? (
              <p className="mt-3 text-sm text-muted-foreground">…</p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={t('gifts.create.rules.usageTitle', 'Where can this Gift be used?')}>
                {usageChoices.map((o) => {
                  const on = usage.includes(o.key);
                  return (
                    <label key={o.key} className={cn('flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors', on ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'bg-background text-navy ring-1 ring-border hover:bg-muted/40')}>
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} onChange={() => toggleUsage(o.key)} data-testid={`usage-${o.key}`} />
                      <span>{o.label}</span>
                    </label>
                  );
                })}
              </div>
            )}
            {usageError && <p role="alert" className="mt-2 text-xs font-medium text-destructive" data-testid="usage-error">{t('gifts.create.rules.usageRequired', 'Choose at least one option.')}</p>}
            {!prefsLoading && !offered.length && (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="usage-prefs-hint">
                {t('gifts.create.rules.usagePrefsHint', 'Offer pickup, delivery or service at the customer\'s location? Switch it on first in')}{' '}
                <Link href="/business/more/business-preferences" className="font-semibold text-primary underline">{t('v2.more.businessPreferences', 'Business preferences')}</Link>.
              </p>
            )}
          </section>

          {/* Review #18 - collapsed by default; the summary line keeps the defaults visible. */}
          <section id="rules-additional-section" className="rounded-2xl bg-primary/5 ring-1 ring-primary/10">
            <button
              type="button"
              onClick={() => setExtrasOpen((v) => !v)}
              aria-expanded={extrasOpen}
              aria-controls="rules-additional-settings"
              className="flex w-full items-center gap-3 p-4 text-left"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-navy shadow-sm ring-1 ring-border">
                <Settings2 className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-navy">{t('gifts.create.rules.additionalSettings', 'Additional settings')} <span className="font-normal text-muted-foreground">{t('gifts.create.rules.optional', '(optional)')}</span></span>
                <span className="block text-xs text-muted-foreground">
                  {extrasOpen ? t('gifts.create.rules.additionalSubtitle', 'Set a limit, an end date and conditions.') : summary}
                  {extrasOpen && <span className="sr-only"> {summary}</span>}
                </span>
              </span>
              <ChevronDown className={`size-5 shrink-0 text-navy transition-transform ${extrasOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            {extrasOpen && (
              <div id="rules-additional-settings" className="space-y-5 px-4 pb-4">
                <div className="space-y-1.5">
                  <FieldLabel icon={Hash} htmlFor="rules-sales-limit" help={t('gifts.create.rules.salesLimitHelp', 'The most copies of this Gift that can be sold. Leave blank for no limit.')}>
                    {t('gifts.create.rules.salesLimitLabel', 'Sales limit')}
                  </FieldLabel>
                  <Input id="rules-sales-limit" type="number" inputMode="numeric" placeholder={t('gifts.create.rules.salesLimitPlaceholder', 'Unlimited')} className={FIELD} {...register('quantityLimit')} />
                  {errors.quantityLimit && <p className="text-xs text-destructive">{errors.quantityLimit.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <FieldLabel icon={CalendarClock} htmlFor="rules-end-date" help={t('gifts.create.rules.availableUntilHelp', 'After this date the Gift can no longer be bought.')}>
                    {t('gifts.create.rules.availableUntilLabel', 'Available until')}
                  </FieldLabel>
                  {/* the same calendar popover the checkout uses for "send later" (the native date input looked broken) */}
                  <Controller
                    name="endDate"
                    control={control}
                    render={({ field }) => (
                      <div className="flex items-center gap-2">
                        <DatePickerRow
                          id="rules-end-date"
                          icon={CalendarClock}
                          label={t('gifts.create.rules.availableUntilLabel', 'Available until')}
                          placeholder={t('gifts.create.rules.availableUntilHint', 'Leave blank for no end date.')}
                          locale={locale}
                          minDate={new Date().toISOString().slice(0, 10)}
                          value={field.value || ''}
                          display={field.value ? new Date(`${field.value}T00:00:00`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null}
                          onChange={field.onChange}
                          className="h-12"
                        />
                        {field.value && (
                          <button type="button" onClick={() => field.onChange('')} aria-label={t('gifts.create.rules.availableUntilClear', 'Remove end date')} className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  />
                  {errors.endDate && <p className="text-xs text-destructive">{errors.endDate.message}</p>}
                </div>

                <Controller
                  name="conditions"
                  control={control}
                  render={({ field }) => {
                    const rows = field.value ?? [];
                    return (
                      <div className="space-y-2">
                        <FieldLabel icon={FileText} help={t('gifts.create.rules.conditionsHelp', 'Each condition is shown to customers as its own bullet. Empty rows are ignored.')}>
                          {t('gifts.create.rules.conditionsLabel', 'Conditions')}
                        </FieldLabel>
                        {rows.map((value, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <Input
                              value={value}
                              maxLength={200}
                              onChange={(e) => field.onChange(rows.map((r, j) => (j === i ? e.target.value : r)))}
                              placeholder={t('gifts.create.rules.conditionPlaceholder', 'e.g. Not valid on public holidays')}
                              aria-label={`${t('gifts.create.rules.conditionsLabel', 'Conditions')} ${i + 1}`}
                              className={FIELD}
                            />
                            <button
                              type="button"
                              onClick={() => field.onChange(rows.filter((_, j) => j !== i))}
                              aria-label={t('gifts.create.rules.removeCondition', 'Remove condition')}
                              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-navy ring-1 ring-border hover:bg-muted"
                            >
                              <X className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                        {errors.conditions && <p className="text-xs text-destructive">{errors.conditions.message}</p>}
                        <button
                          type="button"
                          onClick={() => field.onChange([...rows, ''])}
                          disabled={rows.length >= MAX_CONDITIONS}
                          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-background text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50"
                        >
                          <Plus className="size-4" aria-hidden="true" /> {t('gifts.create.rules.addCondition', 'Add condition')}
                        </button>
                      </div>
                    );
                  }}
                />
              </div>
            )}
          </section>
        </motion.div>

        <div className="shrink-0 bg-background p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_16px_-12px_rgba(0,0,0,0.12)]">
          <p className="mb-2 text-center text-xs text-muted-foreground">{t('w05.maker.edit_note', 'You can still edit your Gift before submitting it.')}</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="lg" className="h-12 rounded-full px-5 font-bold" onClick={() => router.push('/business/gifts/create/details')}>
              {t('w05.common.back', 'Back')}
            </Button>
            {/* Task 1: save what is filled in so far as a draft (conditions stored one per line, like Continue does). */}
            <SaveGiftDraftButton
              className="px-4"
              collect={() => {
                const values = getValues();
                const conditions = (values.conditions ?? []).map((c) => (c ?? '').trim()).filter(Boolean);
                // #34 / #40: what step 2 shows as ticked is what is saved (also when the business left the proposed default as is)
                return { type, rules: { ...values, conditions, terms: conditions.join('\n'), usageOptions: usage } };
              }}
            />
            <Button type="submit" size="lg" className="h-12 flex-1 gap-2 rounded-full font-bold">
              {t('w05.maker.preview', 'View preview')} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
