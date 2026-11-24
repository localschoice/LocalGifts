/**
 * lib/email.occasionCopy.js
 *
 * A2 FINAL: the client's occasion/occasion_copy_NL_EN.json, unchanged (sha256 of the source file: 65cb694837a81decd06f78d2246a60a8241fb22e5f4b2da4988051929ef3dd3f). The sole source of occasion
 * copy for the recipient emails: do not edit by hand; replace the object below when the client supplies a new file. Kept as a module
 * rather than a .json file so the Vercel bundle always includes it. Its `banner` paths are concept art and are not used in production.
 */
export default {
  "version": "A2 FINAL — compact merged NL/EN copy · 2026-11-05",
  "source_of_truth": "Merged from A2.1 + A2.2; this file supersedes preceding occasion text packs.",
  "only_for_recipient_events": [
    "G01",
    "G02",
    "G03",
    "G04",
    "G07"
  ],
  "dictionary": {
    "birthday": {
      "id": "birthday",
      "label_nl": "Verjaardag",
      "aliases": [
        "birthday",
        "verjaardag"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} feliciteert je met je verjaardag!",
          "preheader": "{{sender_name}} heeft iets bijzonders voor je klaargezet.",
          "headline": "{{sender_name}} heeft iets voor je klaargezet.",
          "body": "Van harte gefeliciteerd! {{sender_name}} heeft aan je gedacht en een verrassing voor je klaargezet. Wat het is? Dat ontdek je als je het opent.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Een feestelijk gebaar",
          "microcopy": "Speciaal voor jouw verjaardag."
        },
        "en": {
          "subject": "{{sender_name}} wishes you a happy birthday!",
          "preheader": "A birthday surprise from {{sender_name}} is waiting.",
          "headline": "{{sender_name}} has something waiting for you.",
          "body": "Happy birthday! {{sender_name}} thought of you and left a little surprise. What is it? That is yours to discover.",
          "cta": "Unwrap your Gift",
          "eyebrow": "A birthday gesture",
          "microcopy": "Just for your birthday."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je verjaardagscadeau van {{sender_name}} wacht nog.",
          "preheader": "Die verjaardagsverrassing is nog niet uitgepakt.",
          "headline": "Nog iets om uit te pakken.",
          "body": "De verrassing van {{sender_name}} staat nog voor je klaar. Je kunt die openen wanneer je wilt.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Een feestelijk gebaar",
          "microcopy": "Speciaal voor jouw verjaardag."
        },
        "en": {
          "subject": "Your birthday Gift from {{sender_name}} is still waiting.",
          "preheader": "Your birthday surprise is still unopened.",
          "headline": "Still something to unwrap.",
          "body": "The surprise from {{sender_name}} is still waiting. Open it whenever you like.",
          "cta": "Unwrap your Gift",
          "eyebrow": "A birthday gesture",
          "microcopy": "Just for your birthday."
        }
      },
      "tone": "joyful",
      "final_reminder": {
        "nl": {
          "subject": "Je verjaardagsverrassing van {{sender_name}} is er nog.",
          "preheader": "Een cadeautje dat op je wacht.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een feestelijk gebaar",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "Your birthday surprise from {{sender_name}} is still here.",
          "preheader": "A birthday gift is waiting.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A birthday gesture",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een feestelijk gebaar",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A birthday gesture",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "christmas": {
      "id": "christmas",
      "label_nl": "Kerst",
      "aliases": [
        "kerst",
        "christmas",
        "kerstmis"
      ],
      "banner": "assets/banners/gift-festive.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft een kerstverrassing voor je.",
          "preheader": "Een warm kerstgebaar, speciaal voor jou.",
          "headline": "Een kerstgebaar van {{sender_name}}.",
          "body": "{{sender_name}} heeft aan je gedacht deze kerst. Er staat iets voor je klaar om uit te pakken.",
          "cta": "Pak je kerstcadeau uit",
          "eyebrow": "Een kerstgebaar",
          "microcopy": "Met warmte gegeven."
        },
        "en": {
          "subject": "{{sender_name}} has a Christmas surprise for you.",
          "preheader": "A warm Christmas gesture just for you.",
          "headline": "A Christmas gesture from {{sender_name}}.",
          "body": "{{sender_name}} thought of you this Christmas. There is a surprise waiting to be unwrapped.",
          "cta": "Unwrap your Christmas Gift",
          "eyebrow": "A Christmas gesture",
          "microcopy": "Given with warmth."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je kerstverrassing van {{sender_name}} staat nog klaar.",
          "preheader": "Er is nog iets feestelijks te openen.",
          "headline": "Nog één kerstverrassing.",
          "body": "{{sender_name}} heeft een kerstgebaar voor je klaarstaan. Je kunt het nog steeds openen.",
          "cta": "Pak je kerstcadeau uit",
          "eyebrow": "Een kerstgebaar",
          "microcopy": "Met warmte gegeven."
        },
        "en": {
          "subject": "Your Christmas surprise from {{sender_name}} is still waiting.",
          "preheader": "There is still something festive to open.",
          "headline": "One more Christmas surprise.",
          "body": "{{sender_name}} has a Christmas gesture waiting for you. You can still open it.",
          "cta": "Unwrap your Christmas Gift",
          "eyebrow": "A Christmas gesture",
          "microcopy": "Given with warmth."
        }
      },
      "tone": "festive",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een kerstgebaar",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A Christmas gesture",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een kerstgebaar",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A Christmas gesture",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "valentines": {
      "id": "valentines",
      "label_nl": "Valentijn",
      "aliases": [
        "valentijn",
        "valentijnsdag",
        "valentines",
        "valentine’s day"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets liefs voor je op Valentijnsdag.",
          "preheader": "Niet alles hoeft meteen verklapt te worden.",
          "headline": "Een Valentijnsverrassing voor jou.",
          "body": "Sommige gebaren zeggen meer dan woorden. {{sender_name}} heeft iets voor je klaargezet.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Met een beetje extra aandacht",
          "microcopy": "Speciaal voor jou."
        },
        "en": {
          "subject": "{{sender_name}} has something sweet for you this Valentine’s Day.",
          "preheader": "Some things are better left a surprise.",
          "headline": "A Valentine’s surprise for you.",
          "body": "Some gestures say more than words. {{sender_name}} has something waiting for you.",
          "cta": "Discover your surprise",
          "eyebrow": "With a little extra care",
          "microcopy": "Just for you."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Een Valentijnsgebaar van {{sender_name}} wacht nog",
          "preheader": "Je hebt nog iets persoonlijks van {{sender_name}} om te openen.",
          "headline": "Er staat nog iets voor je klaar",
          "body": "Het Valentijnsgebaar van {{sender_name}} staat nog klaar.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Met een beetje extra aandacht",
          "microcopy": "Speciaal voor jou."
        },
        "en": {
          "subject": "A Valentine’s gesture is still waiting",
          "preheader": "You still have something personal from {{sender_name}} to open.",
          "headline": "Something personal awaits",
          "body": "The Valentine’s gesture from {{sender_name}} is still waiting for you.",
          "cta": "See your surprise",
          "eyebrow": "With a little extra care",
          "microcopy": "Just for you."
        }
      },
      "tone": "romantic",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Met een beetje extra aandacht",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "With a little extra care",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Met een beetje extra aandacht",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "With a little extra care",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "mothers_day": {
      "id": "mothers_day",
      "label_nl": "Moederdag",
      "aliases": [
        "moederdag",
        "mothers_day",
        "mother’s day"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} denkt aan je op Moederdag.",
          "preheader": "Een persoonlijk gebaar voor Moederdag.",
          "headline": "Speciaal voor jou op Moederdag.",
          "body": "{{sender_name}} heeft iets persoonlijks voor je klaarstaan. Wat het is, ontdek je wanneer je het opent.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Met liefdevolle aandacht gegeven."
        },
        "en": {
          "subject": "{{sender_name}} is thinking of you on Mother’s Day.",
          "preheader": "A personal Mother’s Day gesture.",
          "headline": "Something for you on Mother’s Day.",
          "body": "{{sender_name}} has something personal waiting for you. Discover it when you open your Gift.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "Given with love and care."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Er wacht nog een Moederdaggebaar op je",
          "preheader": "{{sender_name}} heeft iets voor je klaargezet.",
          "headline": "Nog iets om te openen",
          "body": "Er staat nog een lief Moederdaggebaar van {{sender_name}} klaar.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Met liefdevolle aandacht gegeven."
        },
        "en": {
          "subject": "A Mother’s Day gesture is still waiting",
          "preheader": "{{sender_name}} has something waiting for you.",
          "headline": "Still something to open",
          "body": "A thoughtful Mother’s Day gesture from {{sender_name}} is still waiting.",
          "cta": "See the gesture",
          "eyebrow": "A moment for you",
          "microcopy": "Given with love and care."
        }
      },
      "tone": "tender",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "fathers_day": {
      "id": "fathers_day",
      "label_nl": "Vaderdag",
      "aliases": [
        "vaderdag",
        "fathers_day",
        "father’s day"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets voor je op Vaderdag.",
          "preheader": "Een persoonlijke verrassing voor Vaderdag.",
          "headline": "Een Vaderdaggebaar van {{sender_name}}.",
          "body": "{{sender_name}} heeft op Vaderdag aan je gedacht en iets voor je klaargezet.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Met aandacht uitgekozen."
        },
        "en": {
          "subject": "{{sender_name}} has something for you on Father’s Day.",
          "preheader": "A personal Father’s Day surprise.",
          "headline": "A Father’s Day gesture from {{sender_name}}.",
          "body": "{{sender_name}} thought of you on Father’s Day and has something waiting for you.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "Thoughtfully chosen."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je Vaderdagverrassing wacht nog op je",
          "preheader": "Je hebt nog iets van {{sender_name}} om te openen.",
          "headline": "Nog een verrassing",
          "body": "Het Vaderdaggebaar van {{sender_name}} staat nog voor je klaar.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Met aandacht uitgekozen."
        },
        "en": {
          "subject": "Your Father’s Day surprise is still waiting",
          "preheader": "There is still something from {{sender_name}} to open.",
          "headline": "One more surprise",
          "body": "The Father’s Day gesture from {{sender_name}} is still waiting.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "Thoughtfully chosen."
        }
      },
      "tone": "tender",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een moment voor jou",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A moment for you",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "anniversary": {
      "id": "anniversary",
      "label_nl": "Jubileum",
      "aliases": [
        "jubileum",
        "anniversary",
        "liefde & jubileum",
        "liefde/jubileum"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} viert een bijzonder moment met je.",
          "preheader": "Voor een moment dat het vieren waard is.",
          "headline": "Er valt iets te vieren.",
          "body": "Sommige momenten verdienen wat extra aandacht. {{sender_name}} heeft een verrassing voor je klaarstaan.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Samen iets vieren",
          "microcopy": "Voor een bijzonder moment."
        },
        "en": {
          "subject": "{{sender_name}} is celebrating a special moment with you.",
          "preheader": "For a moment worth celebrating.",
          "headline": "There is something to celebrate.",
          "body": "Some moments deserve a little extra attention. {{sender_name}} has a surprise waiting for you.",
          "cta": "Discover your surprise",
          "eyebrow": "Celebrating together",
          "microcopy": "For a special moment."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Er staat nog iets bijzonders van {{sender_name}} klaar",
          "preheader": "Het persoonlijke gebaar van {{sender_name}} wacht nog op je.",
          "headline": "Een bijzonder moment",
          "body": "{{sender_name}} heeft iets voor je klaargezet om jullie bijzondere moment te vieren.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Samen iets vieren",
          "microcopy": "Voor een bijzonder moment."
        },
        "en": {
          "subject": "Something special from {{sender_name}} is still waiting",
          "preheader": "{{sender_name}}’s personal gesture is still waiting.",
          "headline": "A special moment",
          "body": "{{sender_name}} has something waiting to celebrate your special moment.",
          "cta": "See your surprise",
          "eyebrow": "Celebrating together",
          "microcopy": "For a special moment."
        }
      },
      "tone": "romantic",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Samen iets vieren",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "Celebrating together",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Samen iets vieren",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "Celebrating together",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "thank_you": {
      "id": "thank_you",
      "label_nl": "Bedankt",
      "aliases": [
        "bedankt",
        "thank_you",
        "thank you",
        "waardering laten zien",
        "waardering"
      ],
      "banner": "assets/banners/gift-quiet.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} wil je graag bedanken.",
          "preheader": "Soms zegt een gebaar meer dan een bedankje.",
          "headline": "Een bedankje van {{sender_name}}.",
          "body": "{{sender_name}} wil je laten weten dat je gewaardeerd wordt. Er staat een persoonlijk gebaar voor je klaar.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een persoonlijk bedankje",
          "microcopy": "Een bedankje dat je mag uitpakken."
        },
        "en": {
          "subject": "{{sender_name}} wants to say thank you.",
          "preheader": "Sometimes a gesture says more than words.",
          "headline": "A thank-you from {{sender_name}}.",
          "body": "{{sender_name}} wants you to know you are appreciated. A personal gesture is waiting for you.",
          "cta": "See the gesture",
          "eyebrow": "A personal thank-you",
          "microcopy": "A thank-you you can unwrap."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Het bedankje van {{sender_name}} wacht nog.",
          "preheader": "Een bedankje blijft soms even liggen.",
          "headline": "Nog een bedankje om te openen.",
          "body": "{{sender_name}} heeft een bedankje voor je klaarstaan. Neem gerust een moment om het te bekijken.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een persoonlijk bedankje",
          "microcopy": "Een bedankje dat je mag uitpakken."
        },
        "en": {
          "subject": "A thank-you from {{sender_name}} is still waiting.",
          "preheader": "A little thank-you is still waiting.",
          "headline": "A thank-you to open.",
          "body": "{{sender_name}} has a thoughtful thank-you waiting. Take a moment whenever you like.",
          "cta": "See the gesture",
          "eyebrow": "A personal thank-you",
          "microcopy": "A thank-you you can unwrap."
        }
      },
      "tone": "tender",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een persoonlijk bedankje",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A personal thank-you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een persoonlijk bedankje",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A personal thank-you",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "new_start": {
      "id": "new_start",
      "label_nl": "Nieuwe start",
      "aliases": [
        "nieuwe start",
        "new_start",
        "succes & nieuwe start",
        "nieuwe baan",
        "nieuwe begin"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} wenst je een mooie nieuwe start.",
          "preheader": "Een nieuw hoofdstuk verdient een mooi gebaar.",
          "headline": "Op naar wat komt.",
          "body": "Een nieuw begin is bijzonder. {{sender_name}} heeft aan je gedacht en een verrassing voor je klaargezet.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Een nieuw begin",
          "microcopy": "Voor wat er voor je ligt."
        },
        "en": {
          "subject": "{{sender_name}} wishes you a wonderful new start.",
          "preheader": "A new chapter deserves a thoughtful gesture.",
          "headline": "Here’s to what comes next.",
          "body": "A new beginning is special. {{sender_name}} thought of you and has a surprise waiting.",
          "cta": "Discover your surprise",
          "eyebrow": "A fresh start",
          "microcopy": "For everything ahead."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Een gebaar voor je nieuwe start wacht nog",
          "preheader": "{{sender_name}} heeft nog iets voor je klaarstaan.",
          "headline": "Nog iets voor je nieuwe hoofdstuk",
          "body": "Het gebaar van {{sender_name}} voor je nieuwe begin staat nog klaar.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Een nieuw begin",
          "microcopy": "Voor wat er voor je ligt."
        },
        "en": {
          "subject": "A new-beginnings gesture is still waiting",
          "preheader": "{{sender_name}} still has something waiting for you.",
          "headline": "Something for your next chapter",
          "body": "The new-beginnings gesture from {{sender_name}} is still waiting.",
          "cta": "See your surprise",
          "eyebrow": "A fresh start",
          "microcopy": "For everything ahead."
        }
      },
      "tone": "joyful",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een nieuw begin",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A fresh start",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een nieuw begin",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A fresh start",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "just_because": {
      "id": "just_because",
      "label_nl": "Zomaar",
      "aliases": [
        "zomaar",
        "just_because",
        "zomaar blij maken",
        "just because"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} denkt aan je. Zomaar.",
          "preheader": "Zonder speciale aanleiding. Wel speciaal voor jou.",
          "headline": "Zomaar, omdat {{sender_name}} aan je denkt.",
          "body": "Geen speciale gelegenheid. {{sender_name}} heeft gewoon iets voor je klaargezet.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Gewoon, voor jou",
          "microcopy": "Een verrassing zonder speciale aanleiding."
        },
        "en": {
          "subject": "{{sender_name}} is thinking of you. Just because.",
          "preheader": "No special occasion. Still something special.",
          "headline": "Just because {{sender_name}} thought of you.",
          "body": "No special occasion needed. {{sender_name}} has simply left something for you.",
          "cta": "Discover your surprise",
          "eyebrow": "Just for you",
          "microcopy": "A surprise without a special occasion."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Er wacht nog iets van {{sender_name}} op je.",
          "preheader": "Zomaar, voor jou. Nog steeds een verrassing.",
          "headline": "Het staat nog voor je klaar.",
          "body": "{{sender_name}} heeft iets voor je klaargezet. Je kunt het nog steeds openen.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Gewoon, voor jou",
          "microcopy": "Een verrassing zonder speciale aanleiding."
        },
        "en": {
          "subject": "There is still something from {{sender_name}} for you.",
          "preheader": "Just because. Still a surprise.",
          "headline": "Still waiting for you.",
          "body": "{{sender_name}} left something for you. You can still open it.",
          "cta": "See the gesture",
          "eyebrow": "Just for you",
          "microcopy": "A surprise without a special occasion."
        }
      },
      "tone": "tender",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Gewoon, voor jou",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "Just for you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Gewoon, voor jou",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "Just for you",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "get_well": {
      "id": "get_well",
      "label_nl": "Beterschap",
      "aliases": [
        "beterschap",
        "get_well",
        "get well"
      ],
      "banner": "assets/banners/gift-quiet.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} wenst je beterschap.",
          "preheader": "Een warm gebaar, op het moment dat het jou uitkomt.",
          "headline": "Een warm gebaar van {{sender_name}}.",
          "body": "{{sender_name}} denkt aan je en heeft iets persoonlijks voor je klaargezet. Open het wanneer je daar zin in hebt.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Met aandacht",
          "microcopy": "Neem alle tijd die je nodig hebt."
        },
        "en": {
          "subject": "{{sender_name}} wishes you a speedy recovery.",
          "preheader": "A thoughtful gesture to open whenever you feel like it.",
          "headline": "A thoughtful gesture from {{sender_name}}.",
          "body": "{{sender_name}} is thinking of you and has something personal waiting. Open it whenever you feel like it.",
          "cta": "See the gesture",
          "eyebrow": "With care",
          "microcopy": "Take all the time you need."
        }
      },
      "reminder": {
        "nl": {
          "subject": "{{sender_name}} heeft nog iets liefs voor je.",
          "preheader": "Een rustig gebaar om te openen wanneer je wilt.",
          "headline": "Een gebaar zonder haast.",
          "body": "Het persoonlijke gebaar van {{sender_name}} staat nog voor je klaar. Open het wanneer het voor jou goed voelt.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Met aandacht",
          "microcopy": "Neem alle tijd die je nodig hebt."
        },
        "en": {
          "subject": "{{sender_name}} still has something kind for you.",
          "preheader": "A calm gesture to open whenever you want.",
          "headline": "A gesture with no rush.",
          "body": "The thoughtful gesture from {{sender_name}} is still waiting. Open it when the moment feels right.",
          "cta": "See the gesture",
          "eyebrow": "With care",
          "microcopy": "Take all the time you need."
        }
      },
      "tone": "calm",
      "final_reminder": {
        "nl": {
          "subject": "Een warm gebaar van {{sender_name}} wacht nog.",
          "preheader": "Op jouw moment, zonder haast.",
          "headline": "Nog steeds voor jou.",
          "body": "Het gebaar van {{sender_name}} staat nog klaar. Neem rustig de tijd.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Met aandacht",
          "microcopy": "Geen haast."
        },
        "en": {
          "subject": "A caring gesture from {{sender_name}} is still waiting.",
          "preheader": "On your own time, with no rush.",
          "headline": "Still here for you.",
          "body": "The gesture from {{sender_name}} is still waiting. Take your time.",
          "cta": "See the gesture",
          "eyebrow": "With care",
          "microcopy": "No rush."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Met aandacht",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "With care",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "celebration": {
      "id": "celebration",
      "label_nl": "Iets te vieren",
      "aliases": [
        "iets te vieren",
        "gefeliciteerd",
        "congratulations",
        "celebration"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets met je te vieren!",
          "preheader": "Er staat een feestelijke verrassing voor je klaar.",
          "headline": "Er is iets te vieren.",
          "body": "{{sender_name}} wilde dit moment niet zomaar voorbij laten gaan. Er staat een verrassing voor je klaar.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Tijd om te vieren",
          "microcopy": "Voor een mooi moment."
        },
        "en": {
          "subject": "{{sender_name}} has something to celebrate with you!",
          "preheader": "A festive surprise is waiting.",
          "headline": "Something worth celebrating.",
          "body": "{{sender_name}} wanted to mark this moment. A surprise is waiting for you.",
          "cta": "Unwrap your Gift",
          "eyebrow": "Time to celebrate",
          "microcopy": "For a lovely moment."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Er staat nog iets feestelijks voor je klaar",
          "preheader": "De verrassing van {{sender_name}} wacht nog op je.",
          "headline": "Nog iets te vieren",
          "body": "{{sender_name}} heeft iets feestelijks voor je klaargezet. Het staat nog voor je klaar.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Tijd om te vieren",
          "microcopy": "Voor een mooi moment."
        },
        "en": {
          "subject": "There is still something to celebrate",
          "preheader": "The surprise from {{sender_name}} is still waiting.",
          "headline": "One more celebration",
          "body": "{{sender_name}} has something festive waiting. It is still here for you.",
          "cta": "Unwrap your Gift",
          "eyebrow": "Time to celebrate",
          "microcopy": "For a lovely moment."
        }
      },
      "tone": "joyful",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Tijd om te vieren",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "Time to celebrate",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Tijd om te vieren",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "Time to celebrate",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "success": {
      "id": "success",
      "label_nl": "Een succes belonen",
      "aliases": [
        "een succes belonen",
        "succes",
        "success"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} viert jouw succes.",
          "preheader": "Een persoonlijk gebaar om dit moment te vieren.",
          "headline": "Dat mag gevierd worden.",
          "body": "Goed gedaan! {{sender_name}} heeft aan je gedacht en iets voor je klaargezet om dit moment te vieren.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Goed gedaan",
          "microcopy": "Een moment om trots op te zijn."
        },
        "en": {
          "subject": "{{sender_name}} is celebrating your success.",
          "preheader": "A personal gesture to mark the moment.",
          "headline": "That deserves celebrating.",
          "body": "Well done! {{sender_name}} thought of you and has something waiting to mark the moment.",
          "cta": "Discover your surprise",
          "eyebrow": "Well done",
          "microcopy": "A moment to be proud of."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je succesverrassing staat nog klaar",
          "preheader": "{{sender_name}} heeft je nog iets persoonlijks gestuurd.",
          "headline": "Nog iets om te vieren",
          "body": "Het gebaar van {{sender_name}} om je succes te vieren staat nog klaar.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Goed gedaan",
          "microcopy": "Een moment om trots op te zijn."
        },
        "en": {
          "subject": "Your success surprise is still waiting",
          "preheader": "{{sender_name}} still has something personal for you.",
          "headline": "Still something to celebrate",
          "body": "The gesture from {{sender_name}} to celebrate your success is still waiting.",
          "cta": "See your surprise",
          "eyebrow": "Well done",
          "microcopy": "A moment to be proud of."
        }
      },
      "tone": "joyful",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Goed gedaan",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "Well done",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Goed gedaan",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "Well done",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "love": {
      "id": "love",
      "label_nl": "Liefde laten voelen",
      "aliases": [
        "liefde laten voelen",
        "liefde",
        "liefde & samen",
        "love"
      ],
      "banner": "assets/banners/gift-hero.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets liefs voor je.",
          "preheader": "Een persoonlijk gebaar dat je zelf mag ontdekken.",
          "headline": "Een lief gebaar van {{sender_name}}.",
          "body": "Soms zegt een klein gebaar veel. {{sender_name}} heeft iets persoonlijks voor je klaarstaan.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Met liefde",
          "microcopy": "Speciaal voor jou."
        },
        "en": {
          "subject": "{{sender_name}} has something lovely for you.",
          "preheader": "A personal gesture waiting to be discovered.",
          "headline": "A loving gesture from {{sender_name}}.",
          "body": "Sometimes a small gesture says a lot. {{sender_name}} has something personal waiting for you.",
          "cta": "Discover your surprise",
          "eyebrow": "With love",
          "microcopy": "Just for you."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Een lief gebaar van {{sender_name}} wacht nog",
          "preheader": "{{sender_name}} heeft iets persoonlijks voor je klaarstaan.",
          "headline": "Een gebaar om te openen",
          "body": "Het gebaar van {{sender_name}} wacht nog op je.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Met liefde",
          "microcopy": "Speciaal voor jou."
        },
        "en": {
          "subject": "A thoughtful gesture from {{sender_name}} is still waiting",
          "preheader": "{{sender_name}} has something personal for you.",
          "headline": "A little gesture to open",
          "body": "The gesture from {{sender_name}} is still waiting for you.",
          "cta": "See the gesture",
          "eyebrow": "With love",
          "microcopy": "Just for you."
        }
      },
      "tone": "romantic",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Met liefde",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "With love",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Met liefde",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "With love",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "support": {
      "id": "support",
      "label_nl": "Er voor iemand zijn",
      "aliases": [
        "er voor iemand zijn",
        "steuntje in de rug",
        "sterkte",
        "support"
      ],
      "banner": "assets/banners/gift-quiet.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} denkt aan je.",
          "preheader": "Een warm gebaar, zonder haast.",
          "headline": "Een gebaar van {{sender_name}}, voor jou.",
          "body": "{{sender_name}} wil je laten weten dat er aan je gedacht wordt. Open het cadeau wanneer jij wilt.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een warm gebaar",
          "microcopy": "Helemaal op jouw moment."
        },
        "en": {
          "subject": "{{sender_name}} is thinking of you.",
          "preheader": "A caring gesture, with no rush.",
          "headline": "A thoughtful gesture from {{sender_name}}.",
          "body": "{{sender_name}} wants you to know you are in their thoughts. Open your Gift whenever you wish.",
          "cta": "See the gesture",
          "eyebrow": "A caring gesture",
          "microcopy": "Whenever you feel ready."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Het gebaar van {{sender_name}} staat nog klaar.",
          "preheader": "Geen haast. Iemand denkt aan je.",
          "headline": "Er wordt aan je gedacht.",
          "body": "{{sender_name}} heeft iets voor je klaarstaan. Er is geen haast; open het wanneer je wilt.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een warm gebaar",
          "microcopy": "Helemaal op jouw moment."
        },
        "en": {
          "subject": "The gesture from {{sender_name}} is still waiting.",
          "preheader": "No rush. Someone is thinking of you.",
          "headline": "You are in someone’s thoughts.",
          "body": "{{sender_name}} has something waiting for you. There is no rush to open it.",
          "cta": "See the gesture",
          "eyebrow": "A caring gesture",
          "microcopy": "Whenever you feel ready."
        }
      },
      "tone": "calm",
      "final_reminder": {
        "nl": {
          "subject": "Een warm gebaar van {{sender_name}} wacht nog.",
          "preheader": "Op jouw moment, zonder haast.",
          "headline": "Nog steeds voor jou.",
          "body": "Het gebaar van {{sender_name}} staat nog klaar. Neem rustig de tijd.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Een warm gebaar",
          "microcopy": "Geen haast."
        },
        "en": {
          "subject": "A caring gesture from {{sender_name}} is still waiting.",
          "preheader": "On your own time, with no rush.",
          "headline": "Still here for you.",
          "body": "The gesture from {{sender_name}} is still waiting. Take your time.",
          "cta": "See the gesture",
          "eyebrow": "A caring gesture",
          "microcopy": "No rush."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een warm gebaar",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A caring gesture",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "encouragement": {
      "id": "encouragement",
      "label_nl": "Een boost geven",
      "aliases": [
        "een boost geven",
        "aanmoediging",
        "encouragement"
      ],
      "banner": "assets/banners/gift-quiet.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} moedigt je aan.",
          "preheader": "Een beetje extra steun, speciaal voor jou.",
          "headline": "Een zetje in de rug van {{sender_name}}.",
          "body": "{{sender_name}} staat achter je en heeft iets voor je klaargezet.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Je kunt dit",
          "microcopy": "Een beetje extra aanmoediging."
        },
        "en": {
          "subject": "{{sender_name}} is cheering you on.",
          "preheader": "A little encouragement just for you.",
          "headline": "A little encouragement from {{sender_name}}.",
          "body": "{{sender_name}} is cheering you on and has something waiting for you.",
          "cta": "See the gesture",
          "eyebrow": "You’ve got this",
          "microcopy": "A little extra encouragement."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je aanmoediging van {{sender_name}} staat nog klaar",
          "preheader": "Een persoonlijk gebaar wacht nog op je.",
          "headline": "Een extra zetje",
          "body": "{{sender_name}} heeft iets voor je klaargezet om je aan te moedigen.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Je kunt dit",
          "microcopy": "Een beetje extra aanmoediging."
        },
        "en": {
          "subject": "A little encouragement is still waiting",
          "preheader": "A thoughtful gesture is still waiting.",
          "headline": "A little boost",
          "body": "{{sender_name}} has something waiting to cheer you on.",
          "cta": "See the gesture",
          "eyebrow": "You’ve got this",
          "microcopy": "A little extra encouragement."
        }
      },
      "tone": "calm",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Je kunt dit",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "You’ve got this",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Je kunt dit",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "You’ve got this",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "good_luck": {
      "id": "good_luck",
      "label_nl": "Geluk meegeven",
      "aliases": [
        "geluk meegeven",
        "succes wensen",
        "good luck"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} wenst je veel succes.",
          "preheader": "Een persoonlijk gebaar voor wat er komen gaat.",
          "headline": "Een steuntje voor wat komt.",
          "body": "{{sender_name}} wenst je het beste en heeft iets voor je klaargezet.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Veel succes",
          "microcopy": "Voor alles wat komen gaat."
        },
        "en": {
          "subject": "{{sender_name}} wishes you good luck.",
          "preheader": "A thoughtful gesture for what lies ahead.",
          "headline": "A little something for what is ahead.",
          "body": "{{sender_name}} is wishing you the best and has something waiting for you.",
          "cta": "Discover your surprise",
          "eyebrow": "Good luck",
          "microcopy": "For everything ahead."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Een geluksgebaar van {{sender_name}} staat nog klaar",
          "preheader": "{{sender_name}} heeft je nog iets persoonlijks gestuurd.",
          "headline": "Nog iets voor je",
          "body": "Het geluksgebaar van {{sender_name}} staat nog voor je klaar.",
          "cta": "Bekijk het gebaar",
          "eyebrow": "Veel succes",
          "microcopy": "Voor alles wat komen gaat."
        },
        "en": {
          "subject": "A good-luck gesture from {{sender_name}} is still waiting",
          "preheader": "{{sender_name}} has something personal waiting.",
          "headline": "Something for you",
          "body": "The good-luck gesture from {{sender_name}} is still here for you.",
          "cta": "See the gesture",
          "eyebrow": "Good luck",
          "microcopy": "For everything ahead."
        }
      },
      "tone": "tender",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Veel succes",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "Good luck",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Veel succes",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "Good luck",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "together": {
      "id": "together",
      "label_nl": "Samen genieten",
      "aliases": [
        "samen genieten",
        "together",
        "quality time"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets bijzonders in gedachten.",
          "preheader": "Sommige momenten zijn mooier samen.",
          "headline": "Er staat iets bijzonders klaar.",
          "body": "{{sender_name}} heeft een persoonlijke verrassing voor je klaargezet. Wat het is, ontdek je bij het openen.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Voor jullie moment",
          "microcopy": "Een verrassing om te ontdekken."
        },
        "en": {
          "subject": "{{sender_name}} has something special in mind.",
          "preheader": "Some moments are even better together.",
          "headline": "Something special is waiting.",
          "body": "{{sender_name}} has a personal surprise waiting. You will discover it when you open your Gift.",
          "cta": "Discover your surprise",
          "eyebrow": "For a shared moment",
          "microcopy": "A surprise to discover."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je verrassing van {{sender_name}} staat nog klaar",
          "preheader": "De verrassing van {{sender_name}} wacht op je.",
          "headline": "Nog iets om naar uit te kijken",
          "body": "{{sender_name}} heeft iets persoonlijks voor je klaargezet.",
          "cta": "Ontdek je verrassing",
          "eyebrow": "Voor jullie moment",
          "microcopy": "Een verrassing om te ontdekken."
        },
        "en": {
          "subject": "Your surprise from {{sender_name}} is still waiting",
          "preheader": "A surprise from {{sender_name}} awaits.",
          "headline": "Something to look forward to",
          "body": "{{sender_name}} has something personal waiting for you.",
          "cta": "See your surprise",
          "eyebrow": "For a shared moment",
          "microcopy": "A surprise to discover."
        }
      },
      "tone": "warm",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jullie moment",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "For a shared moment",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jullie moment",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "For a shared moment",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "other": {
      "id": "other",
      "label_nl": "Andere gelegenheid",
      "aliases": [
        "andere gelegenheid",
        "other occasion",
        "afscheid",
        "farewell"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft iets voor je.",
          "preheader": "Iemand heeft speciaal aan je gedacht.",
          "headline": "Er staat iets voor je klaar.",
          "body": "{{sender_name}} heeft aan je gedacht en een verrassing voor je klaargezet. Wat het is, ontdek je bij het openen.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jou",
          "microcopy": "Een persoonlijk gebaar."
        },
        "en": {
          "subject": "{{sender_name}} has something for you.",
          "preheader": "Someone thought of you.",
          "headline": "There is something waiting for you.",
          "body": "{{sender_name}} thought of you and left a surprise. Discover it when you open your Gift.",
          "cta": "Open your Gift",
          "eyebrow": "For you",
          "microcopy": "A personal gesture."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je hebt nog iets van {{sender_name}} om te openen",
          "preheader": "Er staat nog iets van {{sender_name}} voor je klaar.",
          "headline": "Er staat nog iets klaar",
          "body": "Het persoonlijke gebaar van {{sender_name}} wacht nog op je.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jou",
          "microcopy": "Een persoonlijk gebaar."
        },
        "en": {
          "subject": "You still have something from {{sender_name}} to open",
          "preheader": "Something from {{sender_name}} is still waiting.",
          "headline": "Something is still waiting",
          "body": "The thoughtful gesture from {{sender_name}} is still here.",
          "cta": "Open your Gift",
          "eyebrow": "For you",
          "microcopy": "A personal gesture."
        }
      },
      "tone": "neutral",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jou",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "For you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor jou",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "For you",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "holidays": {
      "id": "holidays",
      "label_nl": "Feestdagen",
      "aliases": [
        "feestdagen",
        "holidays",
        "holiday season"
      ],
      "banner": "assets/banners/gift-festive.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft een feestelijke verrassing voor je.",
          "preheader": "Een warm gebaar tijdens de feestdagen.",
          "headline": "Iets feestelijks voor jou.",
          "body": "Tijdens de feestdagen heeft {{sender_name}} aan je gedacht. Er staat een verrassing voor je klaar.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Voor de feestdagen",
          "microcopy": "Met aandacht gegeven."
        },
        "en": {
          "subject": "{{sender_name}} has a festive surprise for you.",
          "preheader": "A warm gesture for the holiday season.",
          "headline": "A festive surprise for you.",
          "body": "{{sender_name}} thought of you over the holidays. A surprise is waiting for you.",
          "cta": "Unwrap your Gift",
          "eyebrow": "For the holidays",
          "microcopy": "Thoughtfully given."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je feestelijke verrassing staat nog klaar",
          "preheader": "Een verrassing van {{sender_name}} wacht nog op je.",
          "headline": "Een gebaar om te openen",
          "body": "Het feestelijke gebaar van {{sender_name}} staat nog klaar.",
          "cta": "Pak je cadeau uit",
          "eyebrow": "Voor de feestdagen",
          "microcopy": "Met aandacht gegeven."
        },
        "en": {
          "subject": "Your holiday surprise is still waiting",
          "preheader": "A surprise from {{sender_name}} is still waiting.",
          "headline": "A gesture to open",
          "body": "The holiday gesture from {{sender_name}} is still waiting.",
          "cta": "Unwrap your Gift",
          "eyebrow": "For the holidays",
          "microcopy": "Thoughtfully given."
        }
      },
      "tone": "festive",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor de feestdagen",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "For the holidays",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Voor de feestdagen",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "For the holidays",
          "microcopy": "Same Gift, new link."
        }
      }
    },
    "unknown": {
      "id": "unknown",
      "label_nl": "Geen keuze / onbekend",
      "aliases": [
        "unknown",
        "unspecified",
        "not selected",
        "geen",
        "algemeen",
        "no occasion",
        "none"
      ],
      "banner": "assets/banners/gift-envelope.jpg",
      "first": {
        "nl": {
          "subject": "{{sender_name}} heeft een cadeau voor je.",
          "preheader": "Je hebt een persoonlijke verrassing ontvangen.",
          "headline": "Er staat een cadeau voor je klaar.",
          "body": "{{sender_name}} heeft je een cadeau gestuurd via LocalGifts. Wat het is, ontdek je wanneer je het opent.",
          "cta": "Open je cadeau",
          "eyebrow": "Een cadeau voor jou",
          "microcopy": "Met aandacht gegeven."
        },
        "en": {
          "subject": "{{sender_name}} has sent you a Gift.",
          "preheader": "A personal surprise is waiting.",
          "headline": "A Gift is waiting for you.",
          "body": "{{sender_name}} sent you a Gift through LocalGifts. Discover it when you open it.",
          "cta": "Open your Gift",
          "eyebrow": "A Gift for you",
          "microcopy": "Given with care."
        }
      },
      "reminder": {
        "nl": {
          "subject": "Je hebt nog een cadeau van {{sender_name}} om te openen",
          "preheader": "Je hebt nog iets van {{sender_name}} om te openen.",
          "headline": "Het staat nog klaar",
          "body": "{{sender_name}} heeft je iets gestuurd. Je kunt het nog steeds openen.",
          "cta": "Open je cadeau",
          "eyebrow": "Een cadeau voor jou",
          "microcopy": "Met aandacht gegeven."
        },
        "en": {
          "subject": "You still have a Gift from {{sender_name}} to open",
          "preheader": "You still have something from {{sender_name}} to open.",
          "headline": "It is still waiting",
          "body": "{{sender_name}} sent you something. You can still open it.",
          "cta": "Open your Gift",
          "eyebrow": "A Gift for you",
          "microcopy": "Given with care."
        }
      },
      "tone": "neutral",
      "final_reminder": {
        "nl": {
          "subject": "Een gebaar van {{sender_name}} staat nog voor je klaar.",
          "preheader": "Je kunt je cadeau nog steeds openen.",
          "headline": "Er staat nog iets voor je klaar.",
          "body": "Het cadeau van {{sender_name}} is nog niet geopend. Je kunt het bekijken wanneer je wilt.",
          "cta": "Open je cadeau",
          "eyebrow": "Een cadeau voor jou",
          "microcopy": "Geen haast. Helemaal op jouw moment."
        },
        "en": {
          "subject": "A gesture from {{sender_name}} is still waiting.",
          "preheader": "You can still open your Gift.",
          "headline": "There is still something for you.",
          "body": "The Gift from {{sender_name}} has not been opened yet. You can open it whenever you like.",
          "cta": "Open your Gift",
          "eyebrow": "A Gift for you",
          "microcopy": "No rush. When it suits you."
        }
      },
      "replacement": {
        "nl": {
          "subject": "Hier is je nieuwe toegangslink.",
          "preheader": "Zoals gevraagd: opnieuw toegang tot je cadeau.",
          "headline": "Je kunt je cadeau weer openen.",
          "body": "Zoals gevraagd sturen we je een nieuwe persoonlijke link naar het cadeau van {{sender_name}}.",
          "cta": "Open je cadeau",
          "eyebrow": "Een cadeau voor jou",
          "microcopy": "Dezelfde Gift, een nieuwe link."
        },
        "en": {
          "subject": "Here is your new access link.",
          "preheader": "As requested: access to your Gift again.",
          "headline": "You can open your Gift again.",
          "body": "As requested, here is a new personal link to the Gift from {{sender_name}}.",
          "cta": "Open your Gift",
          "eyebrow": "A Gift for you",
          "microcopy": "Same Gift, new link."
        }
      }
    }
  },
  "phase_by_event": {
    "G01": "first",
    "G02": "reminder",
    "G03": "final_reminder",
    "G04": "first",
    "G07": "replacement"
  },
  "tone_policy": "NL/EN dynamic subject, preheader, heading, CTA, microcopy and banner selected from saved Give occasion. No reveals before opening, no hidden-message text, no fake urgency.",
  "variants": "Six functional families retained; one Gift family with emotional occasion subtones. No new email triggers.",
  "visual_variant_count": {
    "gift_occasion_subvariants": 4,
    "other_family_variants": 10,
    "total_asset_entries": 14
  },
  "operational_notes": {
    "sender_private": "If sender name hidden/missing, use generic unknown fallback and no name substitution; no gender inference.",
    "no_new_email_triggers": "This is a copy selection layer for existing G01/G02/G03/G04/G07, not new emails.",
    "send_modes": "Self-share: no platform recipient email. Direct: after paid. Scheduled: at saved date/time and paid.",
    "suppress_reminders": "Stop on open, refund, revoked access, opt-out/unsupported delivery, or when no longer eligible. Sensitive get_well/support: default omit last reminder.",
    "link_resend": "G07 is only on explicit request; same gift, new secure access link."
  }
};
