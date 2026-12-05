// Spellings for the Spanish voice and transcripts expected from the Spanish recognizer.
const terms = [
  { original: /\bcold brew\b/gi, spoken: 'cóld brú', heard: /\b(?:cold|col|kold) (?:brew|bru|breu)\b/g },
  { original: /\bcaramel macchiato\b/gi, spoken: 'cáramel maquiáto', heard: /\b(?:caramel|caramelo) (?:macchiato|machiato|maquiato|macchiatto)\b/g },
  { original: /\bmacchiato(s)?\b/gi, spoken: 'maquiáto', heard: /\b(?:macchiato|machiato|maquiato|macchiatto)(s)?\b/g },
  { original: /\bbrownie(s)?\b/gi, spoken: 'bráuni', heard: /\b(?:brownie|brauni|browni|broni)(s)?\b/g },
  { original: /\bcheesecake(s)?\b/gi, spoken: 'chísqueik', heard: /\b(?:cheesecake|chis[ -]?queik|chis[ -]?keik|ches[ -]?keik)(s)?\b/g },
  { original: /\blatte(s)?\b/gi, spoken: 'láte', heard: /\b(?:latte|late)(s)?\b/g },
  { original: /\bcroissant(s)?\b/gi, spoken: 'cruasán', spokenPlural: 'cruasanes', heard: /\b(?:croissant|cruasan|croasan)(s|es)?\b/g },
  { original: /\bfocaccia(s)?\b/gi, spoken: 'focácha', heard: /\b(?:focaccia|focacia|focacha|fokacha)(s)?\b/g },
  { original: /\bcaprese(s)?\b/gi, spoken: 'caprése', heard: /\bcaprese(s)?\b/g },
  { original: /\bespresso(s)?\b/gi, spoken: 'espreso', heard: /\b(?:espresso|espreso)(s)?\b/g },
  { original: /\bshot(s)?\b/gi, spoken: 'chot', heard: /\b(?:shot|chot)(s)?\b/g },
];

// Normalization for comparisons only. It never changes catalog names.
export const normalize = (value = '') => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

export function normalizeSpokenTerms(value) {
  return terms.reduce((text, { heard, spoken }) =>
    text.replace(heard, (_, plural) => normalize(spoken) + (typeof plural === 'string' ? plural : '')), normalize(value));
}

export function speakableKioskText(value) {
  return terms.reduce((text, { original, spoken, spokenPlural }) =>
    text.replace(original, (_, plural) =>
      plural === 's' ? (spokenPlural || spoken + 's') : spoken), value);
}
