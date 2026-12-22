'use client';

/**
 * Voor jou (Haarlem pilot, brief V7.2 START p3 + 02_UI_Mockups p1; client answers 10 Dec 2026). Replaces the Profiel tab for signed-in
 * customers; the profile page itself stays at /profile behind the icon top-right.
 *
 * Never blank. Every card comes from data that already exists and is hidden when it has nothing real to show; real actions come first:
 *   1. Unused Gifts        My Gifts (received + bought, active statuses = still usable, partially used included)
 *   2. Calendar moments    Gift Calendar moments in the next 30 days whose Gift is still needed (an open checkout resumes)
 *   3. Invitations         own active invitations that need the organiser: RSVP open with no reply yet (share it), or the event within
 *                          7 days with replies (check who is coming). Past / cancelled ones never show.
 *   4. One optional question (Q03 after a verified redemption, else Q01 / Q02 inside the shared caps; server decides for accounts,
 *      this browser session for guests)
 *   5. Gift suggestions    the ordinary Discover result for the applied location (latest positive Q03 as a bounded tie-break)
 * Nothing is stored as a "task": a card disappears only when its source data changes (opening a card completes nothing).
 * Cold start (guest / new account, no actions): the greeting, local inspiration and the customer-initiated choice help.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usageCopy } from '@/lib/i18n/usage';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { User, Gift as GiftIcon, CalendarHeart, Mail, ChevronRight, ImageOff, Check } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { useCalendarQuery } from '@/hooks/useGiftCalendar';
import { useMyInvites } from '@/hooks/useInvites';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useGive3Store } from '@/stores/give3Store';
import { selectionParams } from '@/lib/regionSelection';
import { giveEntryHref, occasionTitle, resumeCheckoutHref, rememberCheckoutToResume } from '@/lib/calendarGive';
import { knownContext, suggestionContext } from '@/lib/voorJou/giveShortcut';
import { questionSessionId, guestQuestion, markGuestShown, markGuestClosed } from '@/lib/voorJou/questionSession';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { giftDetailHref, cardPriceLabel } from '@/lib/giftAmounts';
import { formatEuro } from '@/lib/formatCustomer';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { QuestionChips, useChoiceHelpFlow, ChoiceHelpEntry, recordQuestionEvent } from './ChoiceHelp';

const CARD = 'rounded-2xl bg-card p-4 shadow-sm ring-1 ring-black/5';
const LINK = 'mt-2 inline-flex min-h-11 items-center gap-0.5 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const DAY_MS = 86400000;

function ActionCard({ icon: Icon, title, text, href, cta, onClick, testId, extraHref = null, extraCta = null }) {
  return (
    <article className={CARD} data-testid={testId}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-primary"><Icon className="size-[18px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-extrabold leading-snug text-navy">{title}</h3>
          {text && <p className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{text}</p>}
          <Link href={href} onClick={onClick} className={LINK} data-testid={`${testId}-cta`}>
            {cta} <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
          {extraHref && (
            <Link href={extraHref} className={`${LINK} ml-4`} data-testid={`${testId}-extra`}>
              {extraCta} <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

// ─── Real actions ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function useUnusedGifts(enabled) {
  // Same endpoint + query keys as My Gifts (hooks/useMyGifts.js), so the cache is shared.
  const opts = (tab) => ({ queryKey: ['my-gifts', tab, 'active'], queryFn: () => lgCustomerApi.myGifts({ tab, filter: 'active' }).then((r) => r.data), enabled });
  const received = useQuery(opts('received'));
  const bought = useQuery(opts('bought'));
  const items = [...(received.data?.items ?? []), ...(bought.data?.items ?? [])];
  const total = (received.data?.total ?? 0) + (bought.data?.total ?? 0);
  return { items, total, loading: enabled && (received.isLoading || bought.isLoading) };
}

function upcomingMoments(moments) {
  return (moments ?? [])
    .filter((m) => m.status === 'needed' && Number.isFinite(m.days_remaining) && m.days_remaining >= 0 && m.days_remaining <= 30)
    .sort((a, b) => (a.type === b.type ? 0 : a.type === 'personal_date' ? -1 : 1) || a.days_remaining - b.days_remaining)
    .slice(0, 2);
}

/** The organiser's invitations that need them now (derived from the invitation itself, never stored). */
export function invitationActions(invites, now = new Date()) {
  const soon = (d) => d && Date.parse(`${d}T23:59:59Z`) - now.getTime() <= 7 * DAY_MS;
  const out = [];
  for (const inv of invites ?? []) {
    if (inv.lifecycle !== 'active' || !inv.rsvp_enabled) continue;
    const total = inv.totals?.total ?? 0;
    if (total === 0 && inv.rsvp_window?.new) out.push({ kind: 'share', inv });
    else if (total > 0 && soon(inv.event_date)) out.push({ kind: 'soon', inv });
  }
  return out.slice(0, 2);
}

function dayLabel(m, locale, t) {
  const date = new Date(`${m.date}T00:00:00Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const when = m.days_remaining === 0 ? t('vj.cal.today', 'Today') : m.days_remaining === 1 ? t('vj.cal.tomorrow', 'tomorrow') : t('vj.cal.in_days', 'in {n} days').replace('{n}', m.days_remaining);
  return `${date} · ${when}`;
}

// ─── Questions ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function Q03Card({ question, onDone }) {
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  const [picked, setPicked] = useState([]);
  const [state, setState] = useState('idle'); // idle | saving | done | error
  const toggle = (o) => setPicked((cur) => {
    const exclusive = o === 'maybe' || o === 'prefer_new';
    if (cur.includes(o)) return cur.filter((x) => x !== o);
    if (exclusive) return [o];
    return [...cur.filter((x) => x !== 'maybe' && x !== 'prefer_new'), o];
  });
  const submit = async () => {
    setState('saving');
    try {
      await lgCustomerApi.postReturnFeedback({ gift_instance_id: question.gift_instance_id, options: picked, session_id: questionSessionId(), placement: 'voor_jou', proactive: true });
      setState('done');
    } catch (err) {
      setState(err?.response?.status === 409 ? 'done' : 'error');
    }
  };
  const skip = () => {
    recordQuestionEvent(session, { question_id: 'Q03', event: 'skipped', gift_instance_id: question.gift_instance_id, placement: 'voor_jou', proactive: true });
    onDone();
  };
  if (state === 'done') {
    return <p className={cn(CARD, 'flex items-center gap-2 text-sm font-semibold text-navy')} role="status" data-testid="vj-q03-thanks"><Check className="size-4 text-primary" aria-hidden="true" />{t('vj.q.Q03.thanks')}</p>;
  }
  return (
    <section className={cn(CARD, 'space-y-3')} data-testid="vj-question-Q03" aria-labelledby="vj-q03-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="vj-q03-title" className="text-base font-extrabold leading-snug text-navy">{t('vj.q.Q03.title')}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{question.location_name ? t('vj.q.Q03.text').replace('{name}', question.location_name) : t('vj.q.Q03.text_plain')}</p>
        </div>
        <button type="button" onClick={skip} className="-mr-1 -mt-1 flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-muted-foreground underline underline-offset-2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="vj-question-skip">{t('vj.skip', 'Skip')}</button>
      </div>
      <p className="text-xs text-muted-foreground">{t('vj.q.Q03.hint')}</p>
      <div className="grid gap-2" role="group" aria-labelledby="vj-q03-title">
        {['return', 'give', 'maybe', 'prefer_new'].map((o) => {
          const on = picked.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => toggle(o)} data-testid={`vj-opt-Q03-${o}`}
              className={cn('flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary bg-accent text-primary' : 'border-border bg-background text-navy')}>
              <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-md border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{on && <Check className="size-3.5" aria-hidden="true" />}</span>
              {t(`vj.q.Q03.${o}`)}
            </button>
          );
        })}
      </div>
      {state === 'error' && <p role="alert" className="text-sm font-semibold text-destructive">{t('vj.q.error')}</p>}
      <button type="button" disabled={!picked.length || state === 'saving'} onClick={submit} className="min-h-11 w-full rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="vj-q03-confirm">
        {t('vj.q.Q03.confirm', 'Confirm')}
      </button>
    </section>
  );
}

/** The one proactive question for this visit: { question_id, ... } or null. Records "shown" once per question. */
function useProactiveQuestion(session, authLoading, context) {
  const sessionId = useMemo(() => (typeof window === 'undefined' ? null : questionSessionId()), []);
  const flags = { known_occasion: context.occasion ? '1' : undefined, known_preference: context.preference ? '1' : undefined, known_recipient: context.recipient ? '1' : undefined };
  const q = useQuery({
    queryKey: ['voor-jou-question', sessionId, flags],
    queryFn: () => lgCustomerApi.voorJouQuestion({ session_id: sessionId, ...flags }).then((r) => r.data?.question ?? null),
    enabled: !!session && !!sessionId,
    staleTime: Infinity,
    retry: false,
  });
  const [guestQ, setGuestQ] = useState(null);
  useEffect(() => {
    if (authLoading || session) return;
    setGuestQ(guestQuestion(context)); // eslint-disable-line react-hooks/set-state-in-effect -- sessionStorage is only readable after mount
  }, [authLoading, session, context.occasion, context.preference, context.recipient]); // eslint-disable-line react-hooks/exhaustive-deps
  const serverQ = q.data ?? null;
  const question = useMemo(() => (session ? serverQ : guestQ ? { question_id: guestQ } : null), [session, serverQ, guestQ]);
  const shownRef = useRef(null);
  useEffect(() => {
    if (!question) return;
    const key = `${question.question_id}:${question.gift_instance_id ?? ''}`;
    if (shownRef.current === key) return;
    shownRef.current = key;
    if (session) recordQuestionEvent(session, { question_id: question.question_id, event: 'shown', gift_instance_id: question.gift_instance_id, placement: 'voor_jou', proactive: true });
    else markGuestShown(question.question_id);
  }, [question, session]);
  return question;
}

// ─── Suggestions ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function SuggestionCard({ gift }) {
  const { t, locale } = useLocalization();
  const title = (locale === 'nl' ? gift.title_nl || gift.title_en : gift.title_en || gift.title_nl) || '';
  const imageUrl = resolveGiftImageUrl(gift);
  return (
    <Link href={giftDetailHref(gift)} className="group flex h-full flex-col overflow-hidden rounded-xl bg-background shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="vj-suggestion">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        {isVoucherGift(gift) ? <VoucherFill gift={gift} locale={locale} />
          : imageUrl ? <Image src={imageUrl} alt={title} fill sizes="(min-width: 1024px) 220px, 45vw" className="object-cover" unoptimized />
            : <div className="flex h-full w-full items-center justify-center text-muted-foreground/30"><ImageOff className="size-7" aria-hidden="true" /></div>}
      </div>
      <div className="flex flex-1 flex-col px-2 pb-2 pt-1.5">
        <p className="line-clamp-2 text-[13px] font-bold leading-tight text-navy [overflow-wrap:anywhere]">{title}</p>
        {gift.location?.name && <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{gift.location.name}</p>}
        <p className="mt-1 text-[15px] font-extrabold text-foreground">{cardPriceLabel(gift, formatEuro)}</p>
        <span className="sr-only">{gift.type === 'offer' ? t('gift.card.offer_badge', 'Offer') : t('gift.card.value_badge', 'Value')}</span>
      </div>
    </Link>
  );
}

function Suggestions({ referencePoint, context, coldStart }) {
  const { t } = useLocalization();
  const params = { lat: referencePoint?.lat, lng: referencePoint?.lng, ...selectionParams(referencePoint), context, limit: 6 };
  const q = useQuery({
    queryKey: ['voor-jou-suggestions', params],
    queryFn: () => lgCustomerApi.voorJouSuggestions(params).then((r) => r.data),
    enabled: !!referencePoint,
    staleTime: 60_000,
  });
  const gifts = q.data?.gifts ?? [];
  const title = coldStart ? t('vj.suggest.local_title', 'Local inspiration') : t('vj.suggest.title', 'Maybe something for you');
  return (
    <section className="space-y-3" data-testid="vj-suggestions" aria-labelledby="vj-suggest-title">
      <h2 id="vj-suggest-title" className="text-lg font-extrabold text-navy">{title}</h2>
      {(q.isLoading || !referencePoint) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
      )}
      {q.data && gifts.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{gifts.map((g) => <SuggestionCard key={g.id} gift={g} />)}</div>
      )}
      {(q.isError || (q.data && gifts.length === 0)) && (
        <div className={CARD} data-testid="vj-suggestions-empty">
          <p className="text-sm text-muted-foreground">{t('vj.suggest.empty')}</p>
          <div className="mt-2 flex flex-wrap gap-x-4">
            <Link href="/discover/location" className={LINK} data-testid="vj-suggestions-broaden">{t('vj.suggest.broaden')} <ChevronRight className="size-4" aria-hidden="true" /></Link>
            <Link href="/discover" className={LINK} data-testid="vj-suggestions-later">{t('vj.suggest.later')} <ChevronRight className="size-4" aria-hidden="true" /></Link>
          </div>
        </div>
      )}
    </section>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function VoorJouScreen() {
  const { t, locale } = useLocalization();
  const { session, loading: authLoading } = useCustomerAuth();
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const momentKey = useGive3Store((s) => s.momentKey);
  const momentNeutral = useGive3Store((s) => s.momentNeutral);
  const occasionKey = useGive3Store((s) => s.occasionKey);
  const preferenceKeys = useGive3Store((s) => s.preferenceKeys);
  const relationshipKey = useGive3Store((s) => s.relationshipKey);
  const giveState = { momentKey, momentNeutral, occasionKey, preferenceKeys, relationshipKey };
  const context = knownContext(giveState);
  const signedIn = !!session;

  const unused = useUnusedGifts(signedIn);
  const calendar = useCalendarQuery();
  const moments = signedIn ? upcomingMoments(calendar.data?.moments) : [];
  const invites = useMyInvites(signedIn);
  const inviteActions = signedIn ? invitationActions(invites.data?.invites) : [];

  const question = useProactiveQuestion(session, authLoading, context);
  const [closedQuestion, setClosedQuestion] = useState(false);
  const flow = useChoiceHelpFlow({ placement: 'voor_jou', proactive: true });
  const visibleQuestion = closedQuestion ? null : question;
  const closeQuestion = () => { setClosedQuestion(true); if (!session) markGuestClosed(); };

  const hasActions = unused.total > 0 || moments.length > 0 || inviteActions.length > 0;
  const firstGift = unused.items[0];

  return (
    <div className="mx-auto w-full max-w-lg space-y-5 p-4 pb-24 lg:max-w-3xl lg:p-8" data-testid="voor-jou">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-extrabold leading-tight text-navy">{t('vj.title', 'For you')}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground" data-testid="vj-greeting">{t('vj.greeting', 'Good to see you.')}</p>
        </div>
        <Link href="/profile" aria-label={t('vj.profile_aria', 'My profile')} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-primary ring-1 ring-primary/15 transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="vj-profile-link">
          <User className="size-5" aria-hidden="true" />
        </Link>
      </header>

      {!signedIn && !authLoading && (
        <div className={CARD} data-testid="vj-signin">
          <p className="text-sm text-muted-foreground">{t('vj.signin.text')}</p>
          <Link href="/sign-in?next=/voor-jou" className={LINK} data-testid="vj-signin-cta">{t('vj.signin.cta', 'Sign in')} <ChevronRight className="size-4" aria-hidden="true" /></Link>
        </div>
      )}

      {hasActions && (
        <section className="space-y-3" aria-labelledby="vj-ahead" data-testid="vj-actions">
          <h2 id="vj-ahead" className="text-lg font-extrabold text-navy">{t('vj.section.ahead')}</h2>
          {unused.total > 0 && (
            <ActionCard
              icon={GiftIcon}
              testId="vj-card-gifts"
              title={t('vj.gifts.title')}
              text={unused.total === 1 ? t('vj.gifts.one') : t('vj.gifts.many').replace('{n}', unused.total)}
              href={unused.total === 1 && firstGift ? `/my-gifts/${firstGift.id}` : '/my-gifts'}
              cta={unused.total === 1 ? t('vj.gifts.cta_one') : t('vj.gifts.cta_many')}
              // Gebruik & Contact V2.6 page 4: link from Voor jou to the same "Zo gebruik je jouw Gift" details (one Gift: straight to its block)
              extraHref={unused.total === 1 && firstGift ? `/my-gifts/${firstGift.id}#mygift-usage-guide` : null}
              extraCta={usageCopy(locale)('us.vj.how')}
            />
          )}
          {moments.map((m) => {
            const resume = resumeCheckoutHref(m);
            return (
              <ActionCard
                key={`${m.type}:${m.id}:${m.year}`}
                icon={CalendarHeart}
                testId="vj-card-calendar"
                title={t('vj.cal.title')}
                text={`${occasionTitle(m, locale, t)} · ${dayLabel(m, locale, t)}`}
                href={resume ?? giveEntryHref(m)}
                onClick={resume ? () => rememberCheckoutToResume(m) : undefined}
                cta={resume ? t('vj.cal.resume') : t('vj.cal.cta')}
              />
            );
          })}
          {inviteActions.map(({ kind, inv }) => (
            <ActionCard
              key={inv.id}
              icon={Mail}
              testId={`vj-card-invite-${kind}`}
              title={kind === 'share' ? t('vj.inv.share_title') : t('vj.inv.soon_title').replace('{title}', inv.title ?? '')}
              text={kind === 'share' ? t('vj.inv.share_text').replace('{title}', inv.title ?? '') : t('vj.inv.soon_text').replace('{yes}', inv.totals?.yes ?? 0).replace('{maybe}', inv.totals?.maybe ?? 0).replace('{no}', inv.totals?.no ?? 0)}
              href={`/invites/${inv.id}`}
              cta={t('vj.inv.cta')}
            />
          ))}
        </section>
      )}

      {visibleQuestion?.question_id === 'Q03' && <Q03Card key={visibleQuestion.gift_instance_id} question={visibleQuestion} onDone={closeQuestion} />}
      {(visibleQuestion?.question_id === 'Q01' || visibleQuestion?.question_id === 'Q02') && (
        <section className={cn(CARD, 'bg-accent/40')}>
          <QuestionChips
            questionId={visibleQuestion.question_id}
            busy={!flow.ready}
            onChoose={(o) => { if (!session) markGuestClosed(); flow.choose(visibleQuestion.question_id, o); }}
            onSkip={() => { recordQuestionEvent(session, { question_id: visibleQuestion.question_id, event: 'skipped', placement: 'voor_jou', proactive: true }); closeQuestion(); }}
          />
          {flow.sheet}
        </section>
      )}
      {/* Customer-initiated choice help (exempt from the caps); not next to a visible question, so only one question is ever on screen. */}
      {!visibleQuestion && <ChoiceHelpEntry placement="voor_jou" />}

      <Suggestions referencePoint={referencePoint} context={suggestionContext(giveState)} coldStart={!hasActions} />
    </div>
  );
}
