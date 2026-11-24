'use client';

/**
 * Business Onboarding (Track 03, TASK 2, task 2b) — board screens 13-14:
 * a one-time "just went live" celebration, shown once for a business that
 * came through THIS self-registration pipeline (not an admin-created
 * partner, which is `live` by default from day one and has no such moment
 * to celebrate — see AuthGuard.jsx's own gating on `onboarding_revision`
 * for that distinction). Dismissal is persisted server-side
 * (`partners.onboarding_live_celebrated_at`, migration 143, via
 * `POST /api/business/onboarding/celebrate-go-live`) — NOT localStorage;
 * this doc comment previously said localStorage, which was already stale
 * by the time of the 2026-09-10 fix (see AuthGuard.jsx's own comment on
 * why the server-side flag replaced it — a per-browser flag kept
 * re-showing this screen after a private window / cleared storage /
 * different device).
 *
 * Onboarding Journey UX Refresh (2026-09-17) — added the mockup's (screen
 * 10, "Live") next-actions row: View my page / Share page / Download QR,
 * alongside the existing Dashboard / Create another Gift actions. These
 * three are NOT new features — they reuse the exact same real, already-
 * shipped Business Promotion feature (`usePromote` hook, `promoteApi`,
 * `/business/more/promote`) rather than a second implementation of
 * link/QR generation.
 */
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OnboardingHeader } from './OnboardingHeader';
import { OnboardingGiftSummary } from './OnboardingGiftSummary';
import { useCurrentLocation } from '@/hooks/useLocations';
import { usePromote } from '@/hooks/usePromote';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07 } },
};

// A `locale` prop is still harmlessly accepted (unused) for backward-compat
// with AuthGuard.jsx's own `locale={businessCheck.locale}` call — this
// screen now reads the real locale itself via `useBusinessLocalization()`,
// same as every other onboarding screen.
export function OnboardingLiveScreen({ onContinue, gift }) {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: promote } = usePromote(locationId);
  const [copyState, setCopyState] = useState(null); // 'copied' | 'failed' | null

  // Direct user request ("when i am live i should see react confetti...
  // keep it less not too much of paper") — a single, restrained burst on
  // mount, not a repeating/continuous shower. This screen already only
  // ever shows once per business (see the doc comment above — dismissal
  // is persisted server-side), so firing on every mount is exactly "once,
  // the moment you actually go live," not a repeat nuisance. Dynamically
  // imported inside the effect (not a static top-level import) since
  // canvas-confetti reaches for `window`/`document` at module-eval time —
  // safe here because this only ever runs client-side, but a static
  // import would risk breaking Next's SSR pass for this "use client" file.
  useEffect(() => {
    let cancelled = false;
    import('canvas-confetti').then(({ default: confetti }) => {
      if (cancelled) return;
      confetti({
        particleCount: 60,
        spread: 65,
        startVelocity: 35,
        origin: { y: 0.3 },
        gravity: 1.1,
        scalar: 0.8,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // W05: success is only ever claimed after the action really worked. A blocked clipboard shows the link itself instead.
  async function copyLink() {
    if (!promote?.url) return;
    try {
      await navigator.clipboard.writeText(promote.url);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  async function shareLink() {
    if (!promote?.url) return;
    if (navigator.share) {
      await navigator.share({ url: promote.url, title: promote.businessName }).catch(() => {});
    } else {
      await copyLink();
    }
  }

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col items-center bg-gradient-to-b from-accent/50 to-background overflow-x-clip">
      <OnboardingHeader current={null} completed={['business', 'first_gift', 'review', 'payout_details', 'activate', 'live']} variant={null} />
      <div className="w-full max-w-lg flex-1 px-4 py-6 sm:py-8 pb-[max(2rem,calc(1rem+env(safe-area-inset-bottom)))]">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
          className="overflow-hidden rounded-3xl bg-background shadow-lg ring-1 ring-black/5"
        >
          <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="flex w-full flex-col gap-5 px-4 py-6 sm:px-6 sm:py-7">
            <motion.p variants={fadeUp} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              {t('w05.live.banner', 'Your business is live')}
            </motion.p>
            <motion.div variants={fadeUp} className="space-y-2">
              <h1 className="text-2xl font-extrabold leading-tight text-navy">{t('w05.live.title', 'Ready to sell your first Gifts.')}</h1>
              <p className="text-sm text-muted-foreground">{t('w05.live.intro', 'Customers can now buy your Gifts. Share your business page to get started.')}</p>
            </motion.div>
            <motion.div variants={fadeUp}><OnboardingGiftSummary gift={gift} status="live" /></motion.div>

            {promote?.url && (
              <motion.section variants={fadeUp} className="space-y-3 rounded-2xl border border-border p-4">
                <div>
                  <h2 className="text-lg font-bold text-navy">{t('w05.live.share_title', 'Share your business page')}</h2>
                  <p className="text-sm text-muted-foreground">{t('w05.live.share_body', 'Your own sales link, ready to share.')}</p>
                </div>
                <Button variant="outline" className="h-11 w-full rounded-md font-bold" render={<a href={promote.url} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
                  {t('a3.preview.viewPublic', 'View Store Page')} <ExternalLink className="size-4" aria-hidden="true" />
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11 rounded-md font-bold" onClick={copyLink}>{t('w05.live.copy_link', 'Copy link')}</Button>
                  <Button variant="outline" className="h-11 rounded-md font-bold" onClick={shareLink}>{t('w05.live.share', 'Share')}</Button>
                </div>
                {copyState === 'copied' && <p role="status" className="text-xs text-success">{t('w05.share.copied', 'Link copied.')}</p>}
                {copyState === 'failed' && (
                  <div role="status" className="space-y-1 text-xs text-destructive">
                    <p>{t('w05.share.copy_failed', 'The link could not be copied. Copy the link below.')}</p>
                    <p className="break-all select-all rounded-md bg-muted p-2 text-navy">{promote.url}</p>
                  </div>
                )}
              </motion.section>
            )}

            <motion.div variants={fadeUp} className="flex flex-col gap-2">
              <Button className="h-12 w-full rounded-md font-bold" render={<Link href="/business/gifts" />} nativeButton={false} onClick={onContinue}>
                {t('w05.live.business_center', 'Open Business Center')} <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
              <p className="text-center text-sm text-muted-foreground">{t('w05.live.manage_body', 'Your Gifts, sales and redemptions in one place.')}</p>
            </motion.div>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
