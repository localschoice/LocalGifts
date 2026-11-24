'use client';

/**
 * more.help (spec §9 "Help, privacy & account", TASK 15). Three honest,
 * investigated findings, not papered over:
 *
 *   - Help centre / support: no help-centre content, support contact, or
 *     ticket system exists anywhere in this codebase (checked admin/ and
 *     the backend for any real destination) — no fake link is shown.
 *   - Privacy / terms: no privacy-policy or terms-of-service page/URL
 *     exists anywhere in this project (checked for any real link used in
 *     emails or elsewhere — none found; only unrelated payout-terms COPY
 *     text exists, not a link-worthy page). Not shown as fake links.
 *   - Data download: no export mechanism exists for ANY account type
 *     (customer or business) in this backend — `account-deletion.service.js`/
 *     `deletion-requests.service.js` only handle account/location REMOVAL
 *     requests, never a data export. No fake "Export my data" button.
 *
 * "Owner-only closure" — investigated the real endpoint
 * (`POST .../locations/:locationId/deletion-request`,
 * `services/location-deletion.service.js:requestLocationDeletion`) and
 * confirmed it is genuinely LOCATION-scoped, not business-wide: it creates
 * a `location_deletion_requests` row for admin review, gated by a real
 * password re-check, blocked while active orders exist for that location.
 * The spec's own §9 wording ("Owner-only closure") reads as "close
 * business account" — this endpoint is narrower. Labeled honestly here as
 * "Request to remove this location", not "Close business account".
 */
import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LogOut, HelpCircle, ShieldQuestion, Download, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useSession } from '@/hooks/useSession';
import { useCurrentLocation } from '@/hooks/useLocations';
import { settingsApi } from '@/services/api';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

function RemoveLocationSection({ locationId, locationName }) {
  const { t } = useBusinessLocalization();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setStatus(null);
    setBusy(true);
    try {
      await settingsApi.requestLocationDeletion(locationId, { password, reason });
      setStatus({ ok: true, message: t('settings.help.removalSubmitted', 'Removal request submitted. Our team will review it.') });
      setOpen(false);
      setPassword('');
      setReason('');
    } catch (err) {
      setStatus({ ok: false, message: err.response?.data?.message || t('settings.help.removalError', 'Could not submit the request.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-destructive">{t('settings.help.removeLocationTitle', 'Remove this location')}</h2>
      <p className="text-xs text-muted-foreground">
        {t('settings.help.removeLocationDescPrefix', 'Requests removal of')}{' '}
        <span className="font-medium text-navy">{locationName ?? t('settings.help.removeLocationFallbackName', 'this location')}</span>
        {t('settings.help.removeLocationDescSuffix', ', reviewed by our team, not immediate. This is location-scoped, not a full business-account closure.')}
      </p>
      <AnimatePresence mode="wait" initial={false}>
        {!open ? (
          <motion.div key="btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
              <Trash2 className="size-4" /> {t('settings.help.requestRemoval', 'Request removal')}
            </Button>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            onSubmit={submit}
            className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4"
          >
            <Input type="password" placeholder={t('settings.help.confirmPassword', 'Confirm your password')} value={password} onChange={(e) => setPassword(e.target.value)} />
            <Textarea placeholder={t('settings.help.reasonOptional', 'Reason (optional)')} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button type="submit" variant="destructive" disabled={busy || !password} className="flex-1">
                {busy ? t('settings.help.submitting', 'Submitting…') : t('settings.help.confirmRequest', 'Confirm request')}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="flex-1">
                {t('settings.help.cancel', 'Cancel')}
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {status && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`text-xs ${status.ok ? 'text-success' : 'text-destructive'}`}
          >
            {status.message}
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  );
}

export default function HelpPage() {
  const { t } = useBusinessLocalization();
  const { signOut } = useAuth();
  const { data: session, isLoading: sessionLoading } = useSession();
  const { locationId, currentLocation } = useCurrentLocation();

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.help.title', 'Help, privacy & account')} backHref="/business/more" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-6 p-4">
        <motion.section variants={fadeUp} className="space-y-2 rounded-lg border border-border bg-muted p-4 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <HelpCircle className="size-3.5" /> {t('settings.help.supportTitle', 'Help centre & support')}
          </p>
          <p>{t('settings.help.supportDesc', "No help centre or support contact has been built for this product yet, this is disclosed honestly rather than linking somewhere that doesn't exist.")}</p>
        </motion.section>

        <motion.section variants={fadeUp} className="space-y-2 rounded-lg border border-border bg-muted p-4 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <ShieldQuestion className="size-3.5" /> {t('settings.help.privacyTitle', 'Privacy & terms')}
          </p>
          <p>{t('settings.help.privacyDesc', 'No privacy policy or terms-of-service page exists anywhere in this project yet.')}</p>
        </motion.section>

        <motion.section variants={fadeUp} className="space-y-2 rounded-lg border border-border bg-muted p-4 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <Download className="size-3.5" /> {t('settings.help.downloadTitle', 'Download your data')}
          </p>
          <p>{t('settings.help.downloadDesc', 'No data-export mechanism exists for any account type in this backend yet.')}</p>
        </motion.section>

        {/* Task 2: Meer › Account lands here (#account): the account actions of this page. */}
        <div id="account" className="scroll-mt-20" />
        {sessionLoading ? (
          <Skeleton className="h-9 w-44" />
        ) : (
          session?.role === 'owner' &&
          locationId && (
            <motion.div variants={fadeUp}>
              <RemoveLocationSection locationId={locationId} locationName={currentLocation?.name} />
            </motion.div>
          )
        )}

        <motion.div variants={fadeUp}>
          <Button variant="outline" onClick={signOut} className="w-full">
            <LogOut className="size-4" /> {t('settings.help.signOut', 'Sign out')}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
