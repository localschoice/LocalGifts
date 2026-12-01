'use client';

/**
 * Invite V2: the card front (1/2 Voorkant). A custom background colour (default) or the organiser's own photo, with up to six text lines,
 * each with its own font, size and colour. Sizes are card units (320 = the card width), so the editor, preview, guest page and link
 * preview all show the same proportions. In the editor every line is tappable ("Tik op kaart om te bewerken").
 */
import { CARD_UNITS, fontOf } from '@/lib/invite/model';

const LINE_SCALE = 0.86; // content width / card width (invite.css: .lgi-front padding 7 % left and right)
import './invite.css';

export function lineStyle(line) {
  const f = fontOf(line.font);
  return {
    fontFamily: f.family,
    fontWeight: f.weight ?? 400,
    fontStyle: f.style ?? 'normal',
    letterSpacing: f.spacing && Number(line.size) <= 16 ? f.spacing : undefined,
    // cqw here = the card's content box (card width minus the 7 % + 7 % padding); sizes are units of the full card width
    fontSize: `calc(${Number(line.size) || 24} / ${CARD_UNITS} * 100cqw / ${LINE_SCALE})`,
    color: line.color,
  };
}

export function InviteCardFront({ front, onLineClick, onCardClick, activeIndex = -1, className = '', testId = 'invite-front', ariaLabel }) {
  const photo = front?.mode === 'photo' && front?.photo_url;
  const lines = front?.lines ?? [];
  const editable = typeof onLineClick === 'function';
  return (
    <div
      className={`lgi-card lgi-front theme-light ${photo ? 'lgi-front--photo' : ''} ${onCardClick ? 'cursor-pointer' : ''} ${className}`}
      style={{ backgroundColor: front?.bg_color ?? '#F7F1E8', backgroundImage: photo ? `url("${front.photo_url}")` : undefined }}
      onClick={onCardClick}
      data-testid={testId}
      data-mode={photo ? 'photo' : 'color'}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
    >
      {lines.map((line, i) => {
        if (!line.text?.trim() && !editable) return null;
        const style = lineStyle(line);
        if (!editable) return <p key={line.id ?? i} className="lgi-line" style={style} data-testid="invite-front-line">{line.text}</p>;
        return (
          <button
            key={line.id ?? i}
            type="button"
            className={`lgi-line lgi-line--edit ${activeIndex === i ? 'lgi-line--active' : ''}`}
            style={{ ...style, background: 'none', border: 0, padding: '0 0.15em' }}
            onClick={(e) => { e.stopPropagation(); onLineClick(i); }}
            data-testid="invite-front-line"
          >
            {line.text || ' '}
          </button>
        );
      })}
    </div>
  );
}
