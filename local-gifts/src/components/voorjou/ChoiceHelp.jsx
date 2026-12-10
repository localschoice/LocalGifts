'use client';

/**
 * Haarlem pilot "Voor jou" - the one reusable question component for Q01 / Q02 and its click flow into the existing Give journey
 * (00_Choice_Help_Placement_and_Click_Flow.pdf). A tap resolves the answer with lib/voorJou/giveShortcut.js; when the recipient (only
 * where essential) or the budget is still unknown a compact sheet asks just that, then Give Step 3 (/give/review) opens with the
 * answers applied. Closing the sheet before the end applies nothing and leaves the customer where they were.
 *
 *   - QuestionChips: the question with its options (single select) and an optional Overslaan.
 *   - useChoiceHelpFlow: the click flow + the follow-up sheet.
 *   - ChoiceHelpEntry: the customer-initiated entry for Home / Discover ("Ontdek iets leuks dichtbij"), exempt from the caps.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useGiveTaxonomy3 } from '@/hooks/useGive3';
import { GIVE3_BUDGET_BANDS } from '@/lib/give3Budget';
import { planShortcut, SHORTCUT_OPTIONS, RECIPIENT_ANSWERS } from '@/lib/voorJou/giveShortcut';
import { questionSessionId } from '@/lib/voorJou/questionSession';
import { lgCustomerApi } from '@/services/customerApi';
import { cn } from '@/lib/utils';

const CHIP = 'min-h-11 rounded-full border border-border bg-background px-4 text-sm font-semibold text-navy transition-colors hover:border-primary/60 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60';

/** Fire-and-forget question event for a signed-in customer (a failed log never blocks the customer). */
export function recordQuestionEvent(session, body) {
  if (!session) return;
  lgCustomerApi.postQuestionEvent({ session_id: questionSessionId(), ...body }).catch(() => {});
}

export function QuestionChips({ questionId, onChoose, onSkip, busy = false, testId }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-3" data-testid={testId ?? `vj-question-${questionId}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-extrabold leading-snug text-navy">{t(`vj.q.${questionId}.title`)}</h3>
        {onSkip && (
          <button type="button" onClick={onSkip} className="-mr-1 -mt-1 flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-muted-foreground underline underline-offset-2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="vj-question-skip">
            {t('vj.skip', 'Skip')}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {SHORTCUT_OPTIONS[questionId].map((o) => (
          <button key={o} type="button" disabled={busy} onClick={() => onChoose(o)} className={cn(CHIP, 'px-3 leading-tight')} data-testid={`vj-opt-${questionId}-${o}`}>
            {t(`vj.q.${questionId}.${o}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * @param {{ placement: 'voor_jou'|'home'|'discover', proactive: boolean }} opts
 * @returns {{ choose: (questionId: string, option: string) => void, sheet: JSX.Element }}
 */
export function useChoiceHelpFlow({ placement, proactive }) {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const { session } = useCustomerAuth();
  const { data: tax } = useGiveTaxonomy3();
  const applyShortcut = useGive3Store((s) => s.applyShortcut);
  const [pending, setPending] = useState(null); // { questionId, option, recipient?, next }

  const finish = (answer) => {
    const state = useGive3Store.getState();
    const plan = planShortcut(state, tax, answer);
    if (!plan) return;
    if (plan.next !== 'results') {
      setPending({ ...answer, next: plan.next });
      return;
    }
    setPending(null);
    applyShortcut(plan.patch);
    router.push('/give/review');
  };

  const choose = (questionId, option) => {
    recordQuestionEvent(session, { question_id: questionId, event: 'answered', answer: option, proactive, placement });
    finish({ questionId, option });
  };

  const close = () => setPending(null); // nothing applied: the customer stays where they were
  const bands = GIVE3_BUDGET_BANDS.filter((b) => b.key !== 'any');
  const sheet = (
    <Sheet open={!!pending} onOpenChange={(open) => { if (!open) close(); }}>
      {pending && (
        <SheetContent data-testid={`vj-followup-${pending.next}`}>
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-navy">
              {pending.next === 'recipient' ? t('vj.recipient.title', 'Who are you looking for something for?') : t('vj.budget.title', 'What is your budget?')}
            </SheetTitle>
            <button type="button" onClick={close} aria-label={t('vj.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="vj-followup-close">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="px-5 pb-6">
            {pending.next === 'recipient' ? (
              <div className="grid gap-2">
                {RECIPIENT_ANSWERS.map((r) => (
                  <button key={r} type="button" onClick={() => finish({ questionId: pending.questionId, option: pending.option, recipient: r })} className={CHIP} data-testid={`vj-recipient-${r}`}>
                    {t(`vj.recipient.${r}`)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {bands.map((b) => (
                  <button key={b.key} type="button" onClick={() => finish({ ...pending, budgetBand: b.key })} className={CHIP} data-testid={`vj-budget-${b.key}`}>
                    {locale === 'nl' ? b.nl : b.en}
                  </button>
                ))}
                <button type="button" onClick={() => finish({ ...pending, budgetBand: 'any' })} className={cn(CHIP, 'col-span-2')} data-testid="vj-budget-any">
                  {t('vj.budget.all', 'All budgets')}
                </button>
              </div>
            )}
          </SheetBody>
        </SheetContent>
      )}
    </Sheet>
  );
  return { choose, sheet, ready: !!tax };
}

/** Customer-initiated choice help (Home / Discover / Voor jou cold start): closed until the customer opens it; never counted as proactive. */
export function ChoiceHelpEntry({ placement, className }) {
  const { t } = useLocalization();
  const [open, setOpen] = useState(false);
  const { choose, sheet, ready } = useChoiceHelpFlow({ placement, proactive: false });
  return (
    <section className={cn('rounded-2xl bg-accent/60 p-4 ring-1 ring-primary/10', className)} data-testid={`vj-help-${placement}`}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-primary"><Sparkles className="size-[18px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-extrabold leading-snug text-navy">{t('vj.help.title', 'Discover something special nearby')}</h2>
          {!open && <p className="mt-0.5 text-sm text-muted-foreground">{t('vj.help.text')}</p>}
        </div>
      </div>
      {open ? (
        <div className="mt-3">
          <QuestionChips questionId="Q01" busy={!ready} onChoose={(o) => choose('Q01', o)} testId={`vj-help-${placement}-q01`} />
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid={`vj-help-${placement}-open`}>
          {t('vj.help.open', 'Help me choose')}
        </button>
      )}
      {sheet}
    </section>
  );
}
