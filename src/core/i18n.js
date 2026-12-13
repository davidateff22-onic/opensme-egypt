import en from '../locales/en.js';
import ar from '../locales/ar.js';
import { formatMoney, formatNumber, localeFor } from './money.js';

export const LOCALES = { en, ar };
export const LANGUAGES = [
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'en', label: 'English', dir: 'ltr' },
];

/**
 * Create a translator bound to a language and digit style.
 * Missing keys fall back to English, then to the key itself (visible in dev).
 */
export function createI18n(lang = 'ar', digits = 'latn') {
  const dict = LOCALES[lang] ?? en;
  const locale = localeFor(lang, digits);
  const t = (key, params = {}) => {
    const template = dict[key] ?? en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
  };
  return {
    lang,
    digits,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    t,
    money: (piasters, opts = {}) => formatMoney(piasters, { lang, digits, ...opts }),
    num: (value, maxFractionDigits = 3) => formatNumber(value, { lang, digits, maxFractionDigits }),
    date: (iso) => {
      if (!iso) return '';
      const [y, m, d] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(
        new Date(y, m - 1, d),
      );
    },
    month: (ym) => {
      const [y, m] = ym.split('-').map(Number);
      return new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(y, m - 1, 1));
    },
    monthLong: (ym) => {
      const [y, m] = ym.split('-').map(Number);
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
    },
  };
}

/** Keys present in one locale but missing in another (used by tests). */
export function missingKeys(base = en, other = ar) {
  return Object.keys(base).filter((k) => !(k in other));
}
