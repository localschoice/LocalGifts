'use client';

/**
 * The closed envelope of the Gift Reveal and the Invite Reveal (Gift Reveal & Invite Integration V9, section 13, 3 Dec 2026).
 *
 *   variant="gift"        cream envelope, satin ribbon + bow, round gold-rimmed LG seal (Gift, Personal card, neutral Send-as-a-Gift Reveal)
 *   variant="invitation"  cream envelope, red LG wax seal, no bow (standalone or Gift-linked Invitation)
 *
 * The artwork is drawn in code as separate layers, so the existing V16 opening keeps working unchanged: the inside (back), the flap (outer
 * + inner face, turns open on its top edge), the pocket in front of the card, the ribbon / seal and the text. Title, sender and icon are UI
 * text on top of the flap, never part of the artwork; they and the seal fade as the flap starts to open.
 *
 * The root is a button without its own stacking context (no transform / filter / z-index on it): the card that rises out of it is a sibling
 * at z-index 2, between the inside (1) and the pocket (3).
 *
 * @param props.variant    'gift' | 'invitation'
 * @param props.locale     'nl' | 'en' (default copy)
 * @param props.title      overrides the default title (lib/reveal/envelopeCopy)
 * @param props.sender     the real sender name -> "Van [naam]" / "From [name]"
 * @param props.fromText   a ready sender line (wins over `sender`); null / '' = no sender line
 * @param props.open       the flap opens (V16 phase 'flap' and later)
 * @param props.away       the empty envelope falls away
 * @param props.onClick    tap = skip ahead (existing behaviour)
 * @param props.ariaLabel  overrides the spoken label (e.g. the envelope used as a small preview button)
 */
import { useId } from 'react';
import { CalendarDays, Gift } from 'lucide-react';
import { BOW_EMBLEM_PATH } from '@/components/voucher/BowEmblem';
import { envelopeFrom, envelopeTitle, envelopeVariant } from '@/lib/reveal/envelopeCopy';
import './envelope.css';

// Drawing space: 320 x 200 (the envelope's 1.6 : 1), flap tip and seal centre on the middle line.
const W = 320;
const TIP_Y = 134;
const SEAL = { x: 160, y: 136 };
const FLAP = `M0,10 Q0,0 10,0 L310,0 Q320,0 320,10 C302,52 214,112 160,${TIP_Y} C106,112 18,52 0,10 Z`;
const FLAP_EDGE = `M0.6,10 C18,52 106,112 160,${TIP_Y} C214,112 302,52 319.4,10`;
const POCKET = 'M0,4 L160,118 L320,4 L320,190 Q320,200 310,200 L10,200 Q0,200 0,190 Z';

/** A wax blob: a circle with soft, irregular lobes (fixed, so server and client draw the same shape). */
const WAX = (() => {
  const pts = [];
  const n = 72;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = 31 + 1.7 * Math.sin(a * 9) + 0.8 * Math.sin(a * 5 + 1.3) + 0.5 * Math.cos(a * 13);
    pts.push(`${(SEAL.x + r * Math.cos(a)).toFixed(2)},${(SEAL.y + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
})();

function Emblem({ cx, cy, size, fill }) {
  return (
    <svg x={cx - size / 2} y={cy - size / 2} width={size} height={size} viewBox="0 0 959 954" overflow="visible">
      <path d={BOW_EMBLEM_PATH} fill={fill} fillRule="evenodd" />
    </svg>
  );
}

function GiftDeco({ id }) {
  return (
    <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c6a477" /><stop offset="0.12" stopColor="#e8d0a9" /><stop offset="0.34" stopColor="#fff8ea" />
          <stop offset="0.42" stopColor="#fffdf8" /><stop offset="0.64" stopColor="#ead3ae" /><stop offset="0.86" stopColor="#d5b68a" /><stop offset="1" stopColor="#b48f62" />
        </linearGradient>
        <linearGradient id={`${id}loopL`} gradientUnits="userSpaceOnUse" x1="157" y1="134" x2="58" y2="108">
          <stop offset="0" stopColor="#c4a073" /><stop offset="0.22" stopColor="#ecd6b2" /><stop offset="0.5" stopColor="#fffaf0" /><stop offset="0.78" stopColor="#f0dcbb" /><stop offset="1" stopColor="#cfae80" />
        </linearGradient>
        <linearGradient id={`${id}loopR`} gradientUnits="userSpaceOnUse" x1="163" y1="134" x2="262" y2="108">
          <stop offset="0" stopColor="#c4a073" /><stop offset="0.22" stopColor="#ecd6b2" /><stop offset="0.5" stopColor="#fffaf0" /><stop offset="0.78" stopColor="#efd9b6" /><stop offset="1" stopColor="#caa87a" />
        </linearGradient>
        <linearGradient id={`${id}tail`} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#c9a87b" /><stop offset="0.38" stopColor="#f3e3c8" /><stop offset="0.5" stopColor="#fffaf0" />
          <stop offset="0.66" stopColor="#ecd6b2" /><stop offset="1" stopColor="#c29f72" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7d98c" /><stop offset="0.45" stopColor="#d49a35" /><stop offset="1" stopColor="#9c6418" />
        </linearGradient>
        <radialGradient id={`${id}red`} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#c9242f" /><stop offset="0.6" stopColor="#9c0f1b" /><stop offset="1" stopColor="#6e0a12" />
        </radialGradient>
      </defs>
      {/* the band around the envelope (narrow satin, light along its middle) */}
      <rect x="0" y="124" width={W} height="21" fill={`url(#${id}band)`} />
      <rect x="0" y="124" width={W} height="0.7" fill="rgba(120,80,35,0.22)" />
      <rect x="0" y="130.4" width={W} height="0.9" fill="rgba(255,255,255,0.75)" />
      <rect x="0" y="144.4" width={W} height="1.3" fill="rgba(120,80,35,0.2)" />
      {/* tails: cross under the seal, run down-left / down-right, V-notch ends */}
      <path d="M160,134 L178,147 C152,167 128,185 106,199 L104,185 L88,184 C110,168 136,150 160,134 Z" fill={`url(#${id}tail)`} />
      <path d="M 160,134 L 142,147 C 168,167 192,185 214,199 L 216,185 L 232,184 C 210,168 184,150 160,134 Z" fill={`url(#${id}tail)`} />
      <path d="M169,140 C144,160 120,178 96,192" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1" strokeLinecap="round" />
      <path d="M 151,140 C 176,160 200,178 224,192" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1" strokeLinecap="round" />
      <path d="M178,147 C152,167 128,185 106,199 M88,184 C110,168 136,150 160,134" fill="none" stroke="rgba(130,88,40,0.28)" strokeWidth="0.8" />
      <path d="M 142,147 C 168,167 192,185 214,199 M 232,184 C 210,168 184,150 160,134" fill="none" stroke="rgba(130,88,40,0.28)" strokeWidth="0.8" />
      {/* loops: long folded-satin teardrops, pinched at the knot, outer end higher; the turned-over underside in shadow */}
      <path d="M157,130 C140,116 104,91 78,91 C57,91 51,112 60,126 C72,142 118,143 157,142 Z" fill={`url(#${id}loopL)`} />
      <path d="M64,121 C90,124 124,132 157,138 L157,142 C118,143 72,142 60,126 C59,123 61,121 64,121 Z" fill="rgba(140,95,45,0.24)" />
      <path d="M66,120 C92,123 124,131 155,136" fill="none" stroke="rgba(125,82,38,0.35)" strokeWidth="1" strokeLinecap="round" />
      <path d="M150,124 C132,109 104,94 82,94" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M157,130 C140,116 104,91 78,91 C57,91 51,112 60,126 C72,142 118,143 157,142" fill="none" stroke="rgba(130,88,40,0.3)" strokeWidth="0.8" />
      <path d="M 163,130 C 180,116 216,91 242,91 C 263,91 269,112 260,126 C 248,142 202,143 163,142 Z" fill={`url(#${id}loopR)`} />
      <path d="M 256,121 C 230,124 196,132 163,138 L 163,142 C 202,143 248,142 260,126 C 261,123 259,121 256,121 Z" fill="rgba(140,95,45,0.24)" />
      <path d="M 254,120 C 228,123 196,131 165,136" fill="none" stroke="rgba(125,82,38,0.35)" strokeWidth="1" strokeLinecap="round" />
      <path d="M 170,124 C 188,109 216,94 238,94" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M 163,130 C 180,116 216,91 242,91 C 263,91 269,112 260,126 C 248,142 202,143 163,142" fill="none" stroke="rgba(130,88,40,0.3)" strokeWidth="0.8" />
      {/* the round LG seal: gold rim, red centre, gold emblem */}
      <circle cx={SEAL.x} cy={SEAL.y + 1.5} r="27" fill="rgba(80,40,10,0.22)" />
      <circle cx={SEAL.x} cy={SEAL.y} r="27" fill={`url(#${id}gold)`} />
      <circle cx={SEAL.x} cy={SEAL.y} r="22.5" fill="#b07a26" />
      <circle cx={SEAL.x} cy={SEAL.y} r="21.5" fill={`url(#${id}red)`} />
      <Emblem cx={SEAL.x} cy={SEAL.y} size={24} fill="#f0c56d" />
    </svg>
  );
}

function InvitationDeco({ id }) {
  return (
    <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}wax`} cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#e2343c" /><stop offset="0.55" stopColor="#b5121d" /><stop offset="1" stopColor="#7d0a12" />
        </radialGradient>
        <radialGradient id={`${id}waxIn`} cx="0.6" cy="0.7" r="0.8">
          <stop offset="0" stopColor="#c81a25" /><stop offset="1" stopColor="#8e0c16" />
        </radialGradient>
      </defs>
      <path d={WAX} fill="rgba(90,20,10,0.25)" transform="translate(0 2)" />
      <path d={WAX} fill={`url(#${id}wax)`} />
      <circle cx={SEAL.x} cy={SEAL.y} r="22" fill={`url(#${id}waxIn)`} stroke="rgba(255,190,190,0.28)" strokeWidth="1" />
      <circle cx={SEAL.x} cy={SEAL.y} r="22" fill="none" stroke="rgba(70,0,6,0.35)" strokeWidth="0.8" transform="translate(0.6 0.8)" />
      <Emblem cx={SEAL.x} cy={SEAL.y} size={26} fill="#e9b85a" />
    </svg>
  );
}

export function RevealEnvelope({
  variant = 'gift', locale = 'nl', title, sender, fromText, open = false, away = false, onClick,
  testId = 'reveal-envelope', titleTestId, fromTestId, className = '', ariaLabel = null,
}) {
  const v = envelopeVariant(variant);
  const id = useId().replace(/:/g, '');
  const heading = title || envelopeTitle(v, locale);
  const from = fromText !== undefined ? (fromText || null) : envelopeFrom(sender, locale);
  const Icon = v === 'invitation' ? CalendarDays : Gift;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || (from ? `${heading}. ${from}` : heading)}
      className={`lgr-env lge lge--${v} theme-light ${open ? 'lge--open' : ''} ${away ? 'lge--away' : ''} ${className}`}
      data-testid={testId}
      data-variant={v}
    >
      {/* inside of the envelope (seen once the flap is open) */}
      <span className="lge-l lge-back" aria-hidden="true">
        <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg" focusable="false">
          <defs>
            <linearGradient id={`${id}in`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dcc4a1" /><stop offset="0.6" stopColor="#ead7bb" /><stop offset="1" stopColor="#f0e0c8" /></linearGradient>
          </defs>
          <rect x="0" y="0" width={W} height="200" rx="10" fill={`url(#${id}in)`} />
        </svg>
      </span>
      {/* the flap: outer face (closed) and inner face (seen when open) */}
      <span className="lge-l lge-flap" aria-hidden="true">
        <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg lge-flap-out" focusable="false">
          <defs>
            <linearGradient id={`${id}flap`} x1="0" y1="0" x2="0.25" y2="1">
              <stop offset="0" stopColor="#fdf5e8" /><stop offset="0.55" stopColor="#f9ecd8" /><stop offset="1" stopColor="#f3e1c6" />
            </linearGradient>
            <linearGradient id={`${id}edge`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#e6ad45" /><stop offset="0.5" stopColor="#c98a24" /><stop offset="1" stopColor="#e6ad45" />
            </linearGradient>
          </defs>
          <path d={FLAP} fill={`url(#${id}flap)`} />
          <path d={FLAP_EDGE} fill="none" stroke={`url(#${id}edge)`} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg lge-flap-in" focusable="false">
          <path d={FLAP} fill="#ecdcc2" />
          <path d={FLAP_EDGE} fill="none" stroke="#d9a548" strokeWidth="1.2" />
        </svg>
      </span>
      {/* the pocket in front of the card, with the two lower folds */}
      <span className="lge-l lge-pocket" aria-hidden="true">
        <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg" focusable="false">
          <defs>
            <linearGradient id={`${id}pocket`} x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0" stopColor="#fbf0df" /><stop offset="0.6" stopColor="#f8e8d1" /><stop offset="1" stopColor="#f2dfc3" />
            </linearGradient>
          </defs>
          <path d={POCKET} fill={`url(#${id}pocket)`} />
          <path d="M3,197 L126,122" stroke="rgba(160,115,60,0.20)" strokeWidth="0.9" fill="none" />
          <path d="M4.2,198.4 L127,123.6" stroke="rgba(255,255,255,0.7)" strokeWidth="0.7" fill="none" />
          <path d="M317,197 L194,122" stroke="rgba(160,115,60,0.20)" strokeWidth="0.9" fill="none" />
          <path d="M315.8,198.4 L193,123.6" stroke="rgba(255,255,255,0.7)" strokeWidth="0.7" fill="none" />
        </svg>
      </span>
      {/* a light bevel along the outline: highlight on the upper edge, a darker hairline outside */}
      <span className="lge-l lge-rim" aria-hidden="true">
        <svg viewBox={`0 0 ${W} 200`} preserveAspectRatio="none" className="lge-svg" focusable="false">
          <defs>
            <linearGradient id={`${id}rim`} x1="0" y1="0" x2="0.15" y2="1">
              <stop offset="0" stopColor="rgba(255,255,255,0.95)" /><stop offset="0.5" stopColor="rgba(255,255,255,0.35)" /><stop offset="1" stopColor="rgba(255,255,255,0.15)" />
            </linearGradient>
          </defs>
          <rect x="1" y="1" width={W - 2} height="198" rx="9" fill="none" stroke={`url(#${id}rim)`} strokeWidth="1.6" />
          <rect x="0.3" y="0.3" width={W - 0.6} height="199.4" rx="9.8" fill="none" stroke="rgba(140,95,45,0.3)" strokeWidth="0.6" />
          <path d="M10,198.6 L310,198.6" stroke="rgba(140,95,45,0.18)" strokeWidth="1.2" />
        </svg>
      </span>
      {/* ribbon + bow + round seal (gift) or the red wax seal (invitation) */}
      <span className="lge-l lge-deco" aria-hidden="true" data-testid={`${testId}-${v === 'invitation' ? 'wax-seal' : 'bow'}`}>
        {v === 'invitation' ? <InvitationDeco id={id} /> : <GiftDeco id={id} />}
      </span>
      {/* UI text on the flap: one icon, the title, the sender */}
      <span className="lge-l lge-text">
        <span className="lge-text-col">
          <Icon className="lge-icon" strokeWidth={1.6} aria-hidden="true" data-testid={`${testId}-icon`} />
          <span className="lge-title" data-testid={titleTestId ?? `${testId}-title`}>{heading}</span>
          {from && <span className="lge-from" data-testid={fromTestId ?? `${testId}-from`}><span className="lge-from-text">{from}</span></span>}
        </span>
      </span>
    </button>
  );
}
