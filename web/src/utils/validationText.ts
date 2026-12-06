/**
 * Shows a validation message in the reader's language.
 *
 * The validators (`memoryValidation.ts`, `personValidation.ts`) return the
 * English sentence the API would also produce — a deliberate choice, so a
 * person who bypasses the form sees the same words — and they are tested
 * against those exact sentences. Rather than change what they return, this
 * maps each known sentence to its translation at the moment it is shown.
 * English is passed through untouched; a sentence nobody mapped is shown in
 * English, never as a key.
 */
type Translate = (key: string, named?: Record<string, unknown>) => string;

const EXACT: Record<string, string> = {
  'A full name is required.': 'validation.fullName',
  'A full name may be at most 120 characters.': 'validation.fullNameLong',
  'The death date must not be before the birth date.': 'validation.deathBefore',
  'Use a date in the form YYYY-MM-DD.': 'validation.dateForm',
  'That date does not exist.': 'validation.dateReal',
  'A title is required.': 'validation.title',
  'A body is required.': 'validation.body',
};

const EXACT_LOWER: Record<string, string> = Object.fromEntries(
  Object.entries(EXACT).map(([english, key]) => [english.toLowerCase(), key]),
);

export function localiseValidation(
  message: string | null | undefined,
  t: Translate,
  locale: string,
): string | null {
  if (message === null || message === undefined) return null;
  if (locale === 'en') return message;

  const exact = EXACT[message];
  if (exact !== undefined) return t(exact);

  const dated = /^(Birth|Death) date: (.*)$/.exec(message);
  if (dated !== null) {
    /* The validator lower-cases the inner sentence to follow the prefix. */
    const inner = dated[2] ?? '';
    const innerKey = EXACT_LOWER[inner.toLowerCase()];
    const key = dated[1] === 'Birth' ? 'validation.birth' : 'validation.death';
    return t(key, { msg: innerKey === undefined ? inner : t(innerKey) });
  }

  const type = /^A photograph must be one of (.*); this one is (.*)\.$/.exec(message);
  if (type !== null) {
    return t('validation.photoType', { labels: type[1], got: type[2] });
  }

  const size = /^A photograph may be at most (\d+) MB; this one is (.*)\.$/.exec(message);
  if (size !== null) {
    return t('validation.photoSize', { max: size[1], got: size[2] });
  }

  return message;
}
