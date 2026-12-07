// Checkout brief 02 (30 Nov 2026), section 5.1: Step 3 of Zelf ontvangen (Receive Yourself) with the optional Gift Reveal that is emailed to
// another person. NL copy from the client's mock-up (page 5). New keys (srv.*), so no older CMS row overrides them. Registered in ../index.js.
const en = {
  'srv.title_a': 'Almost',
  'srv.title_b': 'done!',
  'srv.subtitle': 'Review, check and pay for your gift.',
  'srv.self_title': 'Receive it yourself',
  'srv.self_body': 'You receive the Gift in your account after payment.',
  'srv.change': 'Change',
  'srv.reveal_title': 'Gift Reveal',
  'srv.optional': 'Optional',
  'srv.added': 'Added',
  'srv.reveal_pitch': 'Surprising someone or enjoying it together? Add a personal Gift Reveal.',
  'srv.example': 'View example',
  'srv.example_aria': 'Play the example Gift Reveal',
  'srv.add': 'Add Gift Reveal',
  'srv.preview': 'Preview',
  'srv.edit': 'Edit',
  'srv.remove': 'Remove',
  'srv.removing': 'Removing…',
  'srv.with_video': 'With video message',
  'srv.to_title': 'Who receives the Gift Reveal?',
  'srv.to_name': 'Name',
  'srv.to_name_placeholder': 'e.g. Mum or Alex',
  'srv.to_email': 'Email address',
  'srv.to_email_placeholder': 'name@email.com',
  'srv.to_hint': 'We only email the Gift Reveal, right after payment. The Gift itself, with its QR code and code, stays with you.',
  'srv.err_name': 'Fill in the name of the person who gets the Gift Reveal.',
  'srv.err_email': 'Enter a valid email address for the Gift Reveal.',
  'srv.err_save': 'Could not save the Gift Reveal details, please try again.',
  'srv.thanks_sent': 'We emailed the Gift Reveal to {name}. The Gift itself stays with you.',
  'srv.share_sent': 'Emailed to {name}',
  'srv.share_opened': 'Opened',
  // Self Receive checkout V3 (client brief, 3 Dec 2026): the optional Invitation on Step 3. Exact client copy where the brief gives it (V3);
  // the remaining lines (own) follow the same tone.
  'srv3.title': 'Want to invite someone?', // V3
  'srv3.body': 'The Gift stays yours. After payment, you can share the invitation.', // V3
  'srv3.example': 'View example', // V3
  'srv3.example_aria': 'View an example invitation', // own
  'srv3.create': '+ Create invitation', // V3
  'srv3.details': 'Your details', // V3
  'srv3.saved_title': 'Your invitation', // own
  'srv3.saved_body': 'After payment, you can share it. The Gift stays yours.', // own
  'srv3.rsvp': 'With RSVP', // own
  'srv3.open_aria': 'View your invitation', // own
  'srv3.save': 'Save invitation', // own
  'srv3.cancel': 'Cancel', // own
  'srv3.example_title': 'Example invitation', // own
  'srv3.preview_title': 'Your invitation', // own
  'srv3.err_remove': 'Could not remove the invitation, please try again.', // own
  'srv3.share_title': 'Share your invitation', // own
  'srv3.share_body': 'Your guests see the invitation and the Gift, never its QR code, code or balance. The Gift stays yours.', // own
  'srv3.manage': 'Manage in My invitations', // own
  'srv3.share_pending': 'Your invitation is almost ready. You will find it in My invitations.', // own
};


const nl = {
  'srv.title_a': 'Bijna',
  'srv.title_b': 'klaar!',
  'srv.subtitle': 'Bekijk, controleer en betaal je cadeau.',
  'srv.self_title': 'Zelf ontvangen',
  'srv.self_body': 'Je ontvangt de Gift na betaling in je account.',
  'srv.change': 'Wijzigen',
  'srv.reveal_title': 'Gift Reveal',
  'srv.optional': 'Optioneel',
  'srv.added': 'Toegevoegd',
  'srv.reveal_pitch': 'Iemand verrassen of samen genieten? Voeg een persoonlijke Gift Reveal toe.',
  'srv.example': 'Bekijk voorbeeld',
  'srv.example_aria': 'Speel de voorbeeld-Gift Reveal af',
  'srv.add': 'Gift Reveal toevoegen',
  'srv.preview': 'Bekijken',
  'srv.edit': 'Bewerken',
  'srv.remove': 'Verwijderen',
  'srv.removing': 'Verwijderen…',
  'srv.with_video': 'Met videoboodschap',
  'srv.to_title': 'Wie ontvangt de Gift Reveal?',
  'srv.to_name': 'Naam',
  'srv.to_name_placeholder': 'Bijv. Mama of Alex',
  'srv.to_email': 'E-mailadres',
  'srv.to_email_placeholder': 'naam@email.nl',
  'srv.to_hint': 'We mailen alleen de Gift Reveal, direct na betaling. De Gift zelf, met QR-code en code, blijft van jou.',
  'srv.err_name': 'Vul de naam in van wie de Gift Reveal ontvangt.',
  'srv.err_email': 'Vul een geldig e-mailadres in voor de Gift Reveal.',
  'srv.err_save': 'De gegevens van de Gift Reveal konden niet worden opgeslagen. Probeer het opnieuw.',
  'srv.thanks_sent': 'We hebben de Gift Reveal naar {name} gemaild. De Gift zelf blijft van jou.',
  'srv.share_sent': 'Gemaild naar {name}',
  'srv.share_opened': 'Geopend',
  'srv3.title': 'Iemand uitnodigen?',
  'srv3.body': 'De Gift blijft van jou. Na betaling kun je de uitnodiging delen.',
  'srv3.example': 'Bekijk voorbeeld',
  'srv3.example_aria': 'Bekijk een voorbeeld van een uitnodiging',
  'srv3.create': '+ Uitnodiging maken',
  'srv3.details': 'Jouw gegevens',
  'srv3.saved_title': 'Jouw uitnodiging',
  'srv3.saved_body': 'Na betaling kun je hem delen. De Gift blijft van jou.',
  'srv3.rsvp': 'Met reageren (RSVP)',
  'srv3.open_aria': 'Bekijk je uitnodiging',
  'srv3.save': 'Uitnodiging opslaan',
  'srv3.cancel': 'Annuleren',
  'srv3.example_title': 'Voorbeelduitnodiging',
  'srv3.preview_title': 'Jouw uitnodiging',
  'srv3.err_remove': 'De uitnodiging kon niet worden verwijderd. Probeer het opnieuw.',
  'srv3.share_title': 'Deel je uitnodiging',
  'srv3.share_body': 'Je gasten zien de uitnodiging en de Gift, nooit de QR-code, de code of het saldo. De Gift blijft van jou.',
  'srv3.manage': 'Beheer in Mijn uitnodigingen',
  'srv3.share_pending': 'Je uitnodiging staat bijna klaar. Je vindt hem in Mijn uitnodigingen.',
};


const selfreveal = { en, nl };
export default selfreveal;
