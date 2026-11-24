/**
 * Business dashboard i18n — the Redeem area (start/activity/success/verified
 * pages + the area's own layout). Mirrors `shell.js`'s own flat `{ en, nl }`
 * shape and key-naming convention (`redeem.<page>.<descriptive.key>`).
 */
const en = {
  // ── Shared / layout ──────────────────────────────────────────────────
  'redeem.common.title': 'Redeem',
  'redeem.layout.loading': 'Loading…',
  'redeem.layout.pinSession': 'Redeem PIN session',
  'redeem.layout.signOut': 'Sign out',
  'redeem.layout.goToDiscover': 'Go to Discover',

  // ── Start (scan / manual entry) ──────────────────────────────────────
  'redeem.start.recent': 'Recent',
  'redeem.start.tooManyAttempts': 'Too many attempts',
  'redeem.start.waitBeforeRetryPrefix': 'Please wait',
  'redeem.start.waitBeforeRetrySuffix': 's before trying again.',
  'redeem.start.resolvingLocation': 'Resolving location…',
  'redeem.start.scanQrCode': 'Scan QR Code',
  'redeem.start.or': 'Or',
  'redeem.start.manualEntry': 'Manual Entry',
  'redeem.start.manualEntryDesc': 'Enter the code shown to the customer, or paste their redeem link.',
  'redeem.start.codePlaceholder': 'e.g. Y2PWJg9hwidq',
  'redeem.start.tryAgainInPrefix': 'Try again in',
  'redeem.start.tryAgainInSuffix': 's',
  'redeem.start.checking': 'Checking…',
  'redeem.start.checkCode': 'Check Code',
  'redeem.start.invalidCode': 'Enter a valid code or redeem link.',
  'redeem.start.checkError': 'Could not check this Gift. Please try again.',
  'redeem.start.pointCamera': 'Point the camera at the Gift QR code.',
  'redeem.start.cameraHttps': 'The camera needs a secure connection (https).',
  'redeem.start.cameraPermission': 'Allow camera access in your browser settings to scan a Gift QR code.',
  'redeem.start.cameraUnavailable': "Couldn't start the camera. Try again, or enter the code below.",
  'redeem.start.cameraRetry': 'Try again',

  // ── Activity ─────────────────────────────────────────────────────────
  'redeem.activity.title': 'Recent activity',
  'redeem.activity.loading': 'Loading…',
  'redeem.activity.noRedemptionsYet': 'No redemptions yet.',
  'redeem.activity.giftFallback': 'Localgift',

  // ── Success ──────────────────────────────────────────────────────────
  'redeem.success.redeemed': 'Redeemed!',
  'redeem.success.fullyUsed': 'This gift has now been fully used.',
  'redeem.success.remainingBalancePrefix': 'Remaining balance:',
  'redeem.success.reviewInviteSent': 'A review invite has been emailed to the customer.',
  'redeem.success.redemptionFailed': 'Redemption failed',
  'redeem.success.nextGift': 'Next Gift',

  // ── Verified (details + confirm) ────────────────────────────────────
  'redeem.verified.typeValue': 'Choice',
  'redeem.verified.typeOffer': 'Surprise',
  'redeem.verified.recipient': 'Recipient',
  'redeem.verified.location': 'Location',
  'redeem.verified.validUntil': 'Valid until',
  'redeem.verified.conditions': 'Conditions',
  'redeem.verified.offerOnceNotice': 'This Surprise can be redeemed once, in full.',
  'redeem.verified.currentBalance': 'Current balance',
  'redeem.verified.amountToRedeem': 'Amount to redeem',
  'redeem.verified.useFullBalancePrefix': 'Use full balance',
  'redeem.verified.newBalanceAfter': 'New balance after redemption:',
  'redeem.verified.amountExceedsPrefix': 'Amount cannot exceed',
  'redeem.verified.redeeming': 'Redeeming…',
  'redeem.verified.confirmRedemption': 'Confirm redemption',
  'redeem.verified.redemptionFailed': 'Redemption failed.',
  'redeem.verified.gift': 'Gift',
  'redeem.verified.expired': 'Expired',
  'redeem.verified.status': 'Status',
  'redeem.verified.remainingBalance': 'Remaining balance',
};

const nl = {
  // ── Shared / layout ──────────────────────────────────────────────────
  'redeem.common.title': 'Verzilveren',
  'redeem.layout.loading': 'Bezig met laden…',
  'redeem.layout.pinSession': 'Verzilver-pincodesessie',
  'redeem.layout.signOut': 'Uitloggen',
  'redeem.layout.goToDiscover': 'Naar Ontdekken',

  // ── Start (scan / manual entry) ──────────────────────────────────────
  'redeem.start.recent': 'Recent',
  'redeem.start.tooManyAttempts': 'Te veel pogingen',
  'redeem.start.waitBeforeRetryPrefix': 'Wacht',
  'redeem.start.waitBeforeRetrySuffix': 's voordat je het opnieuw probeert.',
  'redeem.start.resolvingLocation': 'Vestiging wordt bepaald…',
  'redeem.start.scanQrCode': 'QR-code scannen',
  'redeem.start.or': 'Of',
  'redeem.start.manualEntry': 'Handmatig invoeren',
  'redeem.start.manualEntryDesc': 'Voer de code in die de klant heeft, of plak hun verzilverlink.',
  'redeem.start.codePlaceholder': 'bijv. Y2PWJg9hwidq',
  'redeem.start.tryAgainInPrefix': 'Probeer het opnieuw over',
  'redeem.start.tryAgainInSuffix': 's',
  'redeem.start.checking': 'Bezig met controleren…',
  'redeem.start.checkCode': 'Code controleren',
  'redeem.start.invalidCode': 'Voer een geldige code of verzilverlink in.',
  'redeem.start.checkError': 'Dit Cadeau kon niet worden gecontroleerd. Probeer het opnieuw.',
  'redeem.start.pointCamera': 'Richt de camera op de QR-code van het Cadeau.',
  'redeem.start.cameraHttps': 'De camera werkt alleen via een beveiligde verbinding (https).',
  'redeem.start.cameraPermission': 'Geef de browser toegang tot de camera om een QR-code te scannen.',
  'redeem.start.cameraUnavailable': 'De camera kon niet starten. Probeer het opnieuw, of voer de code hieronder in.',
  'redeem.start.cameraRetry': 'Opnieuw proberen',

  // ── Activity ─────────────────────────────────────────────────────────
  'redeem.activity.title': 'Recente activiteit',
  'redeem.activity.loading': 'Bezig met laden…',
  'redeem.activity.noRedemptionsYet': 'Nog geen verzilveringen.',
  'redeem.activity.giftFallback': 'Localgift',

  // ── Success ──────────────────────────────────────────────────────────
  'redeem.success.redeemed': 'Verzilverd!',
  'redeem.success.fullyUsed': 'Dit cadeau is nu volledig gebruikt.',
  'redeem.success.remainingBalancePrefix': 'Resterend saldo:',
  'redeem.success.reviewInviteSent': 'Er is een uitnodiging voor een beoordeling naar de klant gemaild.',
  'redeem.success.redemptionFailed': 'Verzilvering mislukt',
  'redeem.success.nextGift': 'Volgend Cadeau',

  // ── Verified (details + confirm) ────────────────────────────────────
  'redeem.verified.typeValue': 'Zelf kiezen',
  'redeem.verified.typeOffer': 'Verrassing',
  'redeem.verified.recipient': 'Ontvanger',
  'redeem.verified.location': 'Vestiging',
  'redeem.verified.validUntil': 'Geldig tot',
  'redeem.verified.conditions': 'Voorwaarden',
  'redeem.verified.offerOnceNotice': 'Deze Verrassing kan één keer, volledig, worden verzilverd.',
  'redeem.verified.currentBalance': 'Huidig saldo',
  'redeem.verified.amountToRedeem': 'Te verzilveren bedrag',
  'redeem.verified.useFullBalancePrefix': 'Volledig saldo gebruiken',
  'redeem.verified.newBalanceAfter': 'Nieuw saldo na verzilvering:',
  'redeem.verified.amountExceedsPrefix': 'Bedrag mag niet hoger zijn dan',
  'redeem.verified.redeeming': 'Bezig met verzilveren…',
  'redeem.verified.confirmRedemption': 'Verzilvering bevestigen',
  'redeem.verified.redemptionFailed': 'Verzilvering mislukt.',
  'redeem.verified.gift': 'Cadeau',
  'redeem.verified.expired': 'Verlopen',
  'redeem.verified.status': 'Status',
  'redeem.verified.remainingBalance': 'Resterend saldo',
};

export default { en, nl };
