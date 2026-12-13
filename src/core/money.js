/**
 * Money helpers.
 *
 * All monetary amounts are stored as INTEGER piasters (1 EGP = 100 piasters)
 * to avoid floating-point drift in totals. Quantities may be decimals
 * (e.g. 2.5 kg), so a line amount is rounded once, at the line level.
 */

export const PIASTERS_PER_POUND = 100;

/** Round half away from zero, tolerant of binary float noise (e.g. 1.005). */
export function roundHalfUp(value) {
  if (!Number.isFinite(value)) throw new TypeError(`Not a finite number: ${value}`);
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  // Nudge by a relative epsilon so 0.5-boundaries survive float representation.
  return sign * Math.round(abs + abs * Number.EPSILON * 8 + Number.EPSILON);
}

/** Convert pounds (number or numeric string) to integer piasters. */
export function toPiasters(pounds) {
  const n = typeof pounds === 'string' ? Number(pounds.replace(/[,\s]/g, '')) : pounds;
  if (!Number.isFinite(n)) throw new TypeError(`Invalid amount: ${pounds}`);
  return roundHalfUp(n * PIASTERS_PER_POUND);
}

/** Convert integer piasters to pounds (number, 2 decimals). */
export function toPounds(piasters) {
  return piasters / PIASTERS_PER_POUND;
}

/** Multiply a piaster amount by a (possibly fractional) quantity, rounded to a piaster. */
export function multiply(piasters, factor) {
  return roundHalfUp(piasters * factor);
}

/** Percentage of a piaster amount, rounded to a piaster. */
export function percentOf(piasters, pct) {
  return roundHalfUp((piasters * pct) / 100);
}

export function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * Format piasters for display.
 * @param {number} piasters
 * @param {{lang?: 'ar'|'en', digits?: 'latn'|'arab', currency?: boolean}} opts
 */
export function formatMoney(piasters, { lang = 'en', digits = 'latn', currency = true } = {}) {
  const locale = localeFor(lang, digits);
  const fmt = new Intl.NumberFormat(locale, {
    style: currency ? 'currency' : 'decimal',
    currency: 'EGP',
    currencyDisplay: lang === 'ar' ? 'symbol' : 'code',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return fmt.format(toPounds(piasters));
}

export function formatNumber(value, { lang = 'en', digits = 'latn', maxFractionDigits = 3 } = {}) {
  return new Intl.NumberFormat(localeFor(lang, digits), {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function localeFor(lang, digits = 'latn') {
  if (lang === 'ar') return digits === 'arab' ? 'ar-EG-u-nu-arab' : 'ar-EG-u-nu-latn';
  return 'en-EG';
}
