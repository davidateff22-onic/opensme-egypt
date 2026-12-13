/**
 * Tiny declarative validator. Each rule returns an error *key* (translated by
 * the UI) or null. Keeping errors as keys keeps the domain layer language-free.
 *
 *   const errors = validate(data, {
 *     name: [required(), maxLength(120)],
 *     quantity: [required(), number({ min: 0.001 })],
 *   });
 *   // => { quantity: 'validation.min' } or {}
 */

export function validate(data, schema) {
  const errors = {};
  for (const [field, rules] of Object.entries(schema)) {
    for (const rule of rules) {
      const err = rule(data?.[field], data);
      if (err) {
        errors[field] = err;
        break;
      }
    }
  }
  return errors;
}

export const isEmpty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

export const required = () => (v) => (isEmpty(v) ? 'validation.required' : null);

export const maxLength = (n) => (v) =>
  !isEmpty(v) && String(v).length > n ? 'validation.tooLong' : null;

export const number = ({ min = -Infinity, max = Infinity, integer = false } = {}) => (v) => {
  if (isEmpty(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return 'validation.number';
  if (integer && !Number.isInteger(n)) return 'validation.integer';
  if (n < min) return 'validation.min';
  if (n > max) return 'validation.max';
  return null;
};

export const oneOf = (values) => (v) => (isEmpty(v) || values.includes(v) ? null : 'validation.invalid');

export const email = () => (v) =>
  isEmpty(v) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? null : 'validation.email';

/** Egyptian tax registration numbers are 9 digits (often written 3-3-3). */
export const egyptTaxId = () => (v) => {
  if (isEmpty(v)) return null;
  const digits = String(v).replace(/[-\s]/g, '');
  return /^\d{9}$/.test(digits) ? null : 'validation.taxId';
};

export const isoDate = () => (v) =>
  isEmpty(v) || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) ? null : 'validation.date';

export class ValidationError extends Error {
  constructor(errors, message = 'Validation failed') {
    super(message);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

/** Throw a ValidationError if any field fails. */
export function assertValid(data, schema) {
  const errors = validate(data, schema);
  if (Object.keys(errors).length) throw new ValidationError(errors);
}
