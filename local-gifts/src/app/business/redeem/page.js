'use client';

/**
 * redeem.start (spec §8.1, TASK 14). Both entry methods (QR scan, manual
 * code) funnel into the exact same `checkGift` call (rule 53) — neither
 * path has its own verification logic.
 *
 * Manual-code normalization (rule 52) — trim whitespace only. Investigated
 * "ignore display hyphens, compare case-insensitively" against the real
 * `gift_id_public` format (BACKEND/services/lg.webhook.service.js:
 * `crypto.randomBytes(9).toString('base64url').slice(0, 12)`) and found a
 * real conflict, not applied blindly: base64url is case-SENSITIVE by
 * construction and can legitimately contain `-`/`_` characters — both
 * lowercasing and stripping hyphens would corrupt a real id rather than
 * normalize it. Confirmed the backend itself does zero normalization
 * either (`lg.scan.service.js:getGiftInstanceForScan` is a plain `.eq()`
 * exact match) — a real, confirmed gap between rule 52's generic wording
 * and this codebase's actual id format, not silently worked around.
 * Trimming whitespace is kept (a real, common paste artifact); case/hyphen
 * normalization is deliberately NOT applied.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { History, ShieldAlert, QrCode, Keyboard, ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { QrScanner, extractGiftIdPublic } from '@/components/shared/QrScanner';
import { useRedeemAuth } from '@/hooks/useRedeemAuth';
import { redeemApi } from '@/services/api';
import { useRedeemFlowStore } from '@/stores/redeemFlowStore';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

export default function RedeemStartPage() {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const auth = useRedeemAuth();
  const setChecked = useRedeemFlowStore((s) => s.setChecked);
  const [codeInput, setCodeInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null);
  // Rate-limit lockout (Phase 4, TASK 16 — closes docs/KNOWN_ISSUES.md #6,
  // spec rule 73) — a countdown, not a static message, so it's obvious to
  // staff this clears on its own rather than being a broken state. Kept
  // HERE on the start screen, not routed to redeem.verified's negative-
  // state table — a 429 isn't about any specific gift code (nothing was
  // "checked"), it's the scan ACTION itself being throttled, so there's no
  // checked-instance state worth storing in redeemFlowStore for it.
  const [lockedUntil, setLockedUntil] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  // #69: once a scan has led somewhere (the result screen), the camera stays off. Before, finishing the check switched the
  // scanner straight back on while the page was still navigating, so the same QR was read and checked again and again (8 times
  // in one test) — an unknown QR then ran into the per-location lockout within seconds and the scanner looked broken.
  const [leaving, setLeaving] = useState(false);
  const linkCodeTriedRef = useRef(false);

  useEffect(() => {
    if (!lockedUntil) return;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= lockedUntil) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [lockedUntil]);

  const lockedSecondsLeft = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0;
  const isLocked = lockedSecondsLeft > 0;

  async function goToCheck(code) {
    if (!code || !auth.locationId || isLocked) return;
    setChecking(true);
    setError(null);
    try {
      const { data } = await redeemApi.checkGift(auth.locationId, code, auth.authHeaders);
      setChecked(code, data);
      setLeaving(true);
      router.push('/business/redeem/verified');
    } catch (err) {
      if (err.response?.status === 429) {
        // Same generic, non-revealing wording the backend already uses
        // (mirrors the Redeem PIN's own lockout copy) — never implies
        // "wrong codes" specifically, since a locked-out request could
        // just as easily have been the correct one.
        setLockedUntil(Date.now() + (err.response.data?.retry_after_seconds ?? 30) * 1000);
      } else if (err.response?.status === 404) {
        setChecked(code, null); // null checkData = "not found" state on the verified screen
        setLeaving(true);
        router.push('/business/redeem/verified');
      } else {
        setError(t('redeem.start.checkError', 'Could not check this Gift. Please try again.'));
      }
    } finally {
      setChecking(false);
    }
  }

  // A Gift QR opened with the phone's normal camera lands on /gifts/redeem/<token>, which links here with ?code=<token> (#69/#70):
  // the check starts straight away, through the same authenticated check as a scan.
  useEffect(() => {
    if (linkCodeTriedRef.current || !auth.locationId) return;
    const raw = new URLSearchParams(window.location.search).get('code');
    if (!raw) return;
    linkCodeTriedRef.current = true;
    const code = extractGiftIdPublic(raw);
    // Starts the same network check a scan starts (an external request), once, when the location is known.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (code) goToCheck(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.locationId]);

  const scannerLabels = {
    pointCamera: t('redeem.start.pointCamera', 'Point the camera at the Gift QR code.'),
    cameraHttps: t('redeem.start.cameraHttps', 'The camera needs a secure connection (https).'),
    cameraPermission: t('redeem.start.cameraPermission', 'Allow camera access in your browser settings to scan a Gift QR code.'),
    cameraUnavailable: t('redeem.start.cameraUnavailable', "Couldn't start the camera. Try again, or enter the code below."),
    cameraRetry: t('redeem.start.cameraRetry', 'Try again'),
  };

  function submitCode(e) {
    e.preventDefault();
    const code = extractGiftIdPublic(codeInput.trim());
    if (!code) {
      setError(t('redeem.start.invalidCode', 'Enter a valid code or redeem link.'));
      return;
    }
    goToCheck(code);
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader
        title={t('redeem.common.title', 'Redeem')}
        actions={
          <Link href="/business/redeem/activity" className="flex items-center gap-1.5 rounded-full bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <History className="size-3.5" /> {t('redeem.start.recent', 'Recent')}
          </Link>
        }
      />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="mx-auto w-full max-w-sm space-y-6 p-4 pt-6">
        <AnimatePresence mode="wait">
          {isLocked ? (
            // Same generic, non-revealing wording as the backend's own
            // rate_limited response — never mentions wrong guesses/near
            // misses specifically (rule 73), just "try again shortly".
            <motion.div
              key="locked"
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-8 text-center shadow-sm"
            >
              <div className="rounded-full bg-warning/20 p-3">
                <ShieldAlert className="size-8 text-warning" />
              </div>
              <div>
                <p className="text-base font-semibold text-navy">{t('redeem.start.tooManyAttempts', 'Too many attempts')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('redeem.start.waitBeforeRetryPrefix', 'Please wait')} {lockedSecondsLeft}{t('redeem.start.waitBeforeRetrySuffix', 's before trying again.')}
                </p>
              </div>
            </motion.div>
          ) : !auth.locationId ? (
            <motion.div
              key="resolving"
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0 }}
              className="flex h-[340px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm"
            >
              <p className="animate-pulse text-sm font-medium text-muted-foreground">{t('redeem.start.resolvingLocation', 'Resolving location…')}</p>
            </motion.div>
          ) : (
            <motion.div
              key="scanner"
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0 }}
              className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-all hover:shadow-md"
            >
              <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
                <QrCode className="size-4 text-navy" />
                <h2 className="text-sm font-semibold text-navy">{t('redeem.start.scanQrCode', 'Scan QR Code')}</h2>
              </div>
              <div className="p-4">
                <QrScanner active={!checking && !leaving} onCode={goToCheck} labels={scannerLabels} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div variants={fadeUp} className="relative py-2">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-3 font-medium text-muted-foreground">{t('redeem.start.or', 'Or')}</span>
          </div>
        </motion.div>

        <motion.form
          variants={fadeUp}
          onSubmit={submitCode}
          className="group overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-all focus-within:border-navy/30 focus-within:ring-4 focus-within:ring-navy/5 hover:shadow-md"
        >
          <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
            <Keyboard className="size-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">{t('redeem.start.manualEntry', 'Manual Entry')}</h2>
          </div>
          <div className="space-y-4 p-4">
            <p className="text-xs text-muted-foreground">
              {t('redeem.start.manualEntryDesc', 'Enter the code shown to the customer, or paste their redeem link.')}
            </p>
            <div className="space-y-2">
              <Input
                id="code"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={t('redeem.start.codePlaceholder', 'e.g. Y2PWJg9hwidq')}
                disabled={isLocked}
                className="h-12 border-muted-foreground/20 bg-muted/30 text-base shadow-inner transition-colors focus-visible:bg-background"
              />
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-xs font-medium text-destructive"
                  >
                    <ShieldAlert className="size-4 shrink-0" />
                    <p role="alert">{error}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <Button
              type="submit"
              disabled={!codeInput.trim() || checking || isLocked}
              className="h-11 w-full font-semibold shadow-sm"
            >
              {isLocked ? (
                `${t('redeem.start.tryAgainInPrefix', 'Try again in')} ${lockedSecondsLeft}${t('redeem.start.tryAgainInSuffix', 's')}`
              ) : checking ? (
                t('redeem.start.checking', 'Checking…')
              ) : (
                <span className="flex items-center gap-2">
                  {t('redeem.start.checkCode', 'Check Code')}
                  <ArrowRight className="size-4" />
                </span>
              )}
            </Button>
          </div>
        </motion.form>
      </motion.div>
    </div>
  );
}

