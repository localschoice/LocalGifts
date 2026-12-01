'use client';

/**
 * Invite V2 "Mijn uitnodiging" (organiser only): the invitation, totals per status + total confirmed people (separately), every response
 * with name, number of people and note, which only the organiser can correct or delete; edit and re-share through the same link; cancel
 * (visible to guests, closes responses, revokes the invitation's Wishlist link).
 */
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CalendarDays, ChevronLeft, Eye, Gift, MapPin, Pencil, Share2, Trash2, Users, XCircle } from 'lucide-react';
import { sharedWishlistHref } from '@/lib/invite/wishlistSeam';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { inviteApi } from '@/lib/invite/api';
import { formatShortDate, formatTimeRange, MAX_GUESTS } from '@/lib/invite/model';
import { useInviteMutation, useMyInvite } from '@/hooks/useInvites';
import { InviteSignInGate } from './InviteFlow';
import { InviteThumb } from './MyInvitesScreen';
import { InviteSharePanel } from './InviteSharePanel';

const TONE = { yes: 'bg-[#eaf6ee] text-[#1d6b37] dark:text-[#7ed39a]', maybe: 'bg-[#fdf3e2] text-[#8a5b0b] dark:text-[#f0c26a]', no: 'bg-muted text-foreground' };
const LABEL = { yes: ['inv.manage.status_yes', 'Coming'], maybe: ['inv.manage.status_maybe', 'Maybe'], no: ['inv.manage.status_no', 'Not coming'] };

function ConfirmSheet({ open, title, text, yes, no, onYes, onClose, busy, testId }) {
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      {open && (
        <SheetContent data-testid={testId}>
          <SheetHeader><SheetTitle className="text-lg font-bold">{title}</SheetTitle></SheetHeader>
          {text && <SheetBody className="px-5 pb-2 text-sm text-muted-foreground">{text}</SheetBody>}
          <SheetFooter className="flex gap-2">
            <Button variant="outline" className="h-12 flex-1 rounded-xl" onClick={onClose}>{no}</Button>
            <Button variant="destructive" className="h-12 flex-1 rounded-xl" disabled={busy} onClick={onYes} data-testid={`${testId}-yes`}>{yes}</Button>
          </SheetFooter>
        </SheetContent>
      )}
    </Sheet>
  );
}

export function InviteManageScreen() {
  const { id } = useParams();
  const { t, locale } = useLocalization();
  const { session, loading } = useCustomerAuth();
  const q = useMyInvite(id, !!session);
  const cancel = useInviteMutation(() => inviteApi.cancel(id));
  const correct = useInviteMutation(({ rid, body }) => inviteApi.correctResponse(id, rid, body));
  const remove = useInviteMutation(({ rid }) => inviteApi.deleteResponse(id, rid));
  const [shareOpen, setShareOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editing, setEditing] = useState(null); // response being corrected
  const [deleting, setDeleting] = useState(null);
  const [err, setErr] = useState(null);

  if (loading) return <div className="space-y-3 p-4"><Skeleton className="h-28 w-full rounded-2xl" /></div>;
  if (!session) return <InviteSignInGate t={t} next={`/invites/${id}`} />;
  if (q.isLoading) return <div className="space-y-3 p-4"><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-20 w-full rounded-2xl" /></div>;
  if (q.isError || !q.data) return <p className="p-8 text-center text-sm" data-testid="invite-manage-not-found">{t('inv.manage.not_found', 'This invitation could not be found.')}</p>;

  const inv = q.data;
  const cancelled = inv.lifecycle === 'cancelled';
  const totals = inv.totals;
  const fail = () => setErr(t('inv.manage.failed', 'Something went wrong. Please try again.'));

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-24 pt-3 md:max-w-2xl lg:pb-10" data-testid="invite-manage" data-lifecycle={inv.lifecycle}>
      <div className="mb-2 flex items-center gap-1">
        <Link href="/invites" aria-label={t('inv.back', 'Back')} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-muted"><ChevronLeft className="size-5" aria-hidden="true" /></Link>
        <h1 className="flex-1 pr-9 text-center text-lg font-bold">{t('inv.manage.title', 'My invitation')}</h1>
      </div>

      <div className="flex gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground">
        <InviteThumb front={inv.front} />
        <div className="min-w-0 flex-1">
          <p className="font-bold" data-testid="invite-manage-title">{inv.title}</p>
          {inv.event_date && <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5" aria-hidden="true" />{formatShortDate(inv.event_date, locale)}{inv.start_time ? ` · ${formatTimeRange(inv.start_time, inv.end_time, locale)}` : ''}</p>}
          {(inv.place_name || inv.address) && <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{inv.place_name || inv.address}</span></p>}
        </div>
      </div>
      {cancelled && <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-sm font-semibold" data-testid="invite-manage-cancelled">{t('inv.manage.cancelled', 'This invitation has been cancelled.')}</p>}
      {inv.lifecycle === 'past' && <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-sm font-semibold">{t('inv.manage.past', 'This invitation is in the past.')}</p>}

      {inv.rsvp_enabled ? (
        <section className="mt-4" data-testid="invite-manage-responses">
          <div className="grid grid-cols-3 gap-2">
            {['yes', 'maybe', 'no'].map((s) => (
              <div key={s} className={`rounded-xl px-2 py-2.5 text-center ${TONE[s]}`} data-testid={`invite-total-${s}`}>
                <p className="text-2xl font-extrabold">{totals[s]}</p>
                <p className="text-xs font-semibold">{t(...LABEL[s])}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 divide-y divide-border rounded-2xl border border-border">
            <p className="flex items-center justify-between px-3 py-2.5 text-sm"><span className="flex items-center gap-2"><Users className="size-4" aria-hidden="true" />{t('inv.rsvp.responses', 'Responses')}</span><span className="font-bold" data-testid="invite-total-responses">{totals.total}</span></p>
            <p className="flex items-center justify-between px-3 py-2.5 text-sm"><span className="flex items-center gap-2"><Users className="size-4" aria-hidden="true" />{t('inv.rsvp.confirmed', 'Confirmed guests')}</span><span className="font-bold" data-testid="invite-total-confirmed">{totals.confirmed_guests}</span></p>
          </div>
          {err && <p className="mt-2 text-sm font-semibold text-destructive" role="alert">{err}</p>}
          {inv.responses.length === 0 ? (
            <p className="mt-4 text-center text-sm text-muted-foreground">{t('inv.manage.no_responses', 'No responses yet.')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border rounded-2xl border border-border" data-testid="invite-response-list">
              {inv.responses.map((r) => (
                <li key={r.id} className="flex items-start gap-3 px-3 py-2.5" data-testid="invite-response">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold" aria-hidden="true">{r.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold" data-testid="invite-response-name">{r.name}</p>
                    {r.status === 'yes' && <p className="text-xs text-muted-foreground">{r.guests === 1 ? t('inv.rsvp.person_one', '1 person') : t('inv.rsvp.persons', '{n} people').replace('{n}', r.guests)}</p>}
                    {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[r.status]}`} data-testid="invite-response-status">{t(...LABEL[r.status])}</span>
                  <div className="flex shrink-0">
                    <button type="button" onClick={() => setEditing({ ...r, note: r.note ?? '' })} aria-label={`${t('inv.manage.correct', 'Correct')} ${r.name}`} className="flex size-9 items-center justify-center rounded-full hover:bg-muted" data-testid="invite-response-correct"><Pencil className="size-4" aria-hidden="true" /></button>
                    <button type="button" onClick={() => setDeleting(r)} aria-label={`${t('inv.manage.delete', 'Delete')} ${r.name}`} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive" data-testid="invite-response-delete"><Trash2 className="size-4" aria-hidden="true" /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <p className="mt-4 rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground" data-testid="invite-manage-rsvp-off">{t('inv.manage.rsvp_off', 'You did not ask for responses. Switch it on via Edit invitation.')}</p>
      )}

      <div className="mt-6 space-y-2">
        {!cancelled && (
          <>
            <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => setShareOpen(true)} data-testid="invite-manage-share"><Share2 className="size-4" aria-hidden="true" />{t('inv.manage.share', 'Share invitation')}</Button>
            <Button variant="outline" className="h-12 w-full rounded-xl" render={<Link href={`/invites/${inv.id}/edit`} data-testid="invite-manage-edit" />} nativeButton={false}><Pencil className="size-4" aria-hidden="true" />{t('inv.manage.edit', 'Edit invitation')}</Button>
          </>
        )}
        <Button variant="outline" className="h-12 w-full rounded-xl" render={<a href={`/invite/${inv.token}`} target="_blank" rel="noopener noreferrer" data-testid="invite-manage-view" />} nativeButton={false}><Eye className="size-4" aria-hidden="true" />{t('inv.manage.view', 'View as guest')}</Button>
        {!cancelled && inv.wishlist?.active && inv.wishlist?.token && (
          <Button variant="outline" className="h-12 w-full rounded-xl" render={<Link href={sharedWishlistHref(inv.wishlist.token)} data-testid="invite-manage-wishlist" />} nativeButton={false}><Gift className="size-4" aria-hidden="true" />{t('inv.wl.view', 'View Wishlist')}</Button>
        )}
        {!cancelled && inv.wishlist?.enabled && !inv.wishlist?.active && <p className="rounded-xl bg-muted px-3 py-2.5 text-xs" data-testid="invite-manage-wishlist-inactive">{t('inv.wl.inactive', '')}</p>}
        {!cancelled && <Button variant="ghost" className="h-12 w-full rounded-xl text-destructive" onClick={() => setCancelOpen(true)} data-testid="invite-manage-cancel"><XCircle className="size-4" aria-hidden="true" />{t('inv.manage.cancel', 'Cancel invitation')}</Button>}
      </div>

      <Sheet open={shareOpen} onOpenChange={(o) => { if (!o) setShareOpen(false); }}>
        {shareOpen && (
          <SheetContent data-testid="invite-share-sheet">
            <SheetHeader><SheetTitle className="text-lg font-bold">{t('inv.share.title', 'Share invitation')}</SheetTitle></SheetHeader>
            <SheetBody className="px-5 pb-5"><InviteSharePanel invite={inv} t={t} compact /></SheetBody>
          </SheetContent>
        )}
      </Sheet>

      <ConfirmSheet open={cancelOpen} testId="invite-cancel-confirm" title={t('inv.manage.cancel_q', 'Cancel this invitation?')} text={t('inv.manage.cancel_text', '')}
        yes={t('inv.manage.cancel_yes', 'Yes, cancel')} no={t('inv.manage.cancel_no', 'Keep invitation')} busy={cancel.isPending}
        onClose={() => setCancelOpen(false)} onYes={() => cancel.mutate(undefined, { onSuccess: () => setCancelOpen(false), onError: () => { setCancelOpen(false); fail(); } })} />
      <ConfirmSheet open={!!deleting} testId="invite-delete-confirm" title={t('inv.manage.delete_q', 'Delete this response?')} text={deleting?.name}
        yes={t('inv.manage.delete_yes', 'Delete')} no={t('inv.manage.close', 'Close')} busy={remove.isPending}
        onClose={() => setDeleting(null)} onYes={() => remove.mutate({ rid: deleting?.id }, { onSuccess: () => setDeleting(null), onError: () => { setDeleting(null); fail(); } })} />

      <Sheet open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        {editing && (
          <SheetContent data-testid="invite-correct-sheet">
            <SheetHeader><SheetTitle className="text-lg font-bold">{t('inv.manage.correct', 'Correct')}</SheetTitle></SheetHeader>
            <SheetBody className="space-y-3 px-5 pb-4">
              <label className="block text-sm font-semibold">{t('inv.rsvp.name', 'Your name')}
                <Input className="mt-1 h-11" maxLength={60} value={editing.name} onChange={(e) => setEditing((x) => ({ ...x, name: e.target.value }))} data-testid="invite-correct-name" />
              </label>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {['yes', 'maybe', 'no'].map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={editing.status === s} onClick={() => setEditing((x) => ({ ...x, status: s }))}
                    className={`h-11 rounded-xl border text-xs font-semibold ${editing.status === s ? `border-transparent ${TONE[s]}` : 'border-border'}`} data-testid={`invite-correct-${s}`}>{t(...LABEL[s])}</button>
                ))}
              </div>
              {inv.rsvp_allow_guests && editing.status === 'yes' && (
                <label className="block text-sm font-semibold">{t('inv.rsvp.guests', 'Number of guests')}
                  <select className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={editing.guests} onChange={(e) => setEditing((x) => ({ ...x, guests: Number(e.target.value) }))} data-testid="invite-correct-guests">
                    {Array.from({ length: MAX_GUESTS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
              <label className="block text-sm font-semibold">{t('inv.rsvp.note', 'Note (optional)')}
                <textarea className="mt-1 min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" maxLength={250} value={editing.note} onChange={(e) => setEditing((x) => ({ ...x, note: e.target.value }))} />
              </label>
            </SheetBody>
            <SheetFooter>
              <Button className="h-12 w-full rounded-xl" disabled={correct.isPending || !editing.name.trim()} data-testid="invite-correct-save"
                onClick={() => correct.mutate({ rid: editing.id, body: { name: editing.name, status: editing.status, guests: editing.guests, note: editing.note || null } }, { onSuccess: () => setEditing(null), onError: () => { setEditing(null); fail(); } })}>
                {t('inv.manage.save', 'Save')}
              </Button>
            </SheetFooter>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
}
