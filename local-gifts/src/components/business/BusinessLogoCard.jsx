'use client';

/**
 * #3 (client 24 Nov 2026): the business's Store Page logo. Upload -> waits for LocalGifts (Admin) approval; the live logo stays until a
 * new one is approved; a rejection shows Admin's reason. The business can withdraw a pending upload or remove the live logo.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock, CheckCircle2, XCircle, Upload, Trash2, BadgeCheck } from 'lucide-react';
import { toast } from 'sonner';
import { profileApi } from '@/services/api';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { cn } from '@/lib/utils';

const STATUS_ICON = { pending: Clock, approved: CheckCircle2, rejected: XCircle };
const STATUS_TONE = { pending: 'bg-amber-50 text-amber-800', approved: 'bg-emerald-50 text-emerald-800', rejected: 'bg-red-50 text-red-800', none: 'bg-muted text-muted-foreground' };

function LogoTile({ url, label, testId }) {
  return (
    <figure className="flex w-24 shrink-0 flex-col items-center gap-1.5" data-testid={testId}>
      <span className="flex size-24 items-center justify-center overflow-hidden rounded-2xl border border-border bg-white p-2 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- merchant-uploaded logo */}
        <img src={url} alt="" className="max-h-full max-w-full object-contain" />
      </span>
      <figcaption className="text-center text-[11px] font-semibold leading-tight text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

export function BusinessLogoCard({ locationId }) {
  const { t } = useBusinessLocalization();
  const qc = useQueryClient();
  const key = ['business-logo', locationId];
  const q = useQuery({ queryKey: key, enabled: !!locationId, queryFn: () => profileApi.getLogo(locationId).then((r) => r.data), retry: (n, e) => e?.response?.status !== 503 && n < 2 });
  const onError = (err) => toast.error(err.response?.data?.error || t('logo.error', 'The logo could not be saved. Please try again.'));
  const upload = useMutation({
    mutationFn: (file) => profileApi.uploadLogo(locationId, file).then((r) => r.data),
    onSuccess: (data) => { qc.setQueryData(key, data); toast.success(t('logo.uploaded', 'Logo sent for approval')); },
    onError,
  });
  const remove = useMutation({
    mutationFn: (which) => profileApi.removeLogo(locationId, which).then((r) => r.data),
    onSuccess: (data, which) => { qc.setQueryData(key, data); if (which === 'live') toast.success(t('logo.removed', 'Logo removed')); },
    onError,
  });

  if (q.isError && q.error?.response?.status === 503) return null; // migration 239 not applied yet: no logo feature
  const s = q.data ?? { status: 'none', logo_url: null, pending_url: null };
  const StatusIcon = STATUS_ICON[s.status];
  const busy = upload.isPending || remove.isPending;

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await upload.mutateAsync(file).catch(() => {});
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm" data-testid="business-logo-card" data-status={s.status}>
      <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
        <BadgeCheck className="size-4 text-navy" aria-hidden="true" />
        <h2 className="flex-1 text-sm font-semibold text-navy">{t('logo.title', 'Logo')}</h2>
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold', STATUS_TONE[s.status] ?? STATUS_TONE.none)} data-testid="business-logo-status">
          {StatusIcon && <StatusIcon className="size-3.5" aria-hidden="true" />}
          {t(`logo.status.${s.status}`, s.status)}
        </span>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">{t('logo.help', 'Your logo appears on your Store Page after LocalGifts has approved it.')}</p>
        {(s.logo_url || s.pending_url) && (
          <div className="flex flex-wrap gap-4">
            {s.logo_url && <LogoTile url={s.logo_url} label={t('logo.live', 'On your Store Page')} testId="business-logo-live" />}
            {s.pending_url && <LogoTile url={s.pending_url} label={t('logo.pending', 'Waiting for approval')} testId="business-logo-pending" />}
          </div>
        )}
        {s.pending_url && s.logo_url && <p className="text-xs text-muted-foreground">{t('logo.pending_note', 'Your current logo stays visible until the new one is approved.')}</p>}
        {s.status === 'rejected' && s.review_note && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-800" role="status" data-testid="business-logo-reason">{t('logo.rejected_reason', 'Reason: {reason}').replace('{reason}', s.review_note)}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className={cn('inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2', busy && 'pointer-events-none opacity-60')}>
            <Upload className="size-4" aria-hidden="true" />
            {upload.isPending ? t('logo.uploading', 'Uploading…') : s.logo_url || s.pending_url ? t('logo.replace', 'Upload a new logo') : t('logo.upload', 'Upload logo')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onFile} disabled={busy} data-testid="business-logo-input" />
          </label>
          {s.pending_url && (
            <button type="button" onClick={() => remove.mutate('pending')} disabled={busy} className="inline-flex min-h-10 items-center rounded-full border border-border px-4 text-sm font-semibold text-navy hover:bg-muted disabled:opacity-60" data-testid="business-logo-withdraw">
              {t('logo.withdraw', 'Withdraw')}
            </button>
          )}
          {s.logo_url && (
            <button
              type="button"
              onClick={() => { if (window.confirm(t('logo.remove_confirm', 'Remove your logo from your Store Page?'))) remove.mutate('live'); }}
              disabled={busy}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-destructive hover:bg-destructive/5 disabled:opacity-60"
              data-testid="business-logo-remove"
            >
              <Trash2 className="size-4" aria-hidden="true" />{t('logo.remove', 'Remove logo')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
