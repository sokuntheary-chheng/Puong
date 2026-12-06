import { createI18n } from 'vue-i18n';
import { en } from './en';
import { km } from './km';

/**
 * Two languages: English, and Khmer (ខ្មែរ).
 *
 * The choice is made by the person, once, with the button in the header, and
 * kept in `localStorage` on their own device. Until then it follows the
 * browser's language. Anything not yet translated falls back to English
 * rather than showing a key.
 *
 * `km` is typed as the shape of `en` (`./km.ts`), so adding a string in
 * English without its Khmer line is a compile error, not a gap found later.
 */
export type Locale = 'en' | 'km';

const KEY = 'puong-lang';

function initialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === 'en' || stored === 'km') return stored;
  } catch {
    /* Storage blocked: fall through to the browser's language. */
  }
  return typeof navigator !== 'undefined' &&
    navigator.language.toLowerCase().startsWith('km')
    ? 'km'
    : 'en';
}

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale(),
  fallbackLocale: 'en',
  messages: { en, km },
  datetimeFormats: {
    en: { short: { year: 'numeric', month: 'short', day: 'numeric' } },
    km: { short: { year: 'numeric', month: 'short', day: 'numeric' } },
  },
});

function reflect(locale: Locale): void {
  document.documentElement.lang = locale;
}
reflect(i18n.global.locale.value);

export function setLocale(locale: Locale): void {
  i18n.global.locale.value = locale;
  reflect(locale);
  try {
    window.localStorage.setItem(KEY, locale);
  } catch {
    /* Applied for this visit even if it cannot be remembered. */
  }
}
