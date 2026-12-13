import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcLine, calcInvoice, validateInvoice, isInvoiceValid, paymentStatus, isOverdue, salesByMonth, receivables } from '../src/domain/invoices.js';
import { applyMovement, createItem, validateItem, isLowStock, inventoryValue, searchItems } from '../src/domain/inventory.js';
import { calcCost, validateCostSheet, syncMaterialCosts, breakEvenUnits } from '../src/domain/costing.js';
import { materialRequirements, hasShortages, canTransition } from '../src/domain/production.js';

/* ---------- Invoices ---------- */

test('calcLine: discount before VAT, rounded per line', () => {
  assert.deepEqual(calcLine({ qty: 50, unitPrice: 14000, discountPct: 5, taxRate: 14 }), {
    gross: 700000,
    discount: 35000,
    net: 665000,
    tax: 93100,
    total: 758100,
  });
  assert.deepEqual(calcLine({ qty: 2.5, unitPrice: 333, discountPct: 0, taxRate: 0 }).total, 833);
});

test('calcInvoice totals, payments and VAT summary by rate', () => {
  const inv = {
    lines: [
      { qty: 3, unitPrice: 14000, discountPct: 0, taxRate: 14 },
      { qty: 1, unitPrice: 15000, discountPct: 0, taxRate: 0 },
    ],
    payments: [{ amount: 10000 }],
  };
  const c = calcInvoice(inv);
  assert.equal(c.subtotal, 57000);
  assert.equal(c.taxTotal, 5880);
  assert.equal(c.grandTotal, 62880);
  assert.equal(c.balance, 52880);
  assert.deepEqual(c.taxByRate.sort((a, b) => a.rate - b.rate), [
    { rate: 0, base: 15000, tax: 0 },
    { rate: 14, base: 42000, tax: 5880 },
  ]);
});

test('validateInvoice reports header and line errors', () => {
  const r = validateInvoice({ customerId: '', issueDate: '2026-12-10', dueDate: '2026-12-01', lines: [{ description: '', qty: 0, unitPrice: 100 }] });
  assert.equal(r.header.customerId, 'validation.required');
  assert.equal(r.header.dueDate, 'validation.dueBeforeIssue');
  assert.equal(r.lines[0].description, 'validation.required');
  assert.equal(r.lines[0].qty, 'validation.min');
  assert.equal(isInvoiceValid(r), false);
  assert.equal(validateInvoice({ customerId: 'c', issueDate: '2026-01-01', lines: [] }).header.lines, 'validation.noLines');
  const ok = validateInvoice({ customerId: 'c', issueDate: '2026-01-01', lines: [{ description: 'x', qty: 1, unitPrice: 0, taxRate: 14 }] });
  assert.equal(isInvoiceValid(ok), true);
});

test('payment status, overdue and receivables', () => {
  const base = { status: 'issued', dueDate: '2026-01-31', lines: [{ qty: 1, unitPrice: 1000, taxRate: 0 }], payments: [] };
  assert.equal(paymentStatus(base), 'issued');
  assert.equal(paymentStatus({ ...base, payments: [{ amount: 400 }] }), 'partial');
  assert.equal(paymentStatus({ ...base, payments: [{ amount: 1000 }] }), 'paid');
  assert.equal(paymentStatus({ ...base, status: 'draft' }), 'draft');
  assert.equal(isOverdue(base, '2026-02-01'), true);
  assert.equal(isOverdue(base, '2026-01-31'), false);
  assert.equal(isOverdue({ ...base, status: 'paid' }, '2026-03-01'), false);
  assert.equal(receivables([base, { ...base, status: 'partial', payments: [{ amount: 300 }] }, { ...base, status: 'draft' }]), 1700);
});

test('salesByMonth ignores drafts and cancelled invoices', () => {
  const line = [{ qty: 1, unitPrice: 1000, taxRate: 0 }];
  const res = salesByMonth(
    [
      { status: 'paid', issueDate: '2026-11-03', lines: line },
      { status: 'issued', issueDate: '2026-12-01', lines: line },
      { status: 'draft', issueDate: '2026-12-02', lines: line },
      { status: 'cancelled', issueDate: '2026-12-02', lines: line },
    ],
    ['2026-11', '2026-12'],
  );
  assert.deepEqual(res, [{ month: '2026-11', total: 1000 }, { month: '2026-12', total: 1000 }]);
});

/* ---------- Inventory ---------- */

const item = (over = {}) => createItem({ id: 'i1', sku: 'A', name: 'A', type: 'raw', unit: 'kg', ...over });

test('weighted average cost on stock in', () => {
  let it = applyMovement(item(), { itemId: 'i1', type: 'in', qty: 10, unitCost: 1000 });
  it = applyMovement(it, { itemId: 'i1', type: 'in', qty: 30, unitCost: 2000 });
  assert.equal(it.qty, 40);
  assert.equal(it.avgCost, 1750);
});

test('stock out keeps cost and blocks negative stock unless allowed', () => {
  const it = item({ qty: 5, avgCost: 1000 });
  const out = applyMovement(it, { itemId: 'i1', type: 'out', qty: 2 });
  assert.equal(out.qty, 3);
  assert.equal(out.avgCost, 1000);
  assert.throws(() => applyMovement(it, { itemId: 'i1', type: 'out', qty: 6 }), /Insufficient/);
  assert.equal(applyMovement(it, { itemId: 'i1', type: 'out', qty: 6 }, { allowNegative: true }).qty, -1);
});

test('adjust sets counted quantity; decimals are rounded to 3 places', () => {
  assert.equal(applyMovement(item({ qty: 7 }), { itemId: 'i1', type: 'adjust', qty: 4.12345 }).qty, 4.123);
  const a = applyMovement(item({ qty: 0.1 }), { itemId: 'i1', type: 'in', qty: 0.2, unitCost: 100 });
  assert.equal(a.qty, 0.3);
});

test('invalid movements are rejected', () => {
  assert.throws(() => applyMovement(item(), { itemId: 'i1', type: 'in', qty: 0 }));
  assert.throws(() => applyMovement(item(), { itemId: 'i1', type: 'steal', qty: 1 }));
  assert.throws(() => applyMovement(item(), { itemId: 'i1', type: 'in', qty: -3 }));
});

test('item validation: required fields and unique SKU (case-insensitive)', () => {
  const existing = [item({ id: 'x', sku: 'RM-1' })];
  assert.equal(validateItem({ sku: 'rm-1', name: 'B', type: 'raw', unit: 'kg' }, existing).sku, 'validation.duplicateSku');
  assert.deepEqual(validateItem({ id: 'x', sku: 'RM-1', name: 'B', type: 'raw', unit: 'kg' }, existing), {});
  const e = validateItem({ sku: '', name: '', type: 'gold', unit: 'parsec' });
  assert.deepEqual(Object.keys(e).sort(), ['name', 'sku', 'type', 'unit']);
});

test('low stock, valuation and search', () => {
  const items = [item({ id: 'a', qty: 5, reorderLevel: 10, avgCost: 100, name: 'Sesame', barcode: '2000' }), item({ id: 'b', sku: 'B', qty: 50, reorderLevel: 10, avgCost: 10 }), item({ id: 'c', sku: 'C', qty: -2, avgCost: 10 })];
  assert.equal(isLowStock(items[0]), true);
  assert.equal(isLowStock(items[1]), false);
  assert.equal(isLowStock(items[2]), false, 'no reorder level set');
  assert.equal(inventoryValue(items), 1000);
  assert.equal(searchItems(items, 'sesa').length, 1);
  assert.equal(searchItems(items, '2000').length, 1);
});

/* ---------- Costing ---------- */

const sheet = {
  name: 'Test',
  outputQty: 10,
  wastePct: 10,
  materials: [
    { name: 'M1', qty: 2, unitCost: 1000 },
    { name: 'M2', qty: 1, unitCost: 500 },
  ],
  laborHours: 2,
  laborRate: 1000,
  overheadFixed: 500,
  overheadPct: 10,
  packagingPerUnit: 100,
  marginPct: 30,
  vatPct: 14,
};

test('calcCost: hand-checked example', () => {
  const c = calcCost(sheet);
  assert.equal(c.materialsCost, 2500);
  assert.equal(c.laborCost, 2000);
  assert.equal(c.overheadCost, 950); // 500 + 10% of 4500
  assert.equal(c.goodUnits, 9);
  assert.equal(c.packagingCost, 900);
  assert.equal(c.batchCost, 6350);
  assert.equal(c.unitCost, 706); // 705.56
  assert.equal(c.unitPrice, 1009); // 706 / 0.7 = 1008.57
  assert.equal(c.unitPriceWithVat, 1150); // + 141.26
  assert.equal(c.unitProfit, 303);
  const pctSum = c.breakdown.reduce((a, b) => a + b.pct, 0);
  assert.ok(Math.abs(pctSum - 100) < 1e-9);
});

test('calcCost handles empty / zero output safely', () => {
  const c = calcCost({ ...sheet, outputQty: 0 });
  assert.equal(c.unitCost, 0);
  assert.equal(calcCost({ materials: [] }).batchCost, 0);
});

test('cost sheet validation', () => {
  const r = validateCostSheet({ ...sheet, name: '', outputQty: 0, wastePct: 100, materials: [{ name: '', qty: 1, unitCost: 1 }] });
  assert.equal(r.header.name, 'validation.required');
  assert.equal(r.header.outputQty, 'validation.min');
  assert.equal(r.header.wastePct, 'validation.max');
  assert.equal(r.materials[0].name, 'validation.required');
  assert.equal(validateCostSheet({ ...sheet, materials: [] }).header.materials, 'validation.noMaterials');
});

test('syncMaterialCosts pulls average cost of linked items only', () => {
  const s = { ...sheet, materials: [{ itemId: 'x', name: 'M', qty: 1, unitCost: 1 }, { name: 'manual', qty: 1, unitCost: 7 }] };
  const synced = syncMaterialCosts(s, [{ id: 'x', avgCost: 999 }]);
  assert.equal(synced.materials[0].unitCost, 999);
  assert.equal(synced.materials[1].unitCost, 7);
});

test('break-even units', () => {
  assert.equal(breakEvenUnits(100000, 1500, 1000), 200);
  assert.equal(breakEvenUnits(100000, 900, 1000), Infinity);
});

/* ---------- Production ---------- */

test('material requirements scale with planned quantity and flag shortages', () => {
  const items = [{ id: 'x', name: 'Seeds', unit: 'kg', qty: 10 }];
  const s = { outputQty: 100, materials: [{ itemId: 'x', name: 'Seeds', qty: 6 }, { name: 'Water', qty: 1 }] };
  const reqs = materialRequirements({ plannedQty: 250 }, s, items);
  assert.equal(reqs[0].required, 15);
  assert.equal(reqs[0].shortage, 5);
  assert.equal(reqs[1].available, null);
  assert.equal(hasShortages(reqs), true);
});

test('production status transitions', () => {
  assert.equal(canTransition('planned', 'in_progress'), true);
  assert.equal(canTransition('planned', 'completed'), false);
  assert.equal(canTransition('completed', 'cancelled'), false);
  assert.equal(canTransition('in_progress', 'cancelled'), true);
});
