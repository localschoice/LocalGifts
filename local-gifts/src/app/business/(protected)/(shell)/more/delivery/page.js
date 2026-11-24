'use client';

/**
 * Home Delivery settings (16 Nov 2026 master pack, `business_settings.png`): one switch, PC4 areas, days, time windows, minimum notice.
 * Request intake follows the existing opening hours (until 15 minutes before closing), so there is no second schedule here.
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { Plus, Truck, X, Loader2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useSession } from '@/hooks/useSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { deliveryApi } from '@/services/api';
import { cn } from '@/lib/utils';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const fadeUp = { hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } } };

function toForm(s) {
  return {
    enabled: !!s?.enabled,
    areas: (s?.pc4_areas ?? []).join(', '),
    days: s?.delivery_days ?? [],
    windows: s?.delivery_windows?.length ? s.delivery_windows : [{ start: '17:00', end: '19:00' }],
    notice: String(s?.min_notice_hours ?? 24),
  };
}

export default function DeliverySettingsPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: session } = useSession();
  const qc = useQueryClient();
  const canEdit = session?.role === 'owner' || session?.role === 'manager';
  const query = useQuery({
    queryKey: ['delivery-settings', locationId],
    queryFn: () => deliveryApi.getSettings(locationId).then((r) => r.data),
    enabled: !!locationId,
  });
  const [draft, setDraft] = useState(null); // null = show the saved settings
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const form = draft ?? (query.data?.settings ? toForm(query.data.settings) : null);

  const save = useMutation({
    mutationFn: (body) => deliveryApi.saveSettings(locationId, body).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(['delivery-settings', locationId], data);
      setDraft(null);
      setSaved(true); setError('');
      setTimeout(() => setSaved(false), 1800);
    },
    onError: (e) => {
      const code = e?.response?.data?.error;
      setError(t(`delivery.err.${code}`, t('delivery.err.generic', 'Could not save. Try again.')));
    },
  });

  const header = <PageHeader title={t('delivery.settings.title', 'Home delivery')} backHref="/business/more" />;
  if (!locationId || query.isLoading || (query.data?.available && !form)) return <div className="flex min-h-full flex-col">{header}<FormSkeleton fields={4} /></div>;
  if (query.error) return <div className="flex min-h-full flex-col">{header}<GateErrorNotice error={query.error} /></div>;
  if (!query.data?.available) return <div className="flex min-h-full flex-col">{header}<p className="p-4 text-sm text-muted-foreground">{t('delivery.settings.unavailable', 'Home delivery is not available yet.')}</p></div>;

  const set = (patch) => { setDraft({ ...form, ...patch }); setSaved(false); setError(''); };
  const setWindow = (i, key, value) => set({ windows: form.windows.map((w, j) => (j === i ? { ...w, [key]: value } : w)) });
  const submit = (e) => {
    e.preventDefault();
    save.mutate({
      enabled: form.enabled,
      pc4_areas: form.areas,
      delivery_days: form.days,
      delivery_windows: form.windows,
      min_notice_hours: Number(form.notice),
    });
  };
  const disabled = !canEdit || save.isPending;

  return (
    <div className="flex min-h-full flex-col">
      {header}
      <motion.form variants={fadeUp} initial="hidden" animate="visible" className="space-y-4 p-4 pb-28" onSubmit={submit} data-testid="delivery-settings">
        <div className="flex items-start gap-3 rounded-2xl bg-accent/40 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Truck className="size-4" aria-hidden="true" /></span>
          <p className="text-sm text-muted-foreground">{t('delivery.settings.intro', '')}</p>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="pr-4">
            <p className="text-sm font-semibold text-navy">{t('delivery.settings.toggle', 'Offer home delivery')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('delivery.settings.toggleHint', '')}</p>
          </div>
          <Switch checked={form.enabled} onCheckedChange={(v) => set({ enabled: v })} disabled={disabled} data-testid="delivery-enabled" aria-label={t('delivery.settings.toggle', 'Offer home delivery')} />
        </div>

        <div className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-navy">{t('delivery.settings.areas', 'Delivery areas')}</span>
            <Input value={form.areas} onChange={(e) => set({ areas: e.target.value })} inputMode="numeric" placeholder="1017, 1018" disabled={disabled} data-testid="delivery-areas" />
            <span className="block text-xs text-muted-foreground">{t('delivery.settings.areasHint', '')}</span>
          </label>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-semibold text-navy">{t('delivery.settings.days', 'Delivery days')}</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d) => {
                const on = form.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    onClick={() => set({ days: on ? form.days.filter((x) => x !== d) : [...form.days, d] })}
                    className={cn('min-h-10 min-w-11 rounded-full border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')}
                    data-testid={`delivery-day-${d}`}
                  >
                    {t(`delivery.day.${d}`, d.slice(0, 3))}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-navy">{t('delivery.settings.windows', 'Delivery time windows')}</legend>
            {form.windows.map((w, i) => (
              <div key={i} className="flex items-center gap-2" data-testid="delivery-window">
                <Input type="time" value={w.start} onChange={(e) => setWindow(i, 'start', e.target.value)} disabled={disabled} className="w-32" aria-label={`${t('delivery.agreedFrom', 'From')} ${i + 1}`} />
                <span className="text-muted-foreground">–</span>
                <Input type="time" value={w.end} onChange={(e) => setWindow(i, 'end', e.target.value)} disabled={disabled} className="w-32" aria-label={`${t('delivery.agreedTo', 'To')} ${i + 1}`} />
                {form.windows.length > 1 && (
                  <button type="button" onClick={() => set({ windows: form.windows.filter((_, j) => j !== i) })} disabled={disabled} className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label={t('delivery.settings.removeWindow', 'Remove time window')}>
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            {form.windows.length < 8 && (
              <button type="button" onClick={() => set({ windows: [...form.windows, { start: '19:00', end: '21:00' }] })} disabled={disabled} className="inline-flex items-center gap-1 text-sm font-semibold text-primary" data-testid="delivery-add-window">
                <Plus className="size-4" aria-hidden="true" />{t('delivery.settings.addWindow', 'Add time window')}
              </button>
            )}
          </fieldset>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-navy">{t('delivery.settings.notice', 'Minimum notice (hours)')}</span>
            <Input type="number" min={0} max={336} value={form.notice} onChange={(e) => set({ notice: e.target.value })} disabled={disabled} className="w-32" data-testid="delivery-notice" />
          </label>
          <p className="text-xs text-muted-foreground">{t('delivery.settings.requestHours', '')}</p>
        </div>

        {!canEdit && <p className="text-xs text-muted-foreground">{t('delivery.settings.ownerOnly', '')}</p>}
        {error && <p role="alert" className="text-sm font-medium text-destructive" data-testid="delivery-settings-error">{error}</p>}
        {saved && <p className="text-sm font-medium text-success" data-testid="delivery-settings-saved">{t('delivery.settings.saved', 'Saved')}</p>}
        <Button type="submit" disabled={disabled} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="delivery-settings-save">
          {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {t('delivery.settings.save', 'Save')}
        </Button>
      </motion.form>
    </div>
  );
}
