/**
 * Application state container with pluggable persistence.
 *
 * - In the browser it persists to localStorage.
 * - In tests it uses an in-memory adapter.
 *
 * Updates go through `transaction(fn)`: fn receives a deep copy of the state
 * and may mutate it or throw. Nothing is committed if fn throws, so
 * multi-step operations (e.g. issue invoice + deduct stock) are atomic.
 */

export const SCHEMA_VERSION = 1;
const STORAGE_KEY = 'opensme-egypt:v1';

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    settings: {
      language: 'ar',
      digits: 'latn',
      companyName: '',
      companyNameAr: '',
      taxId: '',
      commercialRegister: '',
      address: '',
      phone: '',
      email: '',
      invoicePrefix: 'INV',
      productionPrefix: 'PO',
      defaultVat: 14,
      paymentTermsDays: 30,
      deductStockOnIssue: true,
      allowNegativeStock: false,
      invoiceFooter: '',
    },
    customers: [],
    items: [],
    movements: [],
    invoices: [],
    costSheets: [],
    productionOrders: [],
    counters: {},
  };
}

export function memoryAdapter(initial = null) {
  let data = initial;
  return {
    load: () => (data ? JSON.parse(data) : null),
    save: (state) => {
      data = JSON.stringify(state);
    },
  };
}

export function localStorageAdapter(key = STORAGE_KEY) {
  return {
    load() {
      try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    save(state) {
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(state));
      } catch (err) {
        console.warn('Could not persist state', err);
      }
    },
  };
}

/** Bring older or partial saved data up to the current shape. */
export function migrate(saved) {
  const base = emptyState();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    settings: { ...base.settings, ...(saved.settings ?? {}) },
    counters: { ...(saved.counters ?? {}) },
    version: SCHEMA_VERSION,
  };
}

export function createStore(adapter = memoryAdapter()) {
  let state = migrate(adapter.load());
  const listeners = new Set();

  const notify = () => listeners.forEach((fn) => fn(state));

  return {
    get state() {
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    transaction(fn) {
      const draft = structuredClone(state);
      const result = fn(draft);
      state = draft;
      adapter.save(state);
      notify();
      return result;
    },
    replace(next) {
      state = migrate(next);
      adapter.save(state);
      notify();
    },
  };
}

/** Next sequence number for a document series, per year. */
export function nextSeq(draft, series, year) {
  const key = `${series}:${year}`;
  draft.counters[key] = (draft.counters[key] ?? 0) + 1;
  return draft.counters[key];
}
