'use client';

/**
 * Gebruik & Contact V2.6, first Business Center visit after Go Live: ONE inline Home card for an authorised editor while the usage
 * defaults are unset (`home_card` from the server). With complete first-Gift choices: "Je zaak is live!" + preview + Ja, opslaan /
 * Aanpassen / Later. Without (or incomplete): "Controleer je zaakvoorkeuren" with setup and Later only. Never blocks anything else on Home.
 */
import Link from 'next/link';
import { Loader2, Sparkles, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { useUsageDefaults, useSaveUsageDefaults, useDeferUsageDefaults, usageSaveError } from '@/hooks/useUsageDefaults';
import { usageCopy } from '@/lib/i18n/usage';
import { contactFor } from '@/lib/usage/rules';
import { CustomerPreview } from '@/components/business/usage/UsageFields';

const BTN = 'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';

export function UsageHomeCard({ locationId, locale }) {
  const u = usageCopy(locale);
  const { data } = useUsageDefaults(locationId);
  const save = useSaveUsageDefaults(locationId);
  const defer = useDeferUsageDefaults(locationId);
  if (!data?.home_card) return null;
  const s = data.suggestion;
  const complete = !!s?.complete && (s.methods?.length ?? 0) > 0;
  const busy = save.isPending || defer.isPending;
  const contact = data.contact?.phone || data.contact?.email ? { phone: data.contact.phone, email: data.contact.email, preferred: data.contact.channel ?? data.contact.preferred } : null;

  async function onYes() {
    try {
      await save.mutateAsync({ methods: s.methods, contact: contactFor(s.methods, s.contact), instructions_nl: s.instructions_nl ?? null, instructions_en: s.instructions_en ?? null, expected_updated_at: data.updated_at ?? null });
      toast.success(u('us.saved'));
    } catch (err) {
      toast.error(usageSaveError(err, u));
    }
  }
  async function onLater() {
    try { await defer.mutateAsync(); } catch { toast.error(u('us.saveFailed')); }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4" aria-labelledby="usage-home-title" data-testid="usage-home-card" data-variant={complete ? 'live' : 'check'}>
      <div className="flex gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          {complete ? <Sparkles className="size-4" aria-hidden="true" /> : <SlidersHorizontal className="size-4" aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h2 id="usage-home-title" className="text-base font-bold text-navy">{u(complete ? 'us.home.liveTitle' : 'us.home.checkTitle')}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{u(complete ? 'us.home.liveBody' : 'us.home.checkBody')}</p>
        </div>
      </div>
      {complete && <CustomerPreview u={u} locale={locale} methods={s.methods} rules={s.contact} contact={contact} instructions_nl={s.instructions_nl} instructions_en={s.instructions_en} compact testId="usage-home-preview" />}
      <div className="flex flex-wrap gap-2">
        {complete ? (
          <>
            <button type="button" onClick={onYes} disabled={busy} className={`${BTN} bg-primary text-primary-foreground hover:bg-primary/90`} data-testid="usage-home-yes">
              {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{u('us.home.yes')}
            </button>
            <Link href="/business/more/usage-preferences?from=suggestion" className={`${BTN} border border-primary/50 bg-card text-primary hover:bg-primary/5`} data-testid="usage-home-edit">{u('us.home.edit')}</Link>
          </>
        ) : (
          <Link href="/business/more/usage-preferences" className={`${BTN} bg-primary text-primary-foreground hover:bg-primary/90`} data-testid="usage-home-setup">{u('us.setup')}</Link>
        )}
        <button type="button" onClick={onLater} disabled={busy} className={`${BTN} border border-border bg-card text-navy hover:bg-muted/40`} data-testid="usage-home-later">
          {defer.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{u('us.home.later')}
        </button>
      </div>
    </section>
  );
}
