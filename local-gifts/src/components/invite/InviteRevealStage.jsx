'use client';

/**
 * Invite Reveal (Invite V1 page 3, kept by V2): the existing V16 envelope and card animation, same classes (reveal-v10.css) and the same
 * timing (lib/reveal/cardMotion CARD_TIMING): the closed envelope (V9: cream, red LG wax seal) says "Je bent uitgenodigd" and the organiser,
 * the flap opens, the card slides out, the envelope falls away, the front settles, holds ~2 s and the same card turns to the invitation.
 * No Gift box and no Gift reveal. Afterwards the guest can view both sides again; a tap on the envelope skips ahead.
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { CARD_TIMING } from '@/lib/reveal/cardMotion';
import { haptic, HAPTIC } from '@/lib/reveal/haptics';
import { InviteCardFront } from './InviteCardFront';
import { InviteCardBack } from './InviteCardBack';
import { RevealEnvelope } from '@/components/reveal/envelope/RevealEnvelope';
import { envelopeTitle } from '@/lib/reveal/envelopeCopy';
import '@/components/reveal/v10/reveal-v10.css';
import './invite.css';

const ENVELOPE = ['closed', 'flap', 'rising', 'away'];

function reducedMotion() {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/**
 * @param props.backAction       V9: shown under the card while its back is visible (the Gift-linked "Bekijk de Gift"); null = standalone
 * @param props.envelopeVariant  'invitation' (default, red wax seal) | 'gift'; the closed envelope says "Je bent uitgenodigd" /
 *                               "You’re invited" + "Van [naam]" (V9 section 13, 3 Dec 2026), never the invitation title
 */
export function InviteRevealStage({ view, locale, t, startAt = 'envelope', onSideChange, side: controlledSide, onReady, envelopeVariant = 'invitation', backAction = null }) {
  const [phase, setPhase] = useState(startAt === 'card' ? 'card' : 'closed');
  const [ownSide, setOwnSide] = useState(startAt === 'card' ? 'back' : 'front');
  const [autoTurned, setAutoTurned] = useState(startAt === 'card');
  const reduced = useRef(reducedMotion()).current;
  const side = controlledSide ?? ownSide;
  const setSide = (s) => { setOwnSide(s); onSideChange?.(s); };

  useEffect(() => {
    const k = reduced ? 0 : 1;
    const next = {
      closed: ['flap', reduced ? 400 : CARD_TIMING.closedMs],
      flap: ['rising', CARD_TIMING.flapMs * k],
      rising: ['away', CARD_TIMING.riseMs * k],
      away: ['settle', CARD_TIMING.envelopeAwayMs * k],
      settle: ['card', CARD_TIMING.settleMs * k],
    }[phase];
    if (!next) return undefined;
    const id = setTimeout(() => {
      if (next[0] === 'flap') haptic(HAPTIC.flap);
      setPhase(next[0]);
      if (next[0] === 'card') onReady?.();
    }, next[1]);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the chain only follows the phase
  }, [phase]);

  // The front holds ~2 s, then the same card turns to the invitation on its own (once; afterwards the guest is in control).
  useEffect(() => {
    if (phase !== 'card' || autoTurned || side !== 'front') return undefined;
    const id = setTimeout(() => { setAutoTurned(true); haptic(HAPTIC.flip); setSide('back'); }, CARD_TIMING.frontHoldMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setSide is stable in behaviour
  }, [phase, autoTurned, side]);

  const inEnvelope = ENVELOPE.includes(phase);
  const mover = phase === 'closed' || phase === 'flap' ? 'lgr-card-mover--inside' : phase === 'rising' || phase === 'away' ? 'lgr-card-mover--risen' : '';
  const onBack = side === 'back';

  function skip() {
    if (!inEnvelope) return;
    setPhase('card');
    onReady?.();
  }
  function turn() {
    if (phase !== 'card') return;
    setAutoTurned(true);
    haptic(HAPTIC.flip);
    setSide(onBack ? 'front' : 'back');
  }

  return (
    <div className="lgi-stage relative" data-testid="invite-reveal" data-phase={phase} data-side={side}>
      <div className={`relative ${inEnvelope ? 'pt-[6%]' : ''}`}>
        {phase !== 'card' && (
          <RevealEnvelope
            variant={envelopeVariant}
            title={envelopeTitle(envelopeVariant, locale)}
            fromText={view.sender_name ? t('inv.guest.from', 'From {name}').replace('{name}', view.sender_name) : null}
            open={phase !== 'closed'}
            away={phase === 'away' || phase === 'settle'}
            onClick={skip}
            testId="invite-envelope"
          />
        )}
        <div className={`lgr-card-mover ${mover} ${phase === 'settle' || phase === 'card' ? 'lgr-card-mover--front' : ''}`} data-testid="invite-reveal-card">
          <div className={`lgr-flip ${onBack ? 'lgr-flip--back' : ''}`} data-side={side}>
            <div className="lgr-card-face" aria-hidden={onBack}>
              <InviteCardFront front={view.front} testId="invite-reveal-front" ariaLabel={(view.front?.lines ?? []).map((l) => l.text).filter(Boolean).join(' ')} />
            </div>
            <div className="lgr-card-face lgr-card-face--back" aria-hidden={!onBack || inEnvelope}>
              {/* the details only enter the page once the card is out of the envelope */}
              {!inEnvelope && <InviteCardBack view={view} locale={locale} t={t} testId="invite-reveal-back" />}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex min-h-11 items-center justify-center">
        {phase === 'card' && (
          <button type="button" onClick={turn} className="inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground" data-testid="invite-turn">
            <RotateCw className="size-4" aria-hidden="true" />
            {onBack ? t('inv.guest.view_front', 'View front') : t('inv.guest.view_invite', 'View invitation')}
          </button>
        )}
      </div>
      {/* V9 (3 Dec 2026, section 7): a Gift-linked invitation shows "Bekijk de Gift" on the back; a standalone invitation ends here. */}
      {backAction && phase === 'card' && onBack && <div className="mt-1" data-testid="invite-back-action">{backAction}</div>}
    </div>
  );
}
