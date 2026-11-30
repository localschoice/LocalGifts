/**
 * Illustrations of the "Suggest a Local Favourite" page (client brief 06, 30 Nov 2026), drawn after the mock-up as inline SVG:
 *   - StorefrontArt: an unbranded shop (dark awning without any name), plants, a chalkboard with a heart, a terrace table under a red
 *     parasol and a red map pin with a ribbon bow, in front of a faded skyline.
 *   - ThankYouArt: the confirmation pin with a check mark, a bow on top and small rays, trees and the faded skyline.
 *   - SkylineLine: the thin red skyline with a heart pin at the foot of the confirmation screen.
 *   - RibbonWaves: the subtle branded ribbons along the bottom edge of both screens.
 * Decorative only (aria-hidden). Background shapes use the theme tokens so they sit right in light and dark mode.
 */

function Bush({ x, y, r = 14 }) {
  return (
    <g>
      <circle cx={x - r * 0.55} cy={y + r * 0.15} r={r * 0.7} fill="#5E9E2F" />
      <circle cx={x + r * 0.55} cy={y + r * 0.15} r={r * 0.7} fill="#5E9E2F" />
      <circle cx={x} cy={y - r * 0.25} r={r * 0.8} fill="#76B83A" />
      <circle cx={x - r * 0.2} cy={y - r * 0.45} r={r * 0.35} fill="#93CC55" opacity="0.8" />
    </g>
  );
}

function PotPlant({ x, y, r = 14 }) {
  return (
    <g>
      <Bush x={x} y={y - r * 0.9} r={r} />
      <path d={`M${x - r * 0.55} ${y - r * 0.35} h${r * 1.1} l-${r * 0.15} ${r * 0.95} h-${r * 0.8} z`} fill="#8A6A52" />
      <rect x={x - r * 0.62} y={y - r * 0.42} width={r * 1.24} height={r * 0.18} rx="1.5" fill="#6F533F" />
    </g>
  );
}

function Skyline({ className, x = 0, scale = 1 }) {
  return (
    <g className={className} transform={`translate(${x} 0) scale(${scale} 1)`}>
      <rect x="0" y="70" width="14" height="70" />
      <rect x="16" y="52" width="18" height="88" />
      <path d="M36 140 V60 l9 -16 l9 16 V140 z" />
      <rect x="56" y="80" width="16" height="60" />
      <rect x="74" y="36" width="12" height="104" />
      <rect x="88" y="66" width="20" height="74" />
    </g>
  );
}

export function StorefrontArt({ className = '' }) {
  return (
    <svg viewBox="0 0 360 160" className={className} aria-hidden="true" focusable="false" data-testid="suggest-art-store">
      {/* faded skyline + soft ground */}
      <Skyline className="fill-primary/[0.07]" x={232} scale={1.15} />
      <Skyline className="fill-primary/[0.05]" x={8} scale={0.7} />
      <ellipse cx="180" cy="146" rx="170" ry="9" className="fill-primary/[0.06]" />

      {/* shop facade (unbranded) */}
      <rect x="76" y="34" width="140" height="108" fill="#F3EADF" />
      <rect x="70" y="26" width="152" height="12" rx="2" fill="#E3D3BF" />
      <rect x="74" y="38" width="144" height="4" fill="#D9C6AE" />
      <rect x="76" y="44" width="8" height="98" fill="#E8DACA" />
      <rect x="208" y="44" width="8" height="98" fill="#E8DACA" />

      {/* dark awning, no name on it */}
      <path d="M82 56 H210 L218 76 H74 Z" fill="#2C2C30" />
      <path d="M74 76 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 q6 7 12 0 Z" fill="#2C2C30" />
      <path d="M82 56 H210" stroke="#45454B" strokeWidth="2" />

      {/* windows + door with a warm glow */}
      <rect x="88" y="86" width="36" height="40" rx="2" fill="#6B4A2B" />
      <rect x="91" y="89" width="30" height="34" fill="#F4B740" />
      <path d="M91 89 l12 0 l-12 14 z" fill="#FBD27A" opacity="0.7" />
      <rect x="130" y="84" width="32" height="58" rx="2" fill="#6B4A2B" />
      <rect x="133" y="87" width="12" height="52" fill="#F4B740" />
      <rect x="147" y="87" width="12" height="52" fill="#F4B740" />
      <rect x="143" y="110" width="2" height="8" fill="#6B4A2B" />
      <rect x="147" y="110" width="2" height="8" fill="#6B4A2B" />
      <rect x="168" y="86" width="36" height="40" rx="2" fill="#6B4A2B" />
      <rect x="171" y="89" width="30" height="34" fill="#F4B740" />
      <path d="M171 89 l12 0 l-12 14 z" fill="#FBD27A" opacity="0.7" />
      <rect x="126" y="140" width="40" height="4" fill="#9B8A79" />

      {/* plants */}
      <PotPlant x={58} y={142} r={16} />
      <PotPlant x={96} y={142} r={10} />
      <PotPlant x={186} y={142} r={10} />
      <PotPlant x={330} y={142} r={13} />

      {/* chalkboard with a heart */}
      <path d="M216 142 l7 -34 h16 l7 34" stroke="#5B4636" strokeWidth="2.5" fill="none" />
      <rect x="219" y="106" width="24" height="28" rx="2" fill="#2E2E2E" stroke="#5B4636" strokeWidth="2.5" />
      <path d="M231 127 c-6 -4 -8 -7 -8 -10 a4 4 0 0 1 8 -1 a4 4 0 0 1 8 1 c0 3 -2 6 -8 10 z" fill="none" stroke="#fff" strokeWidth="1.6" />

      {/* terrace: red parasol, table and two chairs */}
      <rect x="290" y="90" width="2.5" height="50" fill="#7A7A7A" />
      <path d="M258 92 Q291 58 324 92 Z" fill="#D30014" />
      <path d="M258 92 q5.5 5 11 0 q5.5 5 11 0 q5.5 5 11 0 q5.5 5 11 0 q5.5 5 11 0 q5.5 5 11 0 Z" fill="#B00011" />
      <rect x="278" y="118" width="28" height="3" rx="1.5" fill="#6B4A2B" />
      <rect x="290" y="121" width="2.5" height="20" fill="#6B4A2B" />
      <path d="M266 108 v33 M266 124 h10 v17" stroke="#D30014" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M318 108 v33 M318 124 h-10 v17" stroke="#D30014" strokeWidth="3" fill="none" strokeLinecap="round" />

      {/* map pin with a ribbon bow */}
      <ellipse cx="244" cy="80" rx="8" ry="2.5" className="fill-primary/20" />
      <path d="M244 78 C232 62 222 52 222 40 a22 22 0 0 1 44 0 C266 52 256 62 244 78 Z" fill="#D30014" />
      <path d="M244 78 C236 66 228 56 226 46 a22 22 0 0 0 36 0 C260 56 252 66 244 78 Z" fill="#B00011" opacity="0.35" />
      <path d="M244 40 c-6 -6 -14 -7 -14 -1 c0 5 8 4 14 1 z M244 40 c6 -6 14 -7 14 -1 c0 5 -8 4 -14 1 z" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M242 41 l-5 9 M246 41 l5 9" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="244" cy="40" r="2.6" fill="#fff" />
    </svg>
  );
}

export function ThankYouArt({ className = '' }) {
  return (
    <svg viewBox="0 0 300 190" className={className} aria-hidden="true" focusable="false" data-testid="suggest-art-thanks">
      <Skyline className="fill-primary/[0.08]" x={14} scale={0.9} />
      <Skyline className="fill-primary/[0.08]" x={196} scale={0.95} />
      <rect x="0" y="176" width="300" height="14" className="fill-primary/[0.05]" />
      <Bush x={70} y={150} r={22} />
      <rect x="68" y="152" width="4" height="26" fill="#7A5A3A" />
      <path d="M70 162 l-7 -6 M70 158 l6 -6" stroke="#7A5A3A" strokeWidth="2" strokeLinecap="round" />
      <Bush x={226} y={168} r={11} />
      <Bush x={246} y={170} r={9} />

      {/* rays */}
      <g stroke="#D30014" strokeWidth="4" strokeLinecap="round">
        <path d="M92 62 l-14 -6" /><path d="M96 46 l-10 -12" /><path d="M86 80 l-14 2" />
        <path d="M208 62 l14 -6" /><path d="M204 46 l10 -12" /><path d="M214 80 l14 2" />
      </g>

      {/* pin with a check mark */}
      <ellipse cx="150" cy="176" rx="20" ry="5" className="fill-primary/20" />
      <path d="M150 172 C126 140 108 120 108 96 a42 42 0 0 1 84 0 C192 120 174 140 150 172 Z" fill="#D30014" />
      <path d="M150 172 C134 148 118 128 114 108 a42 42 0 0 0 72 0 C182 128 166 148 150 172 Z" fill="#A8000F" opacity="0.3" />
      <path d="M130 98 l14 14 l26 -28" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />

      {/* bow on top */}
      <path d="M150 50 c-12 -14 -34 -18 -36 -6 c-2 12 20 12 36 6 z" fill="#D30014" stroke="#A8000F" strokeWidth="2" />
      <path d="M150 50 c12 -14 34 -18 36 -6 c2 12 -20 12 -36 6 z" fill="#D30014" stroke="#A8000F" strokeWidth="2" />
      <path d="M146 52 l-10 18 M154 52 l10 18" stroke="#D30014" strokeWidth="5" strokeLinecap="round" />
      <circle cx="150" cy="50" r="6" fill="#B00011" />
    </svg>
  );
}

export function SkylineLine({ className = '' }) {
  return (
    <svg viewBox="0 0 320 70" className={className} aria-hidden="true" focusable="false">
      <path
        d="M0 64 H40 V52 H54 V44 H64 V56 H80 V38 l6 -8 l6 8 V56 H110 V48 H124 V62 H138 M182 62 H196 V46 H206 V36 l5 -6 l5 6 V50 H230 V42 H244 V56 H262 V48 H276 V64 H320"
        className="stroke-primary/45" strokeWidth="1.6" fill="none" strokeLinejoin="round"
      />
      <path d="M160 58 C150 46 144 40 144 32 a16 16 0 0 1 32 0 C176 40 170 46 160 58 Z" className="fill-primary" />
      <path d="M160 39 c-4 -3 -6 -5 -6 -7 a3 3 0 0 1 6 -1 a3 3 0 0 1 6 1 c0 2 -2 4 -6 7 z" fill="#fff" />
    </svg>
  );
}

export function RibbonWaves({ className = '' }) {
  return (
    <svg viewBox="0 0 400 90" preserveAspectRatio="none" className={className} aria-hidden="true" focusable="false" data-testid="suggest-ribbons">
      <path d="M0 40 C90 10 170 70 260 44 C320 26 360 30 400 40 V90 H0 Z" className="fill-primary/[0.06]" />
      <path d="M0 62 C110 34 200 84 300 56 C340 46 372 48 400 54 V90 H0 Z" className="fill-primary/[0.08]" />
      <path d="M0 34 C90 4 170 64 260 38 C320 20 360 24 400 34" className="stroke-primary/25" strokeWidth="1.5" fill="none" />
    </svg>
  );
}

/** Small shop tile for the selected-business card (Google photos are not loaded: the API key never reaches the browser). */
export function MiniStore({ className = '' }) {
  return (
    <svg viewBox="0 0 64 48" className={className} aria-hidden="true" focusable="false">
      <rect x="10" y="12" width="44" height="32" fill="#F3EADF" />
      <path d="M12 16 H52 L56 24 H8 Z" fill="#2C2C30" />
      <path d="M8 24 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 q3 3.5 6 0 Z" fill="#2C2C30" />
      <rect x="14" y="29" width="12" height="11" fill="#F4B740" stroke="#6B4A2B" strokeWidth="1.5" />
      <rect x="29" y="28" width="8" height="16" fill="#F4B740" stroke="#6B4A2B" strokeWidth="1.5" />
      <rect x="40" y="29" width="10" height="11" fill="#F4B740" stroke="#6B4A2B" strokeWidth="1.5" />
    </svg>
  );
}
