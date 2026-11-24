'use client';

/**
 * more.team (spec §9 "Team & security", TASK 15). Owner-only per the role
 * table ("Owner: Yes, Manager: No, Staff: No") — the WHOLE page is gated,
 * not just individual actions, using `useSession()` exactly as TASK 13
 * established for its own Owner/Manager-only actions. Note: the backend's
 * own `requireTeam`/`requirePartnerPermission('team')` gate is looser (LC's
 * `MANAGER_PAGES` includes `'team'`, since LC's Business OS lets a Manager
 * view team) — this page deliberately gates stricter, matching the spec's
 * explicit table for THIS app rather than the backend's broader existing
 * permission. The backend remains the real enforcement regardless; a
 * Manager who somehow reached this page would still get real data back
 * (the backend wouldn't reject them) — this is a UX/product-scope choice
 * for the LG app specifically, stated plainly, not a security boundary.
 *
 * Three real gaps this task closes, per its own brief:
 *   - Gap 2: Redeem PIN generate/rotate/metadata had a real backend
 *     (Task 6) but no frontend at all until now — see the dedicated
 *     section below, one-time-reveal handled explicitly.
 *   - Password change: reuses Supabase Auth's own `updateUser({password})`
 *     directly, client-side — same architecture TASK 10 already
 *     established for this app's auth (no custom backend endpoint exists
 *     or is needed for this).
 *   - Gap 3: "Two-step verification" — searched this entire codebase, no
 *     2FA/TOTP/SMS-verification endpoint exists anywhere, for any account
 *     type. Shown as an honest "Not yet available" row, NOT a working
 *     toggle — building a fake toggle would imply a security feature
 *     exists when it doesn't.
 */
import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Check, KeyRound, ShieldOff, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton, ListRowsSkeleton } from '@/components/shared/Skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useSession } from '@/hooks/useSession';
import { useTeamList, useInviteMember, useRemoveMember, useResendInvite, useRedeemPinMetadata, useGenerateOrRotateRedeemPin } from '@/hooks/useTeam';
import { PERMISSION_TEMPLATES, LG_RELEVANT_TEMPLATES, BASE_ROLE_LABEL } from '@/lib/constants/team';
import { supabase } from '@/lib/supabase/client';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PasswordSection } from '@/components/business/PasswordSection';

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

function RedeemPinSection({ locationId }) {
  const { t } = useBusinessLocalization();
  const { data: metadata, isLoading } = useRedeemPinMetadata(locationId);
  const rotate = useGenerateOrRotateRedeemPin(locationId);
  const [revealedPin, setRevealedPin] = useState(null);
  const [copied, setCopied] = useState(false);

  async function generate() {
    setRevealedPin(null);
    const result = await rotate.mutateAsync();
    setRevealedPin(result.pin);
  }

  async function copyPin() {
    if (!revealedPin) return;
    await navigator.clipboard.writeText(revealedPin);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-navy">{t('settings.team.redeemPinHeading', 'Redeem PIN')}</h2>
      <p className="text-xs text-muted-foreground">
        {t('settings.team.redeemPinDesc', 'Staff can enter this PIN in the Redeem area to redeem Gifts here without a full account.')}
      </p>

      <AnimatePresence mode="wait">
        {revealedPin ? (
          <motion.div
            key="revealed"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 26 }}
            className="space-y-2 rounded-lg border border-warning bg-warning/10 p-4"
          >
            <p className="text-xs font-semibold text-warning">{t('settings.team.copyNowWarning', "Copy this now, it won't be shown again.")}</p>
            <div className="flex items-center justify-between rounded-lg bg-background px-3 py-2">
              <span className="text-lg font-bold tracking-[0.3em] text-navy">{revealedPin}</span>
              <button type="button" onClick={copyPin} className="text-primary">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
          </motion.div>
        ) : isLoading ? (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Skeleton className="h-16 w-full rounded-lg" />
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground"
          >
            {metadata?.has_pin
              ? `${t('settings.team.pinSetPrefix', 'A PIN is set (last rotated')} ${new Date(metadata.rotated_at).toLocaleDateString()}${t('settings.team.pinSetSuffix', '). Generating a new one immediately replaces it.')}`
              : t('settings.team.noPinYet', 'No PIN has been generated for this location yet.')}
          </motion.div>
        )}
      </AnimatePresence>

      <Button variant="outline" onClick={generate} disabled={rotate.isPending} className="w-full">
        <KeyRound className="size-4" />
        {rotate.isPending ? t('settings.team.generating', 'Generating…') : metadata?.has_pin ? t('settings.team.generateNewPin', 'Generate new PIN (replaces current)') : t('settings.team.generatePin', 'Generate PIN')}
      </Button>
    </section>
  );
}

function InviteForm({ onInvited }) {
  const { t } = useBusinessLocalization();
  const invite = useInviteMember();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [baseRole, setBaseRole] = useState('staff');
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState(null);

  function toggleTemplate(key) {
    setTemplates((prev) => (prev.includes(key) ? prev.filter((tpl) => tpl !== key) : [...prev, key]));
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    try {
      await invite.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        base_role: baseRole,
        permission_templates: baseRole === 'staff' ? templates : [],
      });
      setName('');
      setEmail('');
      setTemplates([]);
      onInvited?.();
    } catch (err) {
      setError(err.response?.data?.message || t('settings.team.inviteError', 'Could not send invite.'));
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-border bg-card p-4">
      <Input placeholder={t('settings.team.namePlaceholder', 'Name')} value={name} onChange={(e) => setName(e.target.value)} />
      <Input type="email" placeholder={t('settings.team.emailPlaceholder', 'Email')} value={email} onChange={(e) => setEmail(e.target.value)} />
      <Select value={baseRole} onValueChange={setBaseRole}>
        <SelectTrigger>
          <SelectValue>{(v) => BASE_ROLE_LABEL[v] ?? v}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="manager">{t('settings.team.roleManager', 'Manager')}</SelectItem>
          <SelectItem value="staff">{t('settings.team.roleStaff', 'Staff')}</SelectItem>
        </SelectContent>
      </Select>
      <AnimatePresence>
        {baseRole === 'staff' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-1.5"
          >
            <p className="text-xs font-medium text-navy">{t('settings.team.permissionsHeading', 'Permissions')}</p>
            {LG_RELEVANT_TEMPLATES.map((key) => (
              <label key={key} className="flex items-center gap-2 text-xs text-navy">
                <input type="checkbox" checked={templates.includes(key)} onChange={() => toggleTemplate(key)} />
                {PERMISSION_TEMPLATES[key].label}<span className="text-muted-foreground">, {PERMISSION_TEMPLATES[key].description}</span>
              </label>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="text-xs text-destructive"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      <Button type="submit" disabled={invite.isPending || !name.trim() || !email.trim() || (baseRole === 'staff' && templates.length === 0)} className="w-full">
        {invite.isPending ? t('settings.team.sendingInvite', 'Sending invite…') : t('settings.team.sendInvite', 'Send invite')}
      </Button>
    </form>
  );
}

export default function TeamPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: session, isLoading: sessionLoading } = useSession();
  const { data: teamData, isLoading: teamLoading } = useTeamList();
  const removeMember = useRemoveMember();
  const resendInvite = useResendInvite();
  const [inviting, setInviting] = useState(false);

  if (sessionLoading) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.team.title', 'Team & security')} backHref="/business/more" />
        <FormSkeleton fields={3} />
      </div>
    );
  }

  if (session?.role !== 'owner') {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.team.title', 'Team & security')} backHref="/business/more" />
        <p className="p-6 text-center text-sm text-muted-foreground">{t('settings.team.ownerOnlyPage', 'Only the business Owner can manage Team & security.')}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.team.title', 'Team & security')} backHref="/business/more" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-6 p-4">
        {/* Invite/resend-invite/remove built here; editing an EXISTING
            member's role/permission_templates (PATCH .../team/:memberId,
            already exposed via useTeam.js's useUpdateMember) was
            deliberately left out of this pass — remove-and-reinvite covers
            the practical need for a first real Team page, and the real
            endpoint remains available for a focused follow-up if a dedicated
            edit UI is wanted later. Scoped this way to get all 6 More areas
            genuinely built in one pass, per the brief's own "wide, not deep"
            framing. */}
        <motion.section variants={fadeUp} className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy">{t('settings.team.teamMembers', 'Team members')}</h2>
            <Button size="sm" variant="outline" onClick={() => setInviting((v) => !v)}>
              {inviting ? t('settings.team.cancel', 'Cancel') : t('settings.team.invite', 'Invite')}
            </Button>
          </div>

          <AnimatePresence>
            {inviting && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
              >
                <InviteForm onInvited={() => setInviting(false)} />
              </motion.div>
            )}
          </AnimatePresence>

          {teamLoading ? (
            <ListRowsSkeleton />
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              <AnimatePresence>
                {(teamData?.members ?? []).map((member) => (
                  <motion.li
                    key={member.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy">{member.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                      <p className="text-xs text-muted-foreground">{member.permission_summary}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={member.status === 'active' ? 'success' : member.status === 'invited' ? 'warning' : 'muted'}>
                        {BASE_ROLE_LABEL[member.base_role] ?? member.base_role}
                      </Badge>
                      {member.editable && member.status === 'invited' && (
                        <button type="button" title={t('settings.team.resend', 'Resend')} onClick={() => resendInvite.mutate(member.id)} className="text-xs text-primary">
                          {t('settings.team.resend', 'Resend')}
                        </button>
                      )}
                      {member.editable && (
                        <button
                          type="button"
                          title={t('settings.team.remove', 'Remove')}
                          onClick={() => removeMember.mutate(member.id)}
                          className="text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </motion.section>

        {locationId && (
          <motion.div variants={fadeUp}>
            <RedeemPinSection locationId={locationId} />
          </motion.div>
        )}

        <motion.div variants={fadeUp}>
          <PasswordSection />
        </motion.div>

        <motion.section variants={fadeUp} className="space-y-2">
          <h2 className="text-sm font-semibold text-navy">{t('settings.team.twoStepHeading', 'Two-step verification')}</h2>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted p-3 text-xs text-muted-foreground">
            <ShieldOff className="size-4 shrink-0" />
            {t('settings.team.twoStepDesc', "Not yet available, this security feature hasn't been built for any account type in this product yet.")}
          </div>
        </motion.section>
      </motion.div>
    </div>
  );
}
