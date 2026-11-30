// Answer 8 (19 Nov 2026): a skipped card sends no message to the server, so its draft (message + video) is kept for this browser session
// only. Used by the editor's "Personalisatie overslaan" and by "Verwijderen" on Step 3 of Zelf ontvangen (30 Nov 2026), so adding the
// Gift Reveal again brings the typed text back. No permanent draft.
export const skippedCardKey = (intentId) => `lg-skipped-card:${intentId}`;
export function rememberSkippedCard(intentId, f) {
  try { sessionStorage.setItem(skippedCardKey(intentId), JSON.stringify({ personalMessage: f.personalMessage ?? '', videoMessageUrl: f.videoMessageUrl ?? '' })); } catch { /* private mode: the draft is simply not kept */ }
}
