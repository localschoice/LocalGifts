'use client';

/**
 * Home Delivery on the existing Gift page (16 Nov 2026 master pack: giver_detail / giver_outside). The giver enters only the recipient's
 * four-digit postcode area. "Kies deze Gift" stays disabled until the server says it is inside the delivery area. No street, date or
 * contact details at purchase. The server checks the area again when checkout starts and right before payment.
 */
import { useEffect, useRef, useState } from 'react';
import { Truck, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';

const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

function daysLabel(days, locale) {
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return DAY_KEYS.filter((d) => days.includes(d)).map((d) => fmt.format(new Date(Date.UTC(2024, 0, 1 + DAY_KEYS.indexOf(d))))).join(', ');
}

/**
 * @param props.giftId
 * @param props.delivery   gift.home_delivery from the Gift detail payload
 * @param props.onResult   (pc4 | null) => void   the eligible PC4, or null while missing / invalid / outside
 * @param props.initialPc4 an already confirmed PC4 (Gift page V2: the check sits in the "Waar te gebruiken" block, which can be closed and
 *                         opened again; the confirmed area stays shown instead of an empty field)
 * @param props.variant    'full' (default) | 'compact': Gift Page V2 brief p.4 / mockup 03, "Waar wil je laten bezorgen?" with one Postcode field
 *                         and a red "Controleer" button on one row (the "Waar te gebruiken" tile already says delivery is included); same
 *                         check, same result messages.
 */
export function GiftDeliveryCheck({ giftId, delivery, onResult, initialPc4 = null, variant = 'full' }) {
  const { t, locale } = useLocalization();
  const [pc4, setPc4] = useState(initialPc4 ?? '');
  const [state, setState] = useState(initialPc4 ? 'eligible' : 'missing'); // missing | checking | eligible | outside | error
  const seq = useRef(0);
  const onResultRef = useRef(onResult);
  useEffect(() => { onResultRef.current = onResult; });

  const check = async (value) => {
    const id = ++seq.current;
    setState('checking');
    onResultRef.current(null);
    try {
      const res = await lgCustomerApi.giftDeliveryCheck(giftId, value);
      if (id !== seq.current) return;
      const ok = !!res.data?.eligible;
      setState(ok ? 'eligible' : 'outside');
      onResultRef.current(ok ? value : null);
    } catch {
      if (id !== seq.current) return;
      setState('error');
    }
  };

  const onChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 4);
    setPc4(value);
    if (/^[1-9][0-9]{3}$/.test(value)) check(value);
    else { seq.current += 1; setState('missing'); onResultRef.current(null); }
  };

  const submit = () => {
    if (/^[1-9][0-9]{3}$/.test(pc4)) check(pc4);
    else { seq.current += 1; setState('missing'); onResultRef.current(null); }
  };

  const allergens = locale === 'en' ? delivery.allergens_en || delivery.allergens_nl : delivery.allergens_nl || delivery.allergens_en;
  const windows = (delivery.delivery_windows ?? []).map((w) => `${w.start}–${w.end}`).join(', ');

  const result = (
    <p id="gift-delivery-result" aria-live="polite" className="text-[13px] font-semibold" data-testid="gift-delivery-result" data-state={state}>
      {state === 'missing' && <span className="font-normal text-navy/75">{t('delivery.giver.missing', 'Enter the recipient’s postcode')}</span>}
      {state === 'eligible' && <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="size-4" aria-hidden="true" />{t('delivery.giver.eligible', 'In the delivery area')}</span>}
      {state === 'outside' && (
        <span className="inline-flex items-start gap-1 text-destructive">
          <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t('delivery.giver.outside', 'Outside the delivery area')}<span className="block font-normal text-navy/75">{t('delivery.giver.outside_hint', 'Try another postcode or choose another Gift.')}</span></span>
        </span>
      )}
      {state === 'error' && <span className="text-destructive">{t('delivery.giver.error', 'Could not check the postcode. Try again.')}</span>}
    </p>
  );

  if (variant === 'compact') {
    return (
      <section className="space-y-2 rounded-xl bg-muted/60 p-3" data-testid="gift-delivery" aria-labelledby="gift-delivery-title">
        <h3 id="gift-delivery-title" className="text-[14px] font-bold leading-tight text-navy">{t('gp.delivery.check_title', 'Where would you like it delivered?')}</h3>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="relative min-w-0 flex-1">
            <input
              value={pc4}
              onChange={onChange}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder={t('gp.delivery.postcode', 'Postcode')}
              aria-label={t('gp.delivery.postcode', 'Postcode')}
              aria-describedby="gift-delivery-result"
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              data-testid="gift-delivery-pc4"
            />
            {state === 'checking' && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
          </div>
          <button type="submit" className="h-11 shrink-0 rounded-lg bg-primary px-4 text-[14px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="gift-delivery-submit">
            {t('gp.delivery.check', 'Check')}
          </button>
        </form>
        {result}
        {(delivery.delivery_days?.length > 0 || windows) && (
          <p className="text-[12px] text-navy/70" data-testid="gift-delivery-days">{daysLabel(delivery.delivery_days ?? [], locale)}{windows ? ` · ${windows}` : ''}</p>
        )}
        {allergens && (
          <p className="text-[12px] text-navy/80" data-testid="gift-allergens"><span className="font-semibold">{t('delivery.giver.allergens', 'Allergens')}: </span>{allergens}</p>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4" data-testid="gift-delivery" aria-labelledby="gift-delivery-title">
      <div className="flex items-start gap-2.5">
        <Truck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="gift-delivery-title" className="text-[15px] font-bold leading-tight text-navy">{t('delivery.giver.title', 'Home delivery included')}</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-navy/75">{t('delivery.giver.sub', 'The restaurant delivers this meal itself. The price includes one delivery; the recipient pays nothing extra and chooses the moment later.')}</p>
          {(delivery.delivery_days?.length > 0 || windows) && (
            <p className="mt-1 text-[12px] text-navy/70">{daysLabel(delivery.delivery_days ?? [], locale)}{windows ? ` · ${windows}` : ''}</p>
          )}
        </div>
      </div>
      {allergens && (
        <p className="text-[13px] text-navy/80" data-testid="gift-allergens"><span className="font-semibold">{t('delivery.giver.allergens', 'Allergens')}: </span>{allergens}</p>
      )}
      <label className="block space-y-1.5">
        <span className="text-[13px] font-semibold text-navy">{t('delivery.giver.pc4_label', "Recipient's postcode (4 digits)")}</span>
        <div className="relative">
          <input
            value={pc4}
            onChange={onChange}
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="1017"
            aria-describedby="gift-delivery-result"
            className="h-12 w-32 rounded-xl border border-border bg-background px-4 text-[16px] tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="gift-delivery-pc4"
          />
          {state === 'checking' && <Loader2 className="absolute left-[6.75rem] top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
        </div>
      </label>
      {result}
    </section>
  );
}
