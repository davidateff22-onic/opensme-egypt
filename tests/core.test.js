import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { roundHalfUp, toPiasters, toPounds, multiply, percentOf, formatMoney } from '../src/core/money.js';
import { validate, required, number, email, egyptTaxId, isoDate, maxLength, oneOf } from '../src/core/validation.js';
import { createStore, memoryAdapter, migrate, emptyState, nextSeq } from '../src/core/store.js';
import { createI18n, missingKeys } from '../src/core/i18n.js';
import en from '../src/locales/en.js';
import ar from '../src/locales/ar.js';
import { docNumber, addDays, today } from '../src/core/ids.js';

test('roundHalfUp handles float noise and negatives', () => {
  assert.equal(roundHalfUp(100.5), 101);
  assert.equal(roundHalfUp(1.005 * 100), 101); // 100.49999999999999 in binary
  assert.equal(roundHalfUp(-2.5), -3);
  assert.equal(roundHalfUp(2.4999), 2);
  assert.throws(() => roundHalfUp(NaN));
});

test('toPiasters / toPounds', () => {
  assert.equal(toPiasters(12.34), 1234);
  assert.equal(toPiasters('1,234.56'), 123456);
  assert.equal(toPiasters(0.1 + 0.2), 30);
  assert.equal(toPounds(1234), 12.34);
  assert.throws(() => toPiasters('abc'));
});

test('multiply and percentOf round once to the piaster', () => {
  assert.equal(multiply(333, 3), 999);
  assert.equal(multiply(1000, 2.5), 2500);
  assert.equal(multiply(1999, 0.333), 666);
  assert.equal(percentOf(10000, 14), 1400);
  assert.equal(percentOf(999, 14), 140); // 139.86
});

test('formatMoney in English and Arabic', () => {
  assert.match(formatMoney(123456, { lang: 'en' }), /EGP\s?1,234\.56/);
  const arLatn = formatMoney(123456, { lang: 'ar', digits: 'latn' });
  assert.match(arLatn, /1,234\.56/);
  const arArab = formatMoney(123456, { lang: 'ar', digits: 'arab' });
  assert.match(arArab, /[٠-٩]/);
});

test('validators', () => {
  const schema = {
    name: [required(), maxLength(5)],
    qty: [required(), number({ min: 1 })],
    mail: [email()],
    tax: [egyptTaxId()],
    d: [isoDate()],
    kind: [oneOf(['a', 'b'])],
  };
  assert.deepEqual(validate({ name: 'ok', qty: 2 }, schema), {});
  const e = validate({ name: '  ', qty: 0, mail: 'x@', tax: '12345', d: '2026-13-45', kind: 'z' }, schema);
  assert.deepEqual(e, {
    name: 'validation.required',
    qty: 'validation.min',
    mail: 'validation.email',
    tax: 'validation.taxId',
    d: 'validation.date',
    kind: 'validation.invalid',
  });
  assert.equal(validate({ tax: '123-456-789' }, { tax: [egyptTaxId()] }).tax, undefined);
  assert.equal(validate({ q: 'abc' }, { q: [number()] }).q, 'validation.number');
  assert.equal(validate({ q: 1.5 }, { q: [number({ integer: true })] }).q, 'validation.integer');
});

test('store transaction commits, persists and rolls back on error', () => {
  const adapter = memoryAdapter();
  const store = createStore(adapter);
  let notified = 0;
  store.subscribe(() => notified++);
  store.transaction((s) => s.customers.push({ id: 'c1', name: 'A' }));
  assert.equal(store.state.customers.length, 1);
  assert.equal(adapter.load().customers.length, 1);
  assert.throws(() =>
    store.transaction((s) => {
      s.customers.push({ id: 'c2' });
      throw new Error('boom');
    }),
  );
  assert.equal(store.state.customers.length, 1, 'state unchanged after failed transaction');
  assert.equal(notified, 1);
  // reload from adapter
  assert.equal(createStore(adapter).state.customers[0].name, 'A');
});

test('migrate fills missing fields and keeps data', () => {
  const m = migrate({ settings: { companyName: 'X' }, items: [{ id: 'i' }] });
  assert.equal(m.settings.companyName, 'X');
  assert.equal(m.settings.defaultVat, 14);
  assert.deepEqual(m.invoices, []);
  assert.equal(m.items.length, 1);
  assert.deepEqual(migrate(null), emptyState());
});

test('document numbering is sequential per series and year', () => {
  const s = emptyState();
  assert.equal(nextSeq(s, 'inv', '2026'), 1);
  assert.equal(nextSeq(s, 'inv', '2026'), 2);
  assert.equal(nextSeq(s, 'inv', '2027'), 1);
  assert.equal(docNumber('INV', '2026', 7), 'INV-2026-0007');
});

test('date helpers', () => {
  assert.equal(addDays('2026-12-30', 5), '2027-01-04');
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('Arabic and English locales have the same keys', () => {
  assert.deepEqual(missingKeys(en, ar), []);
  assert.deepEqual(missingKeys(ar, en), []);
});

test('every translation key used in the source exists', () => {
  const files = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.js') && !p.includes('locales')) files.push(p);
    }
  };
  walk(new URL('../src', import.meta.url).pathname);
  const used = new Set();
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bt\('([a-zA-Z]+\.[a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/'(validation\.[a-zA-Z]+)'/g)) used.add(m[1]);
  }
  const missing = [...used].filter((k) => !(k in en));
  assert.deepEqual(missing, []);
});

test('i18n interpolation and direction', () => {
  const i = createI18n('ar');
  assert.equal(i.dir, 'rtl');
  assert.equal(createI18n('en').t('invoice.issued', { number: 'INV-1' }), 'Invoice INV-1 issued');
  assert.equal(createI18n('en').t('no.such.key'), 'no.such.key');
});
