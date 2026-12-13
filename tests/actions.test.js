import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryAdapter } from '../src/core/store.js';
import * as A from '../src/domain/actions.js';
import { calcInvoice } from '../src/domain/invoices.js';
import { buildSampleState } from '../src/data/sampleData.js';

function setup() {
  const store = createStore(memoryAdapter());
  const customer = A.saveCustomer(store, { name: 'Test Buyer (fictional)' });
  const raw = A.saveItem(store, { sku: 'RM', name: 'Seeds', type: 'raw', unit: 'kg', avgCost: 1000, qty: 100 });
  const fg = A.saveItem(store, { sku: 'FG', name: 'Oil', type: 'finished', unit: 'bottle', avgCost: 5000, salePrice: 9000, qty: 10 });
  const draft = (qty = 4) =>
    A.saveInvoice(store, {
      customerId: customer.id,
      issueDate: '2026-12-01',
      dueDate: '2026-12-31',
      lines: [{ itemId: fg.id, description: 'Oil', qty, unitPrice: 9000, discountPct: 0, taxRate: 14 }],
    });
  return { store, customer, raw, fg, draft };
}

const qtyOf = (store, id) => store.state.items.find((i) => i.id === id).qty;

test('opening quantity creates an "in" movement', () => {
  const { store, raw } = setup();
  assert.equal(qtyOf(store, raw.id), 100);
  assert.equal(store.state.movements.filter((m) => m.itemId === raw.id && m.ref === 'opening').length, 1);
});

test('issuing assigns sequential numbers and deducts stock', () => {
  const { store, fg, draft } = setup();
  const a = A.issueInvoice(store, draft(4).id);
  const b = A.issueInvoice(store, draft(1).id);
  assert.equal(a.number, 'INV-2026-0001');
  assert.equal(b.number, 'INV-2026-0002');
  assert.equal(qtyOf(store, fg.id), 5);
  assert.throws(() => A.issueInvoice(store, a.id), /Validation/);
});

test('failed issue (not enough stock) leaves state untouched, no number consumed', () => {
  const { store, fg, draft } = setup();
  const inv = draft(50);
  const before = JSON.stringify(store.state);
  assert.throws(() => A.issueInvoice(store, inv.id));
  assert.equal(JSON.stringify(store.state), before);
  assert.equal(qtyOf(store, fg.id), 10);
  assert.equal(A.issueInvoice(store, draft(1).id).number, 'INV-2026-0001');
});

test('stock deduction can be turned off', () => {
  const { store, fg, draft } = setup();
  A.saveSettings(store, { deductStockOnIssue: false });
  A.issueInvoice(store, draft(50).id);
  assert.equal(qtyOf(store, fg.id), 10);
});

test('payments update status and reject overpayment', () => {
  const { store, draft } = setup();
  const inv = A.issueInvoice(store, draft(1).id);
  const total = calcInvoice(inv).grandTotal; // 10260
  assert.throws(() => A.addPayment(store, inv.id, { amount: total + 1, date: '2026-12-05' }), /Validation/);
  assert.equal(A.addPayment(store, inv.id, { amount: 5000, date: '2026-12-05' }).status, 'partial');
  assert.equal(A.addPayment(store, inv.id, { amount: total - 5000, date: '2026-12-06' }).status, 'paid');
  assert.throws(() => A.addPayment(store, inv.id, { amount: 1, date: '2026-12-07' }));
});

test('cancelling an issued invoice returns stock; drafts are only editable/deletable', () => {
  const { store, fg, draft } = setup();
  const inv = A.issueInvoice(store, draft(3).id);
  assert.equal(qtyOf(store, fg.id), 7);
  assert.throws(() => A.saveInvoice(store, { ...inv, notes: 'edit' }));
  assert.throws(() => A.deleteInvoice(store, inv.id));
  A.cancelInvoice(store, inv.id);
  assert.equal(qtyOf(store, fg.id), 10);
  assert.equal(store.state.invoices.find((i) => i.id === inv.id).status, 'cancelled');
  const d = draft(1);
  A.deleteInvoice(store, d.id);
  assert.equal(store.state.invoices.some((i) => i.id === d.id), false);
});

test('duplicate creates a fresh draft without payments or number', () => {
  const { store, draft } = setup();
  const inv = A.issueInvoice(store, draft(1).id);
  const copy = A.duplicateInvoice(store, inv.id);
  assert.equal(copy.status, 'draft');
  assert.equal(copy.number, '');
  assert.deepEqual(copy.payments, []);
});

test('customers and items in use cannot be deleted', () => {
  const { store, customer, fg, draft } = setup();
  draft(1);
  assert.throws(() => A.deleteCustomer(store, customer.id));
  assert.throws(() => A.deleteItem(store, fg.id));
});

test('production: start consumes materials, complete receives goods at actual unit cost, cancel returns', () => {
  const { store, raw, fg } = setup();
  const sheet = A.saveCostSheet(store, {
    name: 'Oil batch',
    finishedItemId: fg.id,
    outputQty: 10,
    outputUnit: 'bottle',
    wastePct: 0,
    materials: [{ itemId: raw.id, name: 'Seeds', qty: 6, unitCost: 1000 }],
    laborHours: 1,
    laborRate: 4000,
    overheadFixed: 0,
    overheadPct: 0,
    packagingPerUnit: 0,
    marginPct: 30,
    vatPct: 14,
  });
  const po = A.createProductionOrder(store, { costSheetId: sheet.id, plannedQty: 20, plannedDate: '2026-12-10' });
  assert.equal(po.number, 'PO-2026-0001');
  const started = A.startProduction(store, po.id, '2026-12-10');
  assert.equal(qtyOf(store, raw.id), 88);
  assert.equal(started.plannedCost, 20000); // (6000 + 4000) * 2
  const done = A.completeProduction(store, po.id, 16, '2026-12-11');
  assert.equal(done.actualUnitCost, 1250);
  const finished = store.state.items.find((i) => i.id === fg.id);
  assert.equal(finished.qty, 26);
  assert.equal(finished.avgCost, Math.round((10 * 5000 + 16 * 1250) / 26));
  assert.throws(() => A.cancelProduction(store, po.id));

  const po2 = A.createProductionOrder(store, { costSheetId: sheet.id, plannedQty: 10 });
  A.startProduction(store, po2.id);
  assert.equal(qtyOf(store, raw.id), 82);
  A.cancelProduction(store, po2.id);
  assert.equal(qtyOf(store, raw.id), 88);
});

test('production cannot start with a material shortage', () => {
  const { store, raw } = setup();
  const sheet = A.saveCostSheet(store, { name: 'Big', outputQty: 1, materials: [{ itemId: raw.id, name: 'Seeds', qty: 500, unitCost: 1000 }] });
  const po = A.createProductionOrder(store, { costSheetId: sheet.id, plannedQty: 1 });
  assert.throws(() => A.startProduction(store, po.id));
  assert.equal(store.state.productionOrders[0].status, 'planned');
});

test('settings validation', () => {
  const { store } = setup();
  assert.throws(() => A.saveSettings(store, { taxId: '12' }));
  assert.throws(() => A.saveSettings(store, { defaultVat: 140 }));
  assert.equal(A.saveSettings(store, { taxId: '123456789', defaultVat: 5 }).defaultVat, 5);
});

test('sample data builds consistently and is clearly fictional', () => {
  const s = buildSampleState('2026-12-10');
  assert.ok(s.invoices.length >= 7);
  assert.ok(s.items.every((i) => i.qty >= 0));
  assert.match(s.settings.companyName, /fictional/i);
  assert.ok(s.customers.every((c) => /fictional/i.test(c.name)));
  const numbers = s.invoices.filter((i) => i.number).map((i) => i.number);
  assert.equal(new Set(numbers).size, numbers.length);
  assert.ok(s.productionOrders.some((p) => p.status === 'completed'));
});
