/**
 * Review #18 - a Gift's conditions are stored as one text field with one condition per line (the Gift
 * wizard writes them that way). This renders them as separate bullets everywhere a customer or the
 * business reads them; blank lines are ignored. A single-line legacy value simply renders as one bullet.
 */
export function splitConditions(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function ConditionList({ text, className = '' }) {
  const items = splitConditions(text);
  if (!items.length) return null;
  return (
    <ul className={`list-disc space-y-1 pl-5 ${className}`}>
      {items.map((item, i) => (
        <li key={`${i}-${item}`} className="whitespace-pre-wrap">{item}</li>
      ))}
    </ul>
  );
}
