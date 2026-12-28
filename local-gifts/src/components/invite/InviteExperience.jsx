'use client';

/**
 * Invite V2: the full guest experience, shared by the public invitation page and the organiser's preview (so the preview is exactly what
 * guests see): the Invite Reveal, then - only when activated - the RSVP block, "Add to calendar" (.ics + Google Calendar), the route in
 * Google Maps and the Wishlist link. In `preview` mode nothing is sent and links do not leave the editor.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, Check, ChevronRight, Copy, Gift, HelpCircle, Route, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { inviteApi } from '@/lib/invite/api';
import { sharedWishlistHref, wishlistOwnerName } from '@/lib/invite/wishlistSeam';
import { buildIcs, formatShortDate, googleCalendarUrl, inviteUrl, mapsRouteUrl, MAX_GUESTS, readResponseToken, storeResponseToken } from '@/lib/invite/model';
import { InviteRevealStage } from './InviteRevealStage';
import { InviteGiftPresentation } from './InviteGiftPresentation';

const STATUS = [
  { key: 'yes', icon: Check, label: 'inv.rsvp.yes', fb: 'I’ll be there!', tone: 'border-[#2f8f4e] bg-[#eaf6ee] text-[#1d6b37] dark:text-[#7ed39a]' },
  { key: 'maybe', icon: HelpCircle, label: 'inv.rsvp.maybe', fb: 'Maybe', tone: 'border-[#d69b32] bg-[#fdf3e2] text-[#8a5b0b] dark:text-[#f0c26a]' },
  { key: 'no', icon: X, label: 'inv.rsvp.no', fb: 'I can’t make it', tone: 'border-muted-foreground/50 bg-muted text-foreground' },
];

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

function RsvpBlock({ view, token, t, locale, preview }) {
  const rsvp = view.rsvp ?? {};
  const [editToken, setEditToken] = useState(null);
  const [own, setOwn] = useState(null); // the guest's saved response
  const [editing, setEditing] = useState(true);
  const [form, setForm] = useState({ status: null, name: '', guests: 1, note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [justSent, setJustSent] = useState(false);

  // The personal edit link (?r=...) or the token saved on this device: load the existing response so editing never duplicates.
  useEffect(() => {
    if (preview || !token) return undefined;
    let stop = false;
    let fromUrl = null;
    try {
      const url = new URL(window.location.href);
      fromUrl = url.searchParams.get('r');
      if (fromUrl) {
        storeResponseToken(token, fromUrl);
        url.searchParams.delete('r');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
    } catch { /* ignore */ }
    const stored = fromUrl || readResponseToken(token);
    if (!stored) return undefined;
    inviteApi.ownResponse(token, stored).then((res) => {
      if (stop) return;
      const r = res.data?.response;
      if (!r) return;
      setEditToken(stored);
      setOwn(r);
      setForm({ status: r.status, name: r.name, guests: r.guests ?? 1, note: r.note ?? '' });
      setEditing(false);
    }).catch(() => {});
    return () => { stop = true; };
  }, [preview, token]);

  const canNew = rsvp.open_new;
  const canEdit = rsvp.open_edit;
  const closed = own ? !canEdit : !canNew;
  const editLink = editToken && token ? `${inviteUrl(token)}?r=${editToken}` : null;
  const host = wishlistOwnerName(view.sender_name);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!form.status) { setError(t('inv.rsvp.choose', 'Choose an answer.')); return; }
    if (!form.name.trim()) { setError(t('inv.rsvp.name_required', 'Please enter your name.')); return; }
    if (preview) { setError(t('inv.rsvp.preview_note', 'Example: responses are not sent from the preview.')); return; }
    setBusy(true);
    const body = { status: form.status, name: form.name.trim(), guests: rsvp.allow_guests && form.status === 'yes' ? Number(form.guests) || 1 : 1, note: form.note.trim() || null };
    try {
      if (own && editToken) {
        const res = await inviteApi.updateResponse(token, editToken, body);
        setOwn(res.data.response);
        toast.success(t('inv.rsvp.saved', 'Your response has been updated.'));
      } else {
        const res = await inviteApi.respond(token, body);
        storeResponseToken(token, res.data.edit_token);
        setEditToken(res.data.edit_token);
        setOwn(res.data.response);
      }
      setJustSent(true);
      setEditing(false);
    } catch (err) {
      const code = err?.response?.data?.error;
      setError(code === 'responses_closed' ? t('inv.rsvp.closed', 'Responses are now closed.') : t('inv.rsvp.failed', 'Your response could not be sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const statusLabel = (s) => { const x = STATUS.find((o) => o.key === s); return x ? t(x.label, x.fb) : ''; };

  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-4 text-card-foreground" data-testid="invite-rsvp" aria-labelledby="invite-rsvp-title">
      <h2 id="invite-rsvp-title" className="text-center text-xl font-extrabold">{t('inv.rsvp.question', 'Will you be joining us?')}</h2>
      <p className="mt-1 text-center text-sm text-muted-foreground">{host ? t('inv.rsvp.subtitle', 'Let {name} know if you’re coming.').replace('{name}', host) : t('inv.rsvp.subtitle_anon', 'Let the host know if you’re coming.')}</p>
      {rsvp.deadline && <p className="mt-1 text-center text-xs text-muted-foreground" data-testid="invite-rsvp-deadline">{t('inv.rsvp.by', 'Please respond by {date}.').replace('{date}', formatShortDate(rsvp.deadline, locale))}</p>}
      {/* RSVP retention (client 28 Dec 2026): guests see how long their answer is kept. */}
      <p className="mt-1 text-center text-xs text-muted-foreground" data-testid="invite-rsvp-retention">
        {(rsvp.retention?.kind ?? (view.event_date ? 'after_event' : 'undated')) === 'after_event'
          ? t('inv.rsvp.retention_event', 'Your response is kept until 30 days after the event and then deleted.')
          : t('inv.rsvp.retention_undated', 'This invitation has no date: your response is kept for at most 12 months and then deleted.')}
      </p>

      {own && !editing ? (
        <div className="mt-4 space-y-3" data-testid="invite-rsvp-done">
          {justSent && <p className="rounded-xl bg-[#eaf6ee] px-3 py-2 text-center text-sm font-semibold text-[#1d6b37] dark:text-[#7ed39a]" role="status" data-testid="invite-rsvp-sent">{t('inv.rsvp.sent', 'Your response has been sent.')}</p>}
          <div className="rounded-xl bg-muted px-3 py-2.5 text-sm">
            <p className="text-xs text-muted-foreground">{t('inv.rsvp.your_answer', 'Your response')}</p>
            <p className="font-bold" data-testid="invite-rsvp-own-status">{statusLabel(own.status)} · {own.name}{rsvp.allow_guests && own.status === 'yes' ? ` · ${own.guests === 1 ? t('inv.rsvp.person_one', '1 person') : t('inv.rsvp.persons', '{n} people').replace('{n}', own.guests)}` : ''}</p>
            {own.note && <p className="mt-0.5 text-muted-foreground">{own.note}</p>}
          </div>
          {editLink && (
            <div className="rounded-xl border border-dashed border-border p-3 text-xs" data-testid="invite-rsvp-edit-link">
              <p className="font-semibold">{t('inv.rsvp.edit_link', 'Your personal link to change your response:')}</p>
              <p className="mt-1 break-all text-muted-foreground" data-testid="invite-rsvp-edit-url">{editLink}</p>
              <p className="mt-1 text-muted-foreground">{t('inv.rsvp.edit_link_hint', 'Keep this link. Anyone with it can change your response.')}</p>
              <button type="button" onClick={async () => { if (await copyText(editLink)) toast.success(t('inv.share.copied', 'Link copied')); }} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 font-semibold" data-testid="invite-rsvp-copy-edit">
                <Copy className="size-3.5" aria-hidden="true" />{t('inv.rsvp.copy_link', 'Copy link')}
              </button>
            </div>
          )}
          {canEdit ? (
            <Button variant="outline" className="h-11 w-full rounded-xl" onClick={() => { setEditing(true); setJustSent(false); }} data-testid="invite-rsvp-edit">{t('inv.rsvp.edit', 'Edit response')}</Button>
          ) : (
            <p className="text-center text-sm font-semibold text-muted-foreground" data-testid="invite-rsvp-closed">{t('inv.rsvp.closed', 'Responses are now closed.')}</p>
          )}
        </div>
      ) : closed ? (
        <p className="mt-4 rounded-xl bg-muted px-3 py-3 text-center text-sm font-semibold" data-testid="invite-rsvp-closed">{t('inv.rsvp.closed', 'Responses are now closed.')}</p>
      ) : (
        <form className="mt-4 space-y-3" onSubmit={submit} noValidate data-testid="invite-rsvp-form">
          <div className="grid gap-2" role="radiogroup" aria-label={t('inv.rsvp.question', 'Will you be joining us?')}>
            {STATUS.map((o) => {
              const on = form.status === o.key;
              const Icon = o.icon;
              return (
                <button key={o.key} type="button" role="radio" aria-checked={on} onClick={() => setForm((f) => ({ ...f, status: o.key }))}
                  className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-sm font-semibold transition-colors ${on ? o.tone : 'border-border bg-background hover:bg-muted'}`}
                  data-testid={`invite-rsvp-${o.key}`}>
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{t(o.label, o.fb)}</span>
                  {on && <Check className="size-4" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <label className="block text-sm font-semibold">
            {t('inv.rsvp.name', 'Your name')}
            <Input className="mt-1 h-11" value={form.name} maxLength={60} autoComplete="name" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} data-testid="invite-rsvp-name" />
          </label>
          {rsvp.allow_guests && form.status === 'yes' && (
            <label className="block text-sm font-semibold">
              {t('inv.rsvp.guests', 'Number of guests')}
              <select className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.guests} onChange={(e) => setForm((f) => ({ ...f, guests: Number(e.target.value) }))} data-testid="invite-rsvp-guests">
                {Array.from({ length: MAX_GUESTS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n === 1 ? t('inv.rsvp.person_one', '1 person') : t('inv.rsvp.persons', '{n} people').replace('{n}', n)}</option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold">
            {t('inv.rsvp.note', 'Note (optional)')}
            <textarea className="mt-1 min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" maxLength={250} value={form.note} placeholder={t('inv.rsvp.note_ph', 'A short note for the host')} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} data-testid="invite-rsvp-note" />
          </label>
          {error && <p className="text-sm font-semibold text-destructive" role="alert" data-testid="invite-rsvp-error">{error}</p>}
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="invite-rsvp-send">
            {own ? t('inv.rsvp.edit', 'Edit response') : t('inv.rsvp.send', 'Send response')}
          </Button>
        </form>
      )}
    </section>
  );
}

export function InviteExperience({ view, locale, t, token = null, preview = false, replayKey = 0 }) {
  const [revealed, setRevealed] = useState(false);
  const [side, setSide] = useState('front');
  const [giftOpen, setGiftOpen] = useState(false); // V9: the code-free Gift of a Gift-linked invitation
  const url = token ? inviteUrl(token) : undefined;
  const ics = useMemo(() => buildIcs(view, { url, uid: token ?? 'preview' }), [view, url, token]);
  const gcal = useMemo(() => googleCalendarUrl(view, { url }), [view, url]);
  const route = mapsRouteUrl(view);
  const host = wishlistOwnerName(view.sender_name);
  const cancelled = view.lifecycle === 'cancelled';

  function downloadIcs() {
    if (!ics) return;
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(view.title || 'uitnodiging').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'uitnodiging'}.ics`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  return (
    <div data-testid="invite-experience" data-preview={preview ? 'true' : 'false'}>
      <InviteRevealStage key={replayKey} view={view} locale={locale} t={t} side={side} onSideChange={setSide} onReady={() => setRevealed(true)}
        backAction={view.gift?.available ? (
          <Button onClick={() => setGiftOpen(true)} className="h-12 w-full gap-2 rounded-xl text-base font-semibold" data-testid="invite-view-gift">
            <Gift className="size-4" aria-hidden="true" />{t('gi.view_gift', 'View the Gift')}
          </Button>
        ) : null} />
      {view.gift && !view.gift.available && revealed && <p className="mt-1 text-center text-sm text-muted-foreground" data-testid="invite-gift-unavailable">{t('gi.gift.unavailable', 'The Gift that came with this invitation is no longer available.')}</p>}
      {giftOpen && view.gift?.available && <InviteGiftPresentation gift={view.gift} view={view} locale={locale} t={t} onClose={() => setGiftOpen(false)} />}

      <div className={`transition-opacity duration-500 ${revealed ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!revealed} data-testid="invite-after-reveal">
        {view.lifecycle === 'past' && <p className="mt-2 text-center text-sm text-muted-foreground" data-testid="invite-past-note">{t('inv.guest.past', 'This moment has already taken place.')}</p>}

        {!cancelled && view.rsvp?.enabled && <RsvpBlock view={view} token={token} t={t} locale={locale} preview={preview} />}

        {!cancelled && (ics || route) && (
          <div className="mt-4 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2" data-testid="invite-actions">
            {ics && (
              <details className="group relative" data-testid="invite-calendar">
                <summary className="flex h-12 cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  <CalendarPlus className="size-4 text-primary" aria-hidden="true" />{t('inv.guest.calendar', 'Add to calendar')}
                </summary>
                <div className="mt-1 grid gap-1 rounded-xl border border-border bg-popover p-1 text-sm shadow-sm">
                  <button type="button" onClick={downloadIcs} className="rounded-lg px-3 py-2.5 text-left hover:bg-muted" data-testid="invite-calendar-ics">{t('inv.guest.calendar_ics', 'Calendar file (.ics)')}</button>
                  {gcal && <a href={preview ? undefined : gcal} target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-2.5 hover:bg-muted" data-testid="invite-calendar-google" data-href={gcal}>{t('inv.guest.calendar_google', 'Google Calendar')}</a>}
                </div>
              </details>
            )}
            {route && (
              <a href={preview ? undefined : route} data-href={route} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-semibold" data-testid="invite-route-button">
                <Route className="size-4 text-primary" aria-hidden="true" />{t('inv.route', 'View route')}
              </a>
            )}
          </div>
        )}
        {!cancelled && ics && <p className="mt-2 text-center text-[11px] text-muted-foreground">{t('inv.guest.not_reservation', 'This date is not a confirmed reservation with a business.')}</p>}

        {!cancelled && view.wishlist?.token && (
          preview ? (
            <div className="mt-4 flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-sm font-semibold" data-testid="invite-wishlist-link">
              <Gift className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1">{host ? t('inv.wl.discover', 'Discover what {name} likes').replace('{name}', host) : t('inv.wl.discover_anon', 'Discover the Wishlist')}</span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
            </div>
          ) : (
            <Link href={sharedWishlistHref(view.wishlist.token)} className="mt-4 flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-sm font-semibold hover:bg-muted" data-testid="invite-wishlist-link">
              <Gift className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1">
                {host ? t('inv.wl.discover', 'Discover what {name} likes').replace('{name}', host) : t('inv.wl.discover_anon', 'Discover the Wishlist')}
                <span className="block text-xs font-normal text-muted-foreground">{t('inv.wl.no_obligation', 'No obligation, just a little inspiration.')}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
            </Link>
          )
        )}
      </div>
    </div>
  );
}
