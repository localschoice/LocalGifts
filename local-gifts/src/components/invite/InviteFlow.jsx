'use client';

/**
 * Invite V1 maker flow: Moment kiezen -> editor (1/2 Voorkant, 2/2 Uitnodiging) -> preview -> delen. The maker needs a LocalGifts account
 * (guests do not). `inviteId` = edit an existing invitation through the same editor; saving keeps the same link.
 * A new draft survives a reload within the tab (sessionStorage), never across devices.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, LogIn, PartyPopper } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useQueryClient } from '@tanstack/react-query';
import { inviteApi } from '@/lib/invite/api';
import { enableInviteWishlist, disableInviteWishlist } from '@/lib/invite/wishlistSeam';
import { draftFromFormat, draftFromInvite, payloadFromDraft, validateDraft } from '@/lib/invite/model';
import { inviteKeys, useInviteFormats, useMyInvite } from '@/hooks/useInvites';
import { InviteMomentPicker } from './InviteMomentPicker';
import { InviteEditor } from './InviteEditor';
import { InvitePreviewOverlay } from './InvitePreviewOverlay';
import { InviteSharePanel } from './InviteSharePanel';

const DRAFT_KEY = 'lg-invite-draft';

export function InviteSignInGate({ t, next }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center" data-testid="invite-sign-in">
      <div className="flex size-16 items-center justify-center rounded-full bg-accent"><LogIn className="size-8 text-primary" aria-hidden="true" /></div>
      <p className="text-base font-semibold">{t('inv.mine.sign_in_title', 'Sign in to create an invitation')}</p>
      <p className="max-w-xs text-sm text-muted-foreground">{t('inv.mine.sign_in_text', 'Invitations are free. You need a LocalGifts account to create and manage them; your guests do not.')}</p>
      <div className="mt-2 flex w-full max-w-xs gap-2">
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">{t('inv.mine.sign_in', 'Sign in')}</Link>
        <Link href="/sign-up" className="flex-1 rounded-full bg-muted px-4 py-2.5 text-sm font-semibold">{t('inv.mine.sign_up', 'Create account')}</Link>
      </div>
    </div>
  );
}

function firstNameOf(user) {
  const n = user?.user_metadata?.name || user?.user_metadata?.full_name || '';
  return typeof n === 'string' && n.trim() && !n.includes('@') ? n.trim().split(/\s+/)[0].slice(0, 40) : '';
}

function readStored() {
  try { const raw = sessionStorage.getItem(DRAFT_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

const subscribeNoop = () => () => {};

/** Auth, the saved invitation (edit) and this tab's stored draft (new) are resolved first; the body then starts from them once. */
export function InviteFlow({ inviteId = null }) {
  const { t } = useLocalization();
  const { session, loading } = useCustomerAuth();
  const editing = !!inviteId;
  const existing = useMyInvite(inviteId, editing && !!session);
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false); // sessionStorage only exists in the browser

  if (loading || !mounted) return <div className="space-y-3 p-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="aspect-square w-full rounded-2xl" /></div>;
  if (!session) return <InviteSignInGate t={t} next={editing ? `/invites/${inviteId}/edit` : '/invites/new'} />;
  if (editing) {
    if (existing.isError) return <p className="p-6 text-center text-sm" data-testid="invite-not-found">{t('inv.manage.not_found', 'This invitation could not be found.')}</p>;
    if (!existing.data) return <div className="space-y-3 p-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="aspect-square w-full rounded-2xl" /></div>;
    if (existing.data.status === 'cancelled') return <p className="p-6 text-center text-sm" data-testid="invite-edit-cancelled">{t('inv.manage.cancelled', 'This invitation has been cancelled.')}</p>;
    return <FlowBody key={existing.data.id} inviteId={inviteId} initial={{ draft: draftFromInvite(existing.data), stage: 'editor', step: 'front' }} wishlistState={existing.data.wishlist} giftLinked={existing.data.kind === 'gift'} />;
  }
  const stored = readStored();
  const initial = stored?.draft
    ? { draft: stored.draft, formatKey: stored.formatKey ?? stored.draft.format_key, stage: 'editor', step: stored.step === 'details' ? 'details' : 'front' }
    : { draft: null, stage: 'moment', step: 'front' };
  return <FlowBody inviteId={null} initial={initial} wishlistState={null} />;
}

function FlowBody({ inviteId, initial, wishlistState, giftLinked = false }) {
  const { t, locale } = useLocalization();
  const { user } = useCustomerAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const editing = !!inviteId;
  const formats = useInviteFormats();

  const [stage, setStage] = useState(initial.stage); // moment | editor | shared
  const [formatKey, setFormatKey] = useState(initial.formatKey ?? null);
  const [draft, setDraft] = useState(initial.draft);
  const [step, setStep] = useState(initial.step);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [errorKey, setErrorKey] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState(null);

  // A new invitation's unsaved draft survives a reload within this tab.
  useEffect(() => {
    if (editing) return;
    try {
      if (draft && stage === 'editor') sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, step, formatKey }));
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch { /* storage blocked */ }
  }, [editing, draft, step, stage, formatKey]);

  const format = useMemo(() => (formats.data ?? []).find((f) => f.key === formatKey) ?? null, [formats.data, formatKey]);

  function startEditor() {
    if (!format) return;
    // A new moment preloads its approved text; switching moments later starts from that moment's text again.
    setDraft(draftFromFormat(format, locale, firstNameOf(user)));
    setStep('front');
    setErrorKey(null);
    setStage('editor');
  }

  function openPreview() {
    const err = validateDraft(draft);
    setErrorKey(err);
    if (err) {
      if (err === 'inv.validate.lines' || err === 'inv.validate.photo') setStep('front');
      return;
    }
    setSaveError(null);
    setPreviewOpen(true);
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const body = payloadFromDraft(draft);
      let inv = editing ? (await inviteApi.update(inviteId, body)).data : (await inviteApi.create(body)).data;
      const wasOn = !!inv.wishlist?.enabled && !!inv.wishlist?.active;
      if (draft.wishlist_on && draft.wishlist_consent && !wasOn) inv = (await enableInviteWishlist(inv.id, true)).data;
      else if (!draft.wishlist_on && inv.wishlist?.enabled) inv = (await disableInviteWishlist(inv.id)).data;
      qc.setQueryData(inviteKeys.one(inv.id), inv);
      qc.invalidateQueries({ queryKey: inviteKeys.mine });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      setPreviewOpen(false);
      if (editing) { router.push(`/invites/${inv.id}`); return; }
      setSaved(inv);
      setStage('shared');
    } catch {
      setSaveError(t('inv.save.failed', 'Your invitation could not be saved. Check your connection and try again.'));
    } finally {
      setSaving(false);
    }
  }

  const header = (
    <div className="mb-3 flex items-center gap-1">
      <button type="button" onClick={() => {
        if (stage === 'editor' && !editing) { setStage('moment'); return; }
        router.back();
      }} aria-label={t('inv.back', 'Back')} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-muted" data-testid="invite-flow-back">
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <h1 className="flex-1 pr-9 text-center text-lg font-bold">{stage === 'shared' ? t('inv.share.title', 'Share invitation') : editing ? t('inv.manage.edit', 'Edit invitation') : t('inv.make.title', 'Create invitation')}</h1>
    </div>
  );

  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-3 md:max-w-lg lg:pb-0" data-testid="invite-flow" data-stage={stage}>
      {header}
      {stage === 'moment' && !editing && (
        <InviteMomentPicker formats={formats.data} loading={formats.isLoading} error={formats.isError} onRetry={() => formats.refetch()} locale={locale} t={t}
          selectedKey={formatKey} onSelect={setFormatKey} onNext={startEditor} />
      )}
      {stage === 'editor' && draft && (
        <InviteEditor draft={draft} setDraft={setDraft} step={step} setStep={setStep} t={t} locale={locale} onPreview={openPreview} errorKey={errorKey}
          wishlistState={wishlistState} hideWishlist={giftLinked} />
      )}
      {stage === 'editor' && !draft && <Skeleton className="aspect-square w-full rounded-2xl" />}
      {stage === 'shared' && saved && (
        <div className="flex flex-1 flex-col items-center text-center" data-testid="invite-shared">
          <PartyPopper className="mt-4 size-12 text-primary" aria-hidden="true" />
          <h2 className="mt-3 text-2xl font-extrabold">{t('inv.share.ready', 'Your invitation is ready!')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('inv.share.text', 'Share your invitation via WhatsApp or copy the link.')}</p>
          <div className="mt-6 w-full"><InviteSharePanel invite={saved} t={t} /></div>
          <Button variant="ghost" className="mt-4 h-11 rounded-xl" render={<Link href={`/invites/${saved.id}`} data-testid="invite-shared-manage" />} nativeButton={false}>{t('inv.share.manage', 'View my invitation')}</Button>
        </div>
      )}
      {previewOpen && draft && (
        <InvitePreviewOverlay draft={draft} t={t} locale={locale} busy={saving} error={saveError}
          onClose={() => setPreviewOpen(false)}
          onEditSide={(s) => { setStep(s); setPreviewOpen(false); }}
          onConfirm={save}
          confirmLabel={editing ? t('inv.preview.save', 'Save changes') : t('inv.preview.share', 'Share invitation')} />
      )}
    </div>
  );
}
