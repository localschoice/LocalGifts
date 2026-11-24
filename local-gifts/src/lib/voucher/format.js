/** Formatting and text-fit helpers for the Gift cards. Everything here is pure, so a card renders the same on screen and in an export. */

/** €25 on the front: whole euros without decimals, otherwise with the locale's separator. */
export function shortAmount(cents, locale) {
  const euros = (cents ?? 0) / 100;
  if (Number.isInteger(euros)) return `€${euros}`;
  const text = euros.toFixed(2);
  return `€${locale === 'nl' ? text.replace('.', ',') : text}`;
}

/** € 25,00 on the back, as the mockups write it. */
export function fullAmount(cents, locale) {
  const text = ((cents ?? 0) / 100).toFixed(2);
  return `€ ${locale === 'nl' ? text.replace('.', ',') : text}`;
}

/** Spec section 7: dates are read in Europe/Amsterdam, whatever the viewer's own time zone is. Shown as DD-MM-YYYY in both languages. */
export function cardDate(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.day}-${parts.month}-${parts.year}`;
}

/**
 * Word-wrap by estimate: the largest font size at which `text` fits `maxWidth` in at most `maxLines` lines. `charWidth` is the font's
 * average glyph width in em. The size can drop below `minSize` for an extreme name, so required text shrinks rather than clips.
 *
 * @returns {{ size: number, lines: string[] }}
 */
export function fitText(text, { maxWidth, maxLines, maxSize, minSize, charWidth, singleLineMin, balance = false }) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const wrap = (size, width = maxWidth) => {
    const perLine = width / (size * charWidth);
    const lines = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length <= perLine || !current) current = next;
      else { lines.push(current); current = word; }
    }
    if (current) lines.push(current);
    return { lines, fits: lines.length <= maxLines && lines.every((l) => l.length <= perLine) };
  };
  // A short name reads better on one slightly smaller line than on two big ones, as on the mockups.
  if (singleLineMin) {
    for (let size = maxSize; size >= singleLineMin; size -= 2) {
      const { lines, fits } = wrap(size);
      if (fits && lines.length === 1) return { size, lines };
    }
  }
  for (let size = maxSize; size >= minSize; size -= 2) {
    const { lines, fits } = wrap(size);
    if (!fits) continue;
    if (balance) {
      // Narrow the box as far as the line count allows, so a slogan does not end on one stranded word.
      for (let width = maxWidth - 10; width > 0; width -= 10) {
        const narrower = wrap(size, width);
        if (!narrower.fits || narrower.lines.length !== lines.length) break;
        lines.splice(0, lines.length, ...narrower.lines);
      }
    }
    return { size, lines };
  }
  const longest = Math.max(...words.map((w) => w.length), 1);
  const total = words.join(' ').length;
  const floor = Math.min(minSize, maxWidth / (Math.max(longest, Math.ceil(total / maxLines) + 2) * charWidth));
  return { size: floor, lines: wrap(floor).lines };
}
