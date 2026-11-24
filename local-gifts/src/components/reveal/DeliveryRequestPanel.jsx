'use client';

/**
 * Home Delivery for the recipient, on the existing revealed-Gift view (16 Nov 2026 master pack: recipient_gift / _closed / _request /
 * _pending / _status / _cancelled / _expired). One panel, driven by GET /api/lg/reveal/:token/delivery, through the original Gift link
 * with no account. Renders nothing for a Gift without a delivery promise.
 *
 * The server owns every rule (staffed intake with 15 minutes left, the purchase PC4, the moments, the hard 15-minute expiry); this panel
 * only shows the state and polls while a request waits.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck, Clock, CheckCircle2, XCircle, TimerOff, Loader2, Phone, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lgCustomerApi } from '@/services/customerApi';

const TZ = 'Europe/Amsterdam';

const C = {
  nl: {
    title: 'Thuisbezorging', paid: 'De bezorging is al betaald. Je betaalt niets extra.', allergens: 'Allergenen',
    request: 'Vraag bezorging aan', requestAgain: 'Vraag opnieuw aan',
    closed: 'Aanvragen kan tijdens openingstijden', reopens: (d) => `Je kunt weer aanvragen vanaf ${d}.`,
    noMoment: 'Geen bezorgmoment beschikbaar', noMomentHint: 'Probeer het later opnieuw of neem contact op met het restaurant.',
    momentNote: 'Je kiest een voorkeursmoment; het restaurant bevestigt het binnen 15 minuten.',
    postcode: 'Postcode', houseNumber: 'Huisnummer', suffix: 'Toevoeging', street: 'Straat', city: 'Plaats',
    date: 'Dag', window: 'Tijdvak', phone: 'Telefoonnummer', phoneHint: 'Alleen voor het restaurant, om de bezorging af te stemmen.',
    submit: 'Verstuur aanvraag', cancelForm: 'Annuleren',
    pending: 'Wacht op bevestiging', respondBy: (t) => `Reageert uiterlijk om ${t}`, provisional: (m) => `Voorkeur: ${m}`,
    confirmed: 'Bezorging bevestigd', agreed: (m) => `Bezorging: ${m}`, contact: 'Contact restaurant',
    cancelled: 'Bezorgverzoek geannuleerd', expired: 'Bezorgverzoek vervallen', stillValid: 'Je Gift blijft geldig.',
    cancelRequest: 'Aanvraag annuleren', cancelConfirm: 'Weet je zeker dat je deze bezorgaanvraag wilt annuleren? Je cadeau blijft geldig.',
    cancelYes: 'Ja, annuleren', cancelNo: 'Nee, behouden', cancelError: 'Annuleren lukte niet. Probeer het opnieuw.',
    afterAccept: 'Wil je de bestelling annuleren? Neem dan contact op met het restaurant.', cancelledByYou: 'Je hebt deze aanvraag geannuleerd.',
    completed: 'Bezorgd en verzilverd', handover: 'Laat bij de overhandiging je Gift QR of code zien.',
    preparing: 'Je bestelling wordt voorbereid.', on_the_way: 'Je bestelling is onderweg!', delivered: 'Je bestelling is bezorgd. Veel plezier ermee!',
    declined: 'De zaak kan je bestelling helaas niet aannemen.', expiredLong: 'De zaak heeft niet binnen 15 minuten gereageerd.', issue: 'Er is een probleem met de bezorging. Bekijk de actuele status.',
    statusLabel: { requested: 'Wacht op acceptatie', confirmed: 'Geaccepteerd', preparing: 'In voorbereiding', on_the_way: 'Onderweg', delivered: 'Bezorgd', declined: 'Bestelling geweigerd', expired: 'Niet op tijd geaccepteerd', cancelled: 'Bestelling geannuleerd', delivery_issue: 'Probleem met bezorging' },
    placed: 'Bestelling geplaatst', progress: 'Bestelvoortgang', ref: (r) => `Bestelling ${r}`,
    unavailable: 'Deze Gift kan niet meer worden bezorgd.',
    errors: {
      invalid_postcode: 'Vul een geldige postcode in, bijv. 1017 CJ.', postcode_area_mismatch: 'Deze postcode valt niet in het bezorggebied van deze Gift. Neem contact op met het restaurant.',
      invalid_house_number: 'Vul een geldig huisnummer in.', invalid_phone: 'Vul een geldig telefoonnummer in.', moment_unavailable: 'Dit moment is niet meer beschikbaar. Kies een ander moment.',
      intake_closed: 'Aanvragen kan nu niet: het restaurant is (bijna) gesloten.', request_already_active: 'Er loopt al een aanvraag.', gift_not_requestable: 'Deze Gift kan niet meer worden bezorgd.',
      generic: 'Versturen lukte niet. Probeer het opnieuw.',
    },
  },
  en: {
    title: 'Home delivery', paid: 'Delivery is already paid. You pay nothing extra.', allergens: 'Allergens',
    request: 'Request delivery', requestAgain: 'Request again',
    closed: 'Requests are possible during opening hours', reopens: (d) => `You can request again from ${d}.`,
    noMoment: 'No delivery moment available', noMomentHint: 'Try again later or contact the restaurant.',
    momentNote: 'You choose a preferred moment; the restaurant confirms it within 15 minutes.',
    postcode: 'Postcode', houseNumber: 'House number', suffix: 'Addition', street: 'Street', city: 'City',
    date: 'Day', window: 'Time window', phone: 'Phone number', phoneHint: 'Only for the restaurant, to arrange the delivery.',
    submit: 'Send request', cancelForm: 'Cancel',
    pending: 'Waiting for confirmation', respondBy: (t) => `Responds by ${t} at the latest`, provisional: (m) => `Preference: ${m}`,
    confirmed: 'Delivery confirmed', agreed: (m) => `Delivery: ${m}`, contact: 'Contact the restaurant',
    cancelled: 'Delivery request cancelled', expired: 'Delivery request expired', stillValid: 'Your Gift stays valid.',
    cancelRequest: 'Cancel request', cancelConfirm: 'Are you sure you want to cancel this delivery request? Your gift stays valid.',
    cancelYes: 'Yes, cancel', cancelNo: 'No, keep it', cancelError: 'Could not cancel. Try again.',
    afterAccept: 'Want to cancel the order? Please contact the restaurant.', cancelledByYou: 'You cancelled this request.',
    completed: 'Delivered and redeemed', handover: 'Show your Gift QR or code at the handover.',
    preparing: 'Your order is being prepared.', on_the_way: 'Your order is on the way!', delivered: 'Your order has been delivered. Enjoy!',
    declined: 'Unfortunately, the business cannot accept your order.', expiredLong: 'The business did not respond within 15 minutes.', issue: 'There is an issue with the delivery. Check the latest status.',
    statusLabel: { requested: 'Awaiting acceptance', confirmed: 'Accepted', preparing: 'Preparing', on_the_way: 'On the way', delivered: 'Delivered', declined: 'Order declined', expired: 'Not accepted in time', cancelled: 'Order canceled', delivery_issue: 'Delivery issue' },
    placed: 'Order placed', progress: 'Order progress', ref: (r) => `Order ${r}`,
    unavailable: 'This Gift can no longer be delivered.',
    errors: {
      invalid_postcode: 'Enter a valid postcode, e.g. 1017 CJ.', postcode_area_mismatch: 'This postcode is outside the delivery area of this Gift. Please contact the restaurant.',
      invalid_house_number: 'Enter a valid house number.', invalid_phone: 'Enter a valid phone number.', moment_unavailable: 'This moment is no longer available. Choose another one.',
      intake_closed: 'Requests are not possible right now: the restaurant is (almost) closed.', request_already_active: 'A request is already open.', gift_not_requestable: 'This Gift can no longer be delivered.',
      generic: 'Could not send. Try again.',
    },
  },
};

const time = (iso, loc) => new Intl.DateTimeFormat(loc === 'en' ? 'en-GB' : 'nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayLabel = (date, loc) => new Date(`${date}T12:00:00Z`).toLocaleDateString(loc === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const moment = (date, start, end, loc) => `${dayLabel(date, loc)}, ${start}–${end}`;

function RequestForm({ token, data, t, loc, onDone, onCancel }) {
  const first = data.moments[0];
  const [v, setV] = useState({ postcode: data.recipient_pc4 ?? '', house_number: '', house_suffix: '', street: '', city: '', date: first?.date ?? '', window: first ? `${first.windows[0].start}-${first.windows[0].end}` : '', phone: '' });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const set = (k) => (e) => { setV((x) => ({ ...x, [k]: e.target.value })); setError(''); };
  const day = data.moments.find((m) => m.date === v.date);

  // Street + city from the Dutch address register once postcode and number are complete (best effort; the fields stay editable).
  useEffect(() => {
    if (!/^[1-9][0-9]{3}\s?[A-Za-z]{2}$/.test(v.postcode.trim()) || !/^[1-9][0-9]{0,4}$/.test(v.house_number.trim())) return undefined;
    let live = true;
    const id = setTimeout(() => {
      lgCustomerApi.lookupRevealDeliveryAddress(token, v.postcode.trim(), v.house_number.trim()).then((r) => {
        const a = r.data?.address;
        if (live && a) setV((x) => ({ ...x, street: x.street || a.street || '', city: x.city || a.city || '' }));
      }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(id); };
  }, [token, v.postcode, v.house_number]);

  const submit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const [ws, we] = v.window.split('-');
    setSending(true);
    try {
      await lgCustomerApi.createRevealDelivery(token, { postcode: v.postcode, house_number: v.house_number, house_suffix: v.house_suffix, street: v.street, city: v.city, date: v.date, window_start: ws, window_end: we, phone: v.phone });
      onDone();
    } catch (err) {
      const code = err?.response?.data?.error;
      setError(t.errors[code] ?? t.errors.generic);
      onDone(true);
    } finally {
      setSending(false);
    }
  };

  const input = 'h-12 w-full rounded-xl border border-border bg-background px-3 text-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  return (
    <form onSubmit={submit} className="space-y-3 text-left" data-testid="delivery-form">
      <div className="grid grid-cols-[1fr_6rem_5rem] gap-2">
        <label className="text-xs font-semibold text-navy">{t.postcode}<input className={input} value={v.postcode} onChange={set('postcode')} autoComplete="postal-code" maxLength={7} required data-testid="delivery-postcode" /></label>
        <label className="text-xs font-semibold text-navy">{t.houseNumber}<input className={input} value={v.house_number} onChange={set('house_number')} inputMode="numeric" maxLength={5} required data-testid="delivery-house" /></label>
        <label className="text-xs font-semibold text-navy">{t.suffix}<input className={input} value={v.house_suffix} onChange={set('house_suffix')} maxLength={10} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-navy">{t.street}<input className={input} value={v.street} onChange={set('street')} autoComplete="address-line1" maxLength={120} data-testid="delivery-street" /></label>
        <label className="text-xs font-semibold text-navy">{t.city}<input className={input} value={v.city} onChange={set('city')} autoComplete="address-level2" maxLength={80} data-testid="delivery-city" /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-navy">{t.date}
          <select className={input} value={v.date} onChange={(e) => { const m = data.moments.find((x) => x.date === e.target.value); setV((x) => ({ ...x, date: e.target.value, window: m ? `${m.windows[0].start}-${m.windows[0].end}` : '' })); }} data-testid="delivery-date">
            {data.moments.map((m) => <option key={m.date} value={m.date}>{dayLabel(m.date, loc)}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-navy">{t.window}
          <select className={input} value={v.window} onChange={set('window')} data-testid="delivery-window-select">
            {(day?.windows ?? []).map((w) => <option key={w.start} value={`${w.start}-${w.end}`}>{w.start}–{w.end}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-xs font-semibold text-navy">{t.phone}
        <input className={input} value={v.phone} onChange={set('phone')} type="tel" autoComplete="tel" maxLength={20} required data-testid="delivery-phone" />
        <span className="mt-1 block font-normal text-muted-foreground">{t.phoneHint}</span>
      </label>
      <p className="text-xs text-muted-foreground">{t.momentNote}</p>
      {error && <p role="alert" className="text-sm font-medium text-destructive" data-testid="delivery-form-error">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={onCancel} className="h-12 flex-1 rounded-xl">{t.cancelForm}</Button>
        <Button type="submit" disabled={sending} className="h-12 flex-[2] rounded-xl font-semibold" data-testid="delivery-submit">
          {sending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{t.submit}
        </Button>
      </div>
    </form>
  );
}

export function DeliveryRequestPanel({ token, locale }) {
  const loc = locale === 'en' ? 'en' : 'nl';
  const t = C[loc];
  const qc = useQueryClient();
  const key = ['reveal-delivery', token];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => lgCustomerApi.revealDelivery(token).then((r) => r.data?.delivery ?? null),
    enabled: !!token,
    refetchInterval: (q) => (['requested', 'confirmed', 'preparing', 'on_the_way'].includes(q.state.data?.request?.status) ? 15000 : false),
  });
  const [formOpen, setFormOpen] = useState(false);
  // Answer 14: the recipient may cancel while the request still waits for the restaurant.
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);
  if (isLoading || !data) return null;

  const req = data.request;
  const status = req?.status === 'requested' && new Date(req.expires_at).getTime() <= now ? 'expired' : req?.status;
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const snap = data.snapshot ?? {};
  const allergens = loc === 'en' ? snap.allergens_en || snap.allergens_nl : snap.allergens_nl || snap.allergens_en;
  const ended = ['cancelled', 'expired', 'declined', 'delivery_issue'].includes(status);
  const canAsk = data.gift_state === 'valid' && (!req || ended);
  const reopen = data.intake?.reopens ? `${dayLabel(data.intake.reopens.date, loc)} ${data.intake.reopens.time}` : null;

  async function cancelRequest() {
    setCancelling(true);
    setCancelError(null);
    try {
      await lgCustomerApi.cancelRevealDelivery(token, { request_id: req.id });
      setConfirmCancel(false);
    } catch (err) {
      setCancelError(err?.response?.data?.error === 'contact_business' ? t.afterAccept : t.cancelError);
    } finally {
      setCancelling(false);
      refresh();
    }
  }

  let head = null;
  if (status === 'requested') {
    head = (
      <div className="space-y-1" data-testid="delivery-state" data-state="pending">
        <p className="inline-flex items-center gap-1.5 font-bold text-warning"><Clock className="size-4" aria-hidden="true" />{t.pending}</p>
        <p className="text-sm font-semibold text-navy">{t.respondBy(time(req.expires_at, loc))}</p>
        <p className="text-sm text-navy/75">{t.provisional(moment(req.preferred_date, req.window_start, req.window_end, loc))}</p>
        {!confirmCancel ? (
          <button type="button" onClick={() => { setCancelError(null); setConfirmCancel(true); }} className="min-h-11 text-sm font-semibold text-destructive underline underline-offset-2" data-testid="delivery-cancel">{t.cancelRequest}</button>
        ) : (
          <div className="space-y-2 rounded-xl border border-destructive/30 bg-background p-3" data-testid="delivery-cancel-confirm">
            <p className="text-sm text-navy">{t.cancelConfirm}</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={cancelling} onClick={() => setConfirmCancel(false)} className="h-11 flex-1 rounded-xl font-semibold" data-testid="delivery-cancel-no">{t.cancelNo}</Button>
              <Button disabled={cancelling} onClick={cancelRequest} className="h-11 flex-1 rounded-xl bg-destructive font-semibold text-white" data-testid="delivery-cancel-yes">{t.cancelYes}</Button>
            </div>
          </div>
        )}
        {cancelError && <p role="alert" className="text-sm font-medium text-destructive" data-testid="delivery-cancel-error">{cancelError}</p>}
      </div>
    );
  } else if (['confirmed', 'preparing', 'on_the_way', 'delivered'].includes(status)) {
    head = (
      <div className="space-y-1" data-testid="delivery-state" data-state={status}>
        <p className="inline-flex items-center gap-1.5 font-bold text-success"><CheckCircle2 className="size-4" aria-hidden="true" />{status === 'confirmed' ? t.confirmed : t[status]}</p>
        <p className="text-sm font-semibold text-navy">{t.agreed(req.agreed_date ? moment(req.agreed_date, req.agreed_window_start, req.agreed_window_end, loc) : moment(req.preferred_date, req.window_start, req.window_end, loc))}</p>
        <p className="inline-flex items-start gap-1.5 text-sm text-navy/75"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{[req.street, `${req.house_number}${req.house_suffix ? ` ${req.house_suffix}` : ''}`].filter(Boolean).join(' ')}, {req.full_postcode} {req.city ?? ''}</p>
        {['confirmed', 'preparing'].includes(status) && <p className="text-xs text-navy/75" data-testid="delivery-after-accept">{t.afterAccept}</p>}
        {data.business?.phone && <a href={`tel:${data.business.phone}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Phone className="size-4" aria-hidden="true" />{t.contact}: {data.business.phone}</a>}
        <p className="text-xs text-muted-foreground">{t.handover}</p>
      </div>
    );
  } else if (status === 'completed') {
    head = <p className="inline-flex items-center gap-1.5 font-bold text-success" data-testid="delivery-state" data-state="completed"><CheckCircle2 className="size-4" aria-hidden="true" />{t.completed}</p>;
  } else if (ended) {
    const Icon = status === 'expired' ? TimerOff : XCircle;
    head = (
      <div className="space-y-0.5" data-testid="delivery-state" data-state={status}>
        <p className="inline-flex items-center gap-1.5 font-bold text-navy"><Icon className="size-4" aria-hidden="true" />{{ cancelled: t.cancelled, expired: t.expired, declined: t.statusLabel.declined, delivery_issue: t.statusLabel.delivery_issue }[status]}</p>
        <p className="text-sm text-navy/75">{{ declined: t.declined, expired: t.expiredLong, delivery_issue: t.issue }[status] ?? (status === 'cancelled' && (req.events ?? []).some((e) => e.status === 'cancelled' && e.actor === 'recipient') ? t.cancelledByYou : '')} {t.stillValid}</p>
      </div>
    );
  }

  return (
    <section className="mt-5 space-y-3 rounded-2xl border border-border bg-muted/40 p-4 text-left" data-testid="delivery-panel" aria-labelledby="delivery-panel-title">
      <div className="flex items-start gap-2.5">
        <Truck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="delivery-panel-title" className="text-[15px] font-bold text-navy">{t.title}</h2>
          <p className="text-[13px] text-navy/75">{t.paid}</p>
          {allergens && <p className="mt-1 text-[13px] text-navy/80" data-testid="delivery-allergens"><span className="font-semibold">{t.allergens}: </span>{allergens}</p>}
        </div>
      </div>
      {head}
      {req && (req.events ?? []).length > 0 && (
        <div className="space-y-1" data-testid="delivery-timeline">
          <p className="text-xs font-semibold text-navy">{req.reference ? `${t.ref(req.reference)} · ` : ''}{t.progress}</p>
          <ol className="space-y-0.5">
            {req.events.map((e) => (
              <li key={`${e.status}-${e.at}`} className="flex justify-between gap-2 text-xs text-navy/80">
                <span>{e.status === 'requested' ? t.placed : t.statusLabel[e.status] ?? e.status}</span>
                <span className="tabular-nums text-muted-foreground">{new Intl.DateTimeFormat(loc === 'en' ? 'en-GB' : 'nl-NL', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(e.at))}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {data.gift_state === 'unavailable' && !req && <p className="text-sm text-muted-foreground">{t.unavailable}</p>}
      {canAsk && !formOpen && (
        !data.intake?.open ? (
          <div className="space-y-1" data-testid="delivery-closed">
            <Button disabled className="h-12 w-full rounded-xl font-semibold">{t.closed}</Button>
            {reopen && <p className="text-xs text-muted-foreground">{t.reopens(reopen)}</p>}
          </div>
        ) : data.moments.length === 0 ? (
          <div className="space-y-1" data-testid="delivery-no-moment">
            <Button disabled className="h-12 w-full rounded-xl font-semibold">{t.noMoment}</Button>
            <p className="text-xs text-muted-foreground">{t.noMomentHint}</p>
          </div>
        ) : (
          <Button onClick={() => setFormOpen(true)} className="h-12 w-full rounded-xl font-semibold" data-testid="delivery-request-cta">{ended ? t.requestAgain : t.request}</Button>
        )
      )}
      {canAsk && formOpen && data.intake?.open && data.moments.length > 0 && (
        <RequestForm token={token} data={data} t={t} loc={loc} onCancel={() => setFormOpen(false)} onDone={(failed) => { refresh(); if (!failed) setFormOpen(false); }} />
      )}
    </section>
  );
}
