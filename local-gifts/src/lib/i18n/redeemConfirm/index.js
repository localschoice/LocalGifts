// Additional task #3 (30 Nov 2026, "Redemption Confirmation"): the success screen on the customer's phone after staff redeemed the Gift,
// then the updated Gift journey. Read by components/redeemConfirm/* with the screen's own locale (the Gift link uses the purchase locale).
const copy = {
  en: {
    title: 'Gift redeemed!',
    atPlace: 'At {place}',
    enjoy: 'Enjoy!',
    used: '{amount} used',
    remaining: 'Remaining balance',
    fullyUsed: 'This Gift has been fully used.',
    offerUsed: 'Your Surprise has been redeemed.',
    viewJourney: 'View your Gift journey',
    autoNote: 'Your Gift journey opens in a moment.',
    journeyTitle: 'Your Gift is updated',
    statusLabel: 'Status',
    statusPartial: 'Partially used',
    statusUsed: 'Used',
    toMyGift: 'To my Gift',
    done: 'Done',
    announceValuePartial: 'Gift redeemed. {amount} used. Remaining balance {balance}.',
    announceValueFull: 'Gift redeemed. {amount} used. This Gift has been fully used.',
    announceOffer: 'Gift redeemed. Your Surprise has been redeemed.',
  },
  nl: {
    title: 'Gift verzilverd!',
    atPlace: 'Bij {place}',
    enjoy: 'Veel plezier!',
    used: '{amount} gebruikt',
    remaining: 'Resterend saldo',
    fullyUsed: 'Deze Gift is volledig gebruikt.',
    offerUsed: 'Je Verrassing is verzilverd.',
    viewJourney: 'Bekijk het verloop van je Gift',
    autoNote: 'Het verloop van je Gift opent zo.',
    journeyTitle: 'Je Gift is bijgewerkt',
    statusLabel: 'Status',
    statusPartial: 'Deels gebruikt',
    statusUsed: 'Gebruikt',
    toMyGift: 'Naar mijn Gift',
    done: 'Klaar',
    announceValuePartial: 'Gift verzilverd. {amount} gebruikt. Resterend saldo {balance}.',
    announceValueFull: 'Gift verzilverd. {amount} gebruikt. Deze Gift is volledig gebruikt.',
    announceOffer: 'Gift verzilverd. Je Verrassing is verzilverd.',
  },
};

/** @returns {(key: string, vars?: Record<string, string>) => string} */
export function redeemConfirmCopy(locale) {
  const dict = copy[locale === 'en' ? 'en' : 'nl'];
  return (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v ?? ''), dict[key] ?? key);
}

export default copy;
