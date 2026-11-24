/**
 * Business dashboard i18n — Onboarding feature area.
 *
 * Replaces the ad hoc inline `locale === 'en' ? X : Y` string-branching
 * previously scattered across the onboarding components/pages with the
 * real dictionary-driven `useBusinessLocalization()` hook (see
 * `src/providers/BusinessLocalizationProvider.jsx`). Every key below was
 * relocated from an existing ternary/object with its exact current wording
 * preserved on both sides — new Dutch text was only invented for strings
 * that were previously English-only with no existing Dutch branch
 * (`onboarding.plan.*`, `onboarding.profileChange.*`, and a handful of
 * always-English UI chrome strings like `onboarding.header.signOut`).
 */
export default {
  en: {
    // OnboardingProgressTracker.jsx — 5-step tracker labels + nav aria-label.
    'onboarding.tracker.ariaLabel': 'Onboarding progress',
    'onboarding.tracker.stepBusiness': 'Business',
    'onboarding.tracker.stepFirstGift': 'First Gift',
    'onboarding.tracker.stepReview': 'Review',
    'onboarding.tracker.stepPayoutDetails': 'Payout details',
    'onboarding.tracker.stepActivate': 'Activate',
    'onboarding.tracker.stepLive': 'Live',

    // OnboardingHeader.jsx
    'onboarding.header.signOut': 'Sign out',

    // OnboardingLiveScreen.jsx
    'onboarding.live.title': "You're live!",
    'onboarding.live.body': 'Your business and first Gift are now visible on Localgifts.',
    'onboarding.live.dashboard': 'Open Business Dashboard',
    'onboarding.live.newGift': 'Create another Gift',
    'onboarding.live.viewPage': 'View my page',
    'onboarding.live.sharePage': 'Share page',
    'onboarding.live.downloadQr': 'Download QR',
    'onboarding.live.copied': 'Copied',
    'onboarding.live.checklistBusinessPageLive': 'Business page live',
    'onboarding.live.checklistFirstGiftLive': 'First Gift live',
    'onboarding.live.checklistPaymentsReady': 'Payments ready',
    'onboarding.live.checklistRedemptionReady': 'Redemption ready',

    // OnboardingStatusScreen.jsx — STATUS_COPY
    'onboarding.status.draft.title': 'Almost there!',
    'onboarding.status.draft.body': 'Review your business details and first Gift, then submit them together.',
    'onboarding.status.draft.cta': 'Submit for review',
    'onboarding.status.draft.submitting': 'Submitting…',

    'onboarding.status.inReview.title': 'Your application is under review',
    'onboarding.status.inReview.body': "We're reviewing your business details and first Gift. We'll be in touch once a decision is made, no action is needed from you right now.",

    'onboarding.status.changesRequired.title': "You're close",
    'onboarding.status.changesRequired.body': 'A few quick updates and we can continue.',
    'onboarding.status.changesRequired.submit': 'Update and resubmit',
    'onboarding.status.changesRequired.submitting': 'Submitting…',

    'onboarding.status.approved.title': "You're approved, choose a plan to go live",
    'onboarding.status.approved.body': 'Your business and first Gift have been approved. Choose a plan to publish your Gift and go live.',
    'onboarding.status.approved.cta': 'Choose a plan',
    'onboarding.status.approved.valueProp1': 'Reach more local customers',
    'onboarding.status.approved.valueProp2': 'Sell your own Gifts',
    'onboarding.status.approved.valueProp3': '0% commission on Gift sales',
    'onboarding.status.approved.valueProp4': 'Simple to manage',
    'onboarding.status.approved.commission': '0% commission on Gift sales',
    'onboarding.status.approved.commissionNote': 'Payment-provider fees may still apply.',
    'onboarding.status.approved.perYear': '/year',
    'onboarding.status.approved.startingAt': 'Starting at',

    'onboarding.status.paid.title': 'Payment received',
    'onboarding.status.paid.body': 'Your payment was successful. We are completing the activation of your business. We will let you know as soon as your business and first Gift are live.',
    'onboarding.status.paid.note': 'No action is required right now.',

    'onboarding.status.rejected.title': "We can't approve your application right now",
    'onboarding.status.rejected.body': 'The business details do not match what we could verify.',
    'onboarding.status.rejected.step1': 'Check your details',
    'onboarding.status.rejected.step2': "Update anything that isn't correct",
    'onboarding.status.rejected.step3': 'Contact support',

    // OnboardingStatusScreen.jsx — CHECKLIST_LABELS
    'onboarding.checklist.businessSubmitted': 'Business submitted',
    'onboarding.checklist.firstGiftSubmitted': 'First Gift submitted',
    'onboarding.checklist.reviewInProgress': 'Review in progress',
    'onboarding.checklist.activateAfterApproval': 'Activate (after approval)',
    'onboarding.checklist.goLive': 'Go live',
    'onboarding.checklist.businessApproved': 'Business approved',
    'onboarding.checklist.firstGiftApproved': 'First Gift approved',
    'onboarding.checklist.payoutDetailsComplete': 'Payout details complete',
    'onboarding.checklist.subscriptionPaid': 'Subscription paid',
    'onboarding.checklist.activationInProgress': 'Activation in progress',

    // OnboardingStatusScreen.jsx — misc inline strings
    'onboarding.status.updateBusiness': 'Update business',
    'onboarding.status.updateGift': 'Update Gift',
    'onboarding.status.fillPayoutDetails': 'Fill in payout details',
    'onboarding.status.whatCanYouDo': 'What can you do?',
    'onboarding.status.contactSupport': 'Contact support',
    'onboarding.status.goFixIt': 'Go fix it',

    // PayoutDetailsForm.jsx
    'onboarding.payout.accountHolderRequired': 'Account holder name is required.',
    'onboarding.payout.ibanInvalid': 'Please enter a valid IBAN.',
    'onboarding.payout.bankNameRequired': 'Bank name is required.',
    'onboarding.payout.agreeRequired': 'You must agree to the payout terms and confirm the bank details.',
    'onboarding.payout.saveFailed': 'Could not save payout details.',
    'onboarding.payout.headingTitle': 'Bank & Payout Details',
    'onboarding.payout.headingBody': 'Enter your bank details to receive payouts when customers redeem your Gifts. These will be verified before going live.',
    'onboarding.payout.verificationStatusLabel': 'Verification status:',
    'onboarding.payout.verified': 'Verified',
    'onboarding.payout.changesRequested': 'Changes requested',
    'onboarding.payout.pendingVerification': 'Pending admin verification',
    'onboarding.payout.adminRequestedChanges': 'Admin requested changes:',
    'onboarding.payout.accountHolderLabel': 'Account holder name',
    'onboarding.payout.accountHolderPlaceholder': 'e.g. Bakery De Boer B.V.',
    'onboarding.payout.accountHolderHint': 'Official name as registered with your bank.',
    'onboarding.payout.ibanHint': 'European bank account number (starts with country code, e.g. NL).',
    'onboarding.payout.bankNameLabel': 'Bank name',
    'onboarding.payout.bankNamePlaceholder': 'e.g. ABN AMRO, ING, Rabobank',
    'onboarding.payout.securityNote': 'Your payout details will be securely stored and verified by our team. You can always update them later in Business Settings.',
    'onboarding.payout.agreeLabel': 'I confirm that these bank details are correct and agree to the payout terms.',
    'onboarding.payout.submitDefault': 'Save',
    'onboarding.payout.submittingDefault': 'Saving details…',

    // activation/payout-details/page.js
    'onboarding.payoutPage.submitContinue': 'Save & continue',
    'onboarding.payoutPage.submitContinueToPlan': 'Save & continue to plan',

    // activation/plan/page.js — new copy, no prior Dutch branch existed
    'onboarding.plan.pageTitle': 'Choose annual plan',
    'onboarding.plan.subscribedTitle': "You're subscribed!",
    'onboarding.plan.subscribedBody': 'Your {plan} plan is fully active and ready to go.',
    'onboarding.plan.goToGifts': 'Go to Gifts',
    'onboarding.plan.manageBilling': 'Manage billing',
    'onboarding.plan.selectTitle': 'Select your plan',
    'onboarding.plan.selectBody': 'Unlock full access to LocalGifts features and start reaching more customers.',
    'onboarding.plan.waitingPayment': 'Waiting for your payment to be confirmed…',
    'onboarding.plan.redirecting': 'Redirecting to checkout…',
    'onboarding.plan.unfinishedTitle': 'Your payment is not finished',
    'onboarding.plan.unfinishedMessage': 'You left the payment page before completing it. Nothing has been charged. Continue where you left off, or start again.',
    'onboarding.plan.unfinishedContinue': 'Continue to payment',
    'onboarding.plan.unfinishedRestart': 'Start again',
    'onboarding.plan.subscribePrefix': 'Subscribe,',
    'onboarding.plan.perYear': '/yr',
    'onboarding.plan.checkoutError': 'Could not start checkout. Please try again.',
    // Client doc "LG - Review" point 5 — real gap closed: FAILED/EXPIRED/
    // CANCELLED first-subscription-payment states previously had NO copy
    // at all (the page silently fell back to plan-selection with zero
    // explanation).
    'onboarding.plan.processingTitle': 'Processing payment',
    'onboarding.plan.processingMessage': "This may take a moment. You'll be redirected automatically once it's confirmed.",
    'onboarding.plan.pendingTitle': 'Payment pending',
    'onboarding.plan.pendingMessage': "We're waiting for your bank or payment provider to confirm this payment.",
    'onboarding.plan.failedTitle': 'Payment failed',
    'onboarding.plan.failedMessage': "The payment didn't go through — nothing was charged.",
    'onboarding.plan.expiredTitle': 'Payment expired',
    'onboarding.plan.expiredMessage': 'This payment link expired before it was completed.',
    'onboarding.plan.cancelledTitle': 'Payment cancelled',
    'onboarding.plan.cancelledMessage': 'You cancelled this payment — nothing was charged.',
    'onboarding.plan.alreadyActiveTitle': 'Already subscribed',
    'onboarding.plan.alreadyActiveMessage': 'This business already has an active subscription.',
    'onboarding.plan.tryAgain': 'Try again',
    'onboarding.plan.chooseNewPlan': 'Choose a plan',
    'onboarding.plan.backToDashboard': 'Back to dashboard',

    // activation/business/page.js (dead stub, docs/KNOWN_ISSUES.md #31)
    'onboarding.activationBusiness.title': 'Business setup',

    // ProfileChangeBanner.jsx — new copy, no prior Dutch branch existed
    'onboarding.profileChange.fieldLabelName': 'Name',
    'onboarding.profileChange.fieldLabelCategory': 'Category',
    'onboarding.profileChange.fieldLabelAddress': 'Address',
    'onboarding.profileChange.otherFieldLabel': 'Map location details',
    'onboarding.profileChange.fieldLabelKvk': 'KVK number',
    'onboarding.profileChange.fieldLabelDescription': 'Description',
    'onboarding.profileChange.fieldLabelWebsite': 'Website',
    'onboarding.profileChange.fieldLabelContact': 'Contact details',
    'onboarding.profileChange.fieldLabelHours': 'Opening hours',
    'onboarding.profileChange.fieldLabelPhotos': 'Photos',
    'onboarding.profileChange.fieldLabelTags': 'Business characteristics',
    'onboarding.profileChange.waitingBadge': 'Waiting for review',
    'onboarding.profileChange.reviewHint': 'LocalGifts reviews changes here before customers see them.',
    'onboarding.profileChange.savedForReview': 'Saved. Your change is waiting for review. Customers see it once LocalGifts has accepted it.',
    'onboarding.profileChange.formNote': 'This form shows your changes that are waiting for review. Customers still see your current details.',
    'onboarding.profileChange.hoursNote': 'These opening hours are waiting for review. Customers still see your current hours. A temporary change can go in Special opening hours, which apply right away.',
    'onboarding.profileChange.galleryNote': 'Your photo changes are waiting for review. Customers still see your current photos, in the current order.',
    'onboarding.profileChange.pendingTitle': 'Your profile changes are pending review',
    'onboarding.profileChange.changesRequestedTitle': 'Changes requested',
    'onboarding.profileChange.approvedTitle': 'Your profile changes are now live',
    'onboarding.profileChange.rejectedTitle': 'Your profile changes were rejected',
    'onboarding.profileChange.pendingBody': 'Your business stays live with its current details until this is resolved.',
    'onboarding.profileChange.approvedBody': 'The new details you submitted are now visible to customers.',
    'onboarding.profileChange.rejectedBody': 'Your business keeps its current details — nothing changed.',
    'onboarding.profileChange.dismiss': 'Dismiss',
  },
  nl: {
    // OnboardingProgressTracker.jsx
    'onboarding.tracker.ariaLabel': 'Voortgang aanmelding',
    'onboarding.tracker.stepBusiness': 'Bedrijf',
    'onboarding.tracker.stepFirstGift': 'Eerste Gift',
    'onboarding.tracker.stepReview': 'Beoordeling',
    'onboarding.tracker.stepPayoutDetails': 'Uitbetaling',
    'onboarding.tracker.stepActivate': 'Live gaan',
    'onboarding.tracker.stepLive': 'Live',

    // OnboardingHeader.jsx
    'onboarding.header.signOut': 'Uitloggen',

    // OnboardingLiveScreen.jsx
    'onboarding.live.title': 'Je zaak staat live!',
    'onboarding.live.body': 'Je zaak en eerste Gift zijn nu zichtbaar op Localgifts.',
    'onboarding.live.dashboard': 'Open bedrijfsdashboard',
    'onboarding.live.newGift': 'Maak nog een Gift',
    'onboarding.live.viewPage': 'Bekijk mijn pagina',
    'onboarding.live.sharePage': 'Deel pagina',
    'onboarding.live.downloadQr': 'Download QR',
    'onboarding.live.copied': 'Gekopieerd',
    'onboarding.live.checklistBusinessPageLive': 'Bedrijfspagina live',
    'onboarding.live.checklistFirstGiftLive': 'Eerste Gift live',
    'onboarding.live.checklistPaymentsReady': 'Betalingen gereed',
    'onboarding.live.checklistRedemptionReady': 'Inwisselen gereed',

    // OnboardingStatusScreen.jsx — STATUS_COPY
    'onboarding.status.draft.title': 'Bijna klaar!',
    'onboarding.status.draft.body': 'Bekijk je bedrijfsgegevens en eerste Gift, en dien ze samen in.',
    'onboarding.status.draft.cta': 'Indienen ter beoordeling',
    'onboarding.status.draft.submitting': 'Bezig met indienen…',

    'onboarding.status.inReview.title': 'Je aanvraag wordt beoordeeld',
    'onboarding.status.inReview.body': 'We beoordelen je bedrijfsgegevens en eerste Gift. We nemen contact op zodra er een beslissing is genomen, je hoeft nu niets te doen.',

    'onboarding.status.changesRequired.title': 'Je bent er bijna',
    'onboarding.status.changesRequired.body': 'Nog een paar wijzigingen, dan kunnen we verder.',
    'onboarding.status.changesRequired.submit': 'Bijwerken en opnieuw indienen',
    'onboarding.status.changesRequired.submitting': 'Bezig met indienen…',

    'onboarding.status.approved.title': 'Je bent goedgekeurd, kies een abonnement om live te gaan',
    'onboarding.status.approved.body': 'Je zaak en eerste Gift zijn goedgekeurd. Kies een abonnement om je Gift te publiceren en live te gaan.',
    'onboarding.status.approved.cta': 'Kies een abonnement',
    'onboarding.status.approved.valueProp1': 'Bereik meer lokale klanten',
    'onboarding.status.approved.valueProp2': 'Verkoop je eigen Gifts',
    'onboarding.status.approved.valueProp3': '0% commissie op Gift-verkopen',
    'onboarding.status.approved.valueProp4': 'Eenvoudig te beheren',
    'onboarding.status.approved.commission': '0% commissie op Gift-verkopen',
    'onboarding.status.approved.commissionNote': 'Betaalprovider-kosten kunnen nog van toepassing zijn.',
    'onboarding.status.approved.perYear': '/jaar',
    'onboarding.status.approved.startingAt': 'Vanaf',

    'onboarding.status.paid.title': 'Betaling ontvangen',
    'onboarding.status.paid.body': 'Je betaling is gelukt. We ronden de activatie van je zaak af. Je ontvangt bericht zodra je zaak en eerste Gift live staan.',
    'onboarding.status.paid.note': 'Je hoeft nu niets te doen.',

    'onboarding.status.rejected.title': 'We kunnen je aanvraag nu niet goedkeuren',
    'onboarding.status.rejected.body': 'De bedrijfsgegevens komen niet overeen met wat we konden verifiëren.',
    'onboarding.status.rejected.step1': 'Controleer je bedrijfsgegevens',
    'onboarding.status.rejected.step2': 'Werk bij wat niet klopt',
    'onboarding.status.rejected.step3': 'Neem contact op met support',

    // OnboardingStatusScreen.jsx — CHECKLIST_LABELS
    'onboarding.checklist.businessSubmitted': 'Bedrijf ingediend',
    'onboarding.checklist.firstGiftSubmitted': 'Eerste Gift ingediend',
    'onboarding.checklist.reviewInProgress': 'Beoordeling loopt',
    'onboarding.checklist.activateAfterApproval': 'Live gaan (na goedkeuring)',
    'onboarding.checklist.goLive': 'Live gaan',
    'onboarding.checklist.businessApproved': 'Bedrijf goedgekeurd',
    'onboarding.checklist.firstGiftApproved': 'Eerste Gift goedgekeurd',
    'onboarding.checklist.payoutDetailsComplete': 'Uitbetalingsgegevens ingevuld',
    'onboarding.checklist.subscriptionPaid': 'Abonnement betaald',
    'onboarding.checklist.activationInProgress': 'Activatie loopt',

    // OnboardingStatusScreen.jsx — misc inline strings
    'onboarding.status.updateBusiness': 'Bedrijf bijwerken',
    'onboarding.status.updateGift': 'Gift bijwerken',
    'onboarding.status.fillPayoutDetails': 'Uitbetalingsgegevens invullen',
    'onboarding.status.whatCanYouDo': 'Wat kun je doen?',
    'onboarding.status.contactSupport': 'Contact opnemen met support',
    'onboarding.status.goFixIt': 'Ga het oplossen',

    // PayoutDetailsForm.jsx
    'onboarding.payout.accountHolderRequired': 'Naam van de rekeninghouder is verplicht.',
    'onboarding.payout.ibanInvalid': 'Voer een geldig IBAN-nummer in.',
    'onboarding.payout.bankNameRequired': 'Banknaam is verplicht.',
    'onboarding.payout.agreeRequired': 'Je moet akkoord gaan met de uitbetalingsvoorwaarden en de bankgegevens bevestigen.',
    'onboarding.payout.saveFailed': 'Kon uitbetalingsgegevens niet opslaan.',
    'onboarding.payout.headingTitle': 'Bank- en uitbetalingsgegevens',
    'onboarding.payout.headingBody': 'Vul je rekeninggegevens in om uitbetalingen te ontvangen wanneer klanten je Gifts verzilveren. Deze worden geverifieerd voor activatie.',
    'onboarding.payout.verificationStatusLabel': 'Verificatiestatus:',
    'onboarding.payout.verified': 'Geverifieerd',
    'onboarding.payout.changesRequested': 'Wijzigingen gevraagd',
    'onboarding.payout.pendingVerification': 'In afwachting van verificatie',
    'onboarding.payout.adminRequestedChanges': 'Admin vraagt om wijzigingen:',
    'onboarding.payout.accountHolderLabel': 'Naam rekeninghouder',
    'onboarding.payout.accountHolderPlaceholder': 'bv. Bakkerij De Boer B.V.',
    'onboarding.payout.accountHolderHint': 'Officiële naam zoals geregistreerd bij je bank.',
    'onboarding.payout.ibanHint': 'Europees bankrekeningnummer (begint met landcode, bv. NL).',
    'onboarding.payout.bankNameLabel': 'Banknaam',
    'onboarding.payout.bankNamePlaceholder': 'bv. ABN AMRO, ING, Rabobank',
    'onboarding.payout.securityNote': 'Je uitbetalingsgegevens worden veilig opgeslagen en gecontroleerd door ons team. Je kunt ze later altijd wijzigen via Instellingen.',
    'onboarding.payout.agreeLabel': 'Ik bevestig dat deze bankgegevens juist zijn en ga akkoord met de uitbetalingsvoorwaarden.',
    'onboarding.payout.submitDefault': 'Opslaan',
    'onboarding.payout.submittingDefault': 'Gegevens opslaan…',

    // activation/payout-details/page.js
    'onboarding.payoutPage.submitContinue': 'Opslaan en doorgaan',
    'onboarding.payoutPage.submitContinueToPlan': 'Opslaan en verder naar abonnement',

    // activation/plan/page.js — new copy, no prior Dutch branch existed
    'onboarding.plan.pageTitle': 'Kies jaarabonnement',
    'onboarding.plan.subscribedTitle': 'Je bent geabonneerd!',
    'onboarding.plan.subscribedBody': 'Je {plan}-abonnement is volledig actief en klaar voor gebruik.',
    'onboarding.plan.goToGifts': 'Naar Gifts',
    'onboarding.plan.manageBilling': 'Facturatie beheren',
    'onboarding.plan.selectTitle': 'Kies je abonnement',
    'onboarding.plan.selectBody': 'Ontgrendel volledige toegang tot LocalGifts-functies en bereik meer klanten.',
    'onboarding.plan.waitingPayment': 'Wachten op bevestiging van je betaling…',
    'onboarding.plan.redirecting': 'Doorsturen naar afrekenen…',
    'onboarding.plan.unfinishedTitle': 'Je betaling is niet afgerond',
    'onboarding.plan.unfinishedMessage': 'Je hebt de betaalpagina verlaten voordat je klaar was. Er is niets afgeschreven. Ga verder waar je gebleven was, of begin opnieuw.',
    'onboarding.plan.unfinishedContinue': 'Verder naar betaling',
    'onboarding.plan.unfinishedRestart': 'Opnieuw beginnen',
    'onboarding.plan.subscribePrefix': 'Abonneren,',
    'onboarding.plan.perYear': '/jaar',
    'onboarding.plan.checkoutError': 'Kon het afrekenen niet starten. Probeer het opnieuw.',
    'onboarding.plan.processingTitle': 'Betaling wordt verwerkt',
    'onboarding.plan.processingMessage': 'Dit kan even duren. Je wordt automatisch doorgestuurd zodra dit bevestigd is.',
    'onboarding.plan.pendingTitle': 'Betaling in afwachting',
    'onboarding.plan.pendingMessage': 'We wachten op bevestiging van je bank of betaalprovider.',
    'onboarding.plan.failedTitle': 'Betaling mislukt',
    'onboarding.plan.failedMessage': 'De betaling is niet gelukt — er is niets in rekening gebracht.',
    'onboarding.plan.expiredTitle': 'Betaling verlopen',
    'onboarding.plan.expiredMessage': 'Deze betaallink is verlopen voordat de betaling werd voltooid.',
    'onboarding.plan.cancelledTitle': 'Betaling geannuleerd',
    'onboarding.plan.cancelledMessage': 'Je hebt deze betaling geannuleerd — er is niets in rekening gebracht.',
    'onboarding.plan.alreadyActiveTitle': 'Al geabonneerd',
    'onboarding.plan.alreadyActiveMessage': 'Deze zaak heeft al een actief abonnement.',
    'onboarding.plan.tryAgain': 'Opnieuw proberen',
    'onboarding.plan.chooseNewPlan': 'Kies een abonnement',
    'onboarding.plan.backToDashboard': 'Terug naar dashboard',

    // activation/business/page.js (dead stub, docs/KNOWN_ISSUES.md #31)
    'onboarding.activationBusiness.title': 'Bedrijfsinstellingen',

    // ProfileChangeBanner.jsx — new copy, no prior Dutch branch existed
    'onboarding.profileChange.fieldLabelName': 'Naam',
    'onboarding.profileChange.fieldLabelCategory': 'Categorie',
    'onboarding.profileChange.fieldLabelAddress': 'Adres',
    'onboarding.profileChange.otherFieldLabel': 'Locatiegegevens op de kaart',
    'onboarding.profileChange.fieldLabelKvk': 'KVK-nummer',
    'onboarding.profileChange.fieldLabelDescription': 'Beschrijving',
    'onboarding.profileChange.fieldLabelWebsite': 'Website',
    'onboarding.profileChange.fieldLabelContact': 'Contactgegevens',
    'onboarding.profileChange.fieldLabelHours': 'Openingstijden',
    'onboarding.profileChange.fieldLabelPhotos': "Foto's",
    'onboarding.profileChange.fieldLabelTags': 'Bedrijfskenmerken',
    'onboarding.profileChange.waitingBadge': 'Wacht op beoordeling',
    'onboarding.profileChange.reviewHint': 'LocalGifts beoordeelt wijzigingen hier voordat klanten ze zien.',
    'onboarding.profileChange.savedForReview': 'Opgeslagen. Je wijziging wacht op beoordeling. Klanten zien deze zodra LocalGifts hem heeft goedgekeurd.',
    'onboarding.profileChange.formNote': 'Dit formulier toont je wijzigingen die op beoordeling wachten. Klanten zien nog je huidige gegevens.',
    'onboarding.profileChange.hoursNote': 'Deze openingstijden wachten op beoordeling. Klanten zien nog je huidige tijden. Een tijdelijke wijziging kun je kwijt bij Afwijkende openingstijden, die gelden direct.',
    'onboarding.profileChange.galleryNote': "Je fotowijzigingen wachten op beoordeling. Klanten zien nog je huidige foto's, in de huidige volgorde.",
    'onboarding.profileChange.pendingTitle': 'Je profielwijzigingen wachten op beoordeling',
    'onboarding.profileChange.changesRequestedTitle': 'Wijzigingen gevraagd',
    'onboarding.profileChange.approvedTitle': 'Je profielwijzigingen zijn nu live',
    'onboarding.profileChange.rejectedTitle': 'Je profielwijzigingen zijn afgewezen',
    'onboarding.profileChange.pendingBody': 'Je bedrijf blijft live met de huidige gegevens totdat dit is opgelost.',
    'onboarding.profileChange.approvedBody': 'De nieuwe gegevens die je hebt ingediend zijn nu zichtbaar voor klanten.',
    'onboarding.profileChange.rejectedBody': 'Je bedrijf behoudt de huidige gegevens — er is niets veranderd.',
    'onboarding.profileChange.dismiss': 'Sluiten',
  },
};
