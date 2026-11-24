/**
 * RV-01 / RV-02 (ONE MASTER 13 Nov 2026 R1): an explicit occasion chosen earlier in the SAME Give journey preselects the matching V10
 * Reveal occasion; nothing is inferred from the business, the Gift or its category. A skipped / broad / unknown choice maps to nothing,
 * so Reveal keeps its Universal default (and Give matching keeps its own null).
 *
 * Only exact, one-to-one concepts are mapped. A broad moment (Feestdagen, Iets te vieren, Liefde & samen, ...) is not a specific
 * occasion, so it is not mapped; its refinement chip (Kerst, Geslaagd, ...) is.
 */
const MAP = {
  // Give Step 1 moments that ARE one occasion
  birthday: 'occasion.verjaardag',
  thank_you: 'occasion.bedankt',
  thanks: 'occasion.bedankt',
  just_because: 'occasion.zomaar',
  // Give occasion / refinement keys
  christmas: 'occasion.kerstmis',
  sinterklaas: 'occasion.sinterklaas',
  new_year: 'occasion.nieuwjaar',
  easter: 'occasion.pasen',
  valentines: 'occasion.valentijnsdag',
  mothers_day: 'occasion.moederdag',
  fathers_day: 'occasion.vaderdag',
  graduated: 'occasion.geslaagd',
  birth: 'occasion.geboorte',
  new_job: 'occasion.nieuwe_baan',
  wedding_day: 'occasion.huwelijksjubileum',
  thinking_of_you: 'occasion.ik_denk_aan_je',
  get_well: 'occasion.beterschap',
  strength: 'occasion.sterkte',
  moving: 'occasion.nieuwe_woning',
  retirement: 'occasion.pensioen',
  new_start: 'occasion.nieuwe_start',
};

/** @returns the V10 reveal key for a Give key, or null. Give's `occasionKey` (more specific) wins over its `momentKey`. */
export function revealKeyFromGive({ occasionKey, subOccasionKey, momentKey } = {}) {
  return MAP[subOccasionKey] ?? MAP[occasionKey] ?? MAP[momentKey] ?? null;
}
